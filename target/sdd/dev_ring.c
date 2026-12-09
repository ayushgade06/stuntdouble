/* Generic record-stream device for the resource managers /dev/stuntdouble/{can0,imu0,ctl}:
 * per-device ring of SD_RING_RECS records, per-OCB read cursor (broadcast: every reader sees every record),
 * blocking reads via _RESMGR_NOREPLY + deferred MsgReply(), select()/poll() via iofunc_notify().
 * SPDX-License-Identifier: Apache-2.0 */
#include "sdd.h"
#include <errno.h>
#include <fcntl.h>
#include <stdlib.h>
#include <string.h>

sd_dev sd_can0, sd_imu0, sd_ctl;

static resmgr_connect_funcs_t connect_funcs;
static resmgr_io_funcs_t      io_funcs;
static iofunc_mount_t         mountpoint;

/* ---- OCB allocation: link every reader into its device so the player can find blocked readers ---- */
static struct sd_ocb *ocb_calloc(resmgr_context_t *ctp, sd_dev *d) {
    struct sd_ocb *o = calloc(1, sizeof *o);
    if (!o) return NULL;
    pthread_mutex_lock(&d->lock);
    o->rd = d->wr;            /* a new reader starts at "now", like opening a live bus */
    o->next = d->ocbs; d->ocbs = o;
    pthread_mutex_unlock(&d->lock);
    return o;
}
static void ocb_free(struct sd_ocb *o) {
    sd_dev *d = o->hdr.attr;
    pthread_mutex_lock(&d->lock);
    for (struct sd_ocb **pp = &d->ocbs; *pp; pp = &(*pp)->next)
        if (*pp == o) { *pp = o->next; break; }
    pthread_mutex_unlock(&d->lock);
    free(o);
}
static iofunc_funcs_t ocb_funcs = { _IOFUNC_NFUNCS, ocb_calloc, ocb_free };

/* Copy up to nbytes of whole records for reader o. Caller holds d->lock. Lagging readers are fast-forwarded. */
static size_t take_recs(sd_dev *d, struct sd_ocb *o, uint8_t *out, size_t nbytes) {
    if (d->wr - o->rd > SD_RING_RECS) {
        uint64_t lost = d->wr - SD_RING_RECS - o->rd;
        o->overrun += lost; d->rx_overrun += lost; o->rd = d->wr - SD_RING_RECS;
    }
    size_t max = nbytes / d->rec_size, k = 0;
    if (max > SD_READ_MAX) max = SD_READ_MAX;
    for (; k < max && o->rd < d->wr; k++, o->rd++)
        memcpy(out + k * d->rec_size, d->ring + (o->rd % SD_RING_RECS) * d->rec_size, d->rec_size);
    return k * d->rec_size;
}

/* ---- I/O handlers ---- */
static int io_read(resmgr_context_t *ctp, io_read_t *msg, struct sd_ocb *ocb) {
    sd_dev *d = ocb->hdr.attr;
    int nonblock = 0, st;
    if ((st = iofunc_read_verify(ctp, msg, &ocb->hdr, &nonblock)) != EOK) return st;
    if ((msg->i.xtype & _IO_XTYPE_MASK) != _IO_XTYPE_NONE) return ENOSYS;
    if (!d->rec_size) return EBADF;                         /* ctl has no data stream */
    if (msg->i.nbytes < d->rec_size) return EINVAL;         /* only whole records are ever returned */

    uint8_t buf[SD_READ_MAX * sizeof(sd_imu_sample)];
    pthread_mutex_lock(&d->lock);
    size_t n = take_recs(d, ocb, buf, msg->i.nbytes);
    if (!n) {
        if (nonblock) st = EAGAIN;
        else if (ocb->waiting) st = EBUSY;                   /* ponytail: one blocked read per OCB; queue if a SUT needs more */
        else { ocb->waiting = 1; ocb->wait_rcvid = ctp->rcvid; ocb->wait_nbytes = msg->i.nbytes; st = _RESMGR_NOREPLY; }
        pthread_mutex_unlock(&d->lock);
        return st;                                           /* NOREPLY: the client stays REPLY-blocked until sd_dev_wake() */
    }
    pthread_mutex_unlock(&d->lock);
    MsgReply(ctp->rcvid, (long)n, buf, n);                   /* reply outside the lock */
    return _RESMGR_NOREPLY;
}

static int io_write(resmgr_context_t *ctp, io_write_t *msg, struct sd_ocb *ocb) {
    sd_dev *d = ocb->hdr.attr;
    int st;
    if ((st = iofunc_write_verify(ctp, msg, &ocb->hdr, NULL)) != EOK) return st;
    if ((msg->i.xtype & _IO_XTYPE_MASK) != _IO_XTYPE_NONE) return ENOSYS;
    if (d->kind != SD_CH_CAN) return EBADF;                  /* only CAN accepts TX frames */
    return sd_can_write(ctp, msg, ocb);
}

static int io_notify(resmgr_context_t *ctp, io_notify_t *msg, struct sd_ocb *ocb) {
    sd_dev *d = ocb->hdr.attr;
    int trig = 0;
    pthread_mutex_lock(&d->lock);
    if (d->rec_size && ocb->rd < d->wr) trig |= _NOTIFY_COND_INPUT;   /* this reader has unread records */
    if (d->kind == SD_CH_CAN) trig |= _NOTIFY_COND_OUTPUT;             /* TX never blocks */
    int st = iofunc_notify(ctp, msg, d->notify, trig, NULL, NULL);
    pthread_mutex_unlock(&d->lock);
    return st;
}

/* Client was signalled / timed out while REPLY-blocked in read(): drop the waiter and fail with EINTR. */
static int io_unblock(resmgr_context_t *ctp, io_pulse_t *msg, struct sd_ocb *ocb) {
    sd_dev *d = ocb->hdr.attr;
    int found = 0;
    pthread_mutex_lock(&d->lock);
    if (ocb->waiting && ocb->wait_rcvid == ctp->rcvid) { ocb->waiting = 0; found = 1; }
    pthread_mutex_unlock(&d->lock);
    if (found) MsgError(ctp->rcvid, EINTR);
    return _RESMGR_NOREPLY;
}

static int io_close_ocb(resmgr_context_t *ctp, void *reserved, struct sd_ocb *ocb) {
    sd_dev *d = ocb->hdr.attr;
    rcvid_t r = 0; int had = 0;
    pthread_mutex_lock(&d->lock);
    if (ocb->waiting) { had = 1; r = ocb->wait_rcvid; ocb->waiting = 0; }
    iofunc_notify_remove(ctp, d->notify);
    pthread_mutex_unlock(&d->lock);
    if (had) MsgError(r, EBADF);
    return iofunc_close_ocb_default(ctp, reserved, &ocb->hdr);   /* calls ocb_free() via the mount funcs */
}

static int io_devctl(resmgr_context_t *ctp, io_devctl_t *msg, struct sd_ocb *ocb) {
    sd_dev *d = ocb->hdr.attr;
    int st = iofunc_devctl_default(ctp, msg, &ocb->hdr);
    if (st != _RESMGR_DEFAULT) return st;
    void *data = _DEVCTL_DATA(msg->i);
    size_t nbytes = 0;
    if (d->kind == SD_CH_IMU) st = sd_imu_devctl(ctp, msg, ocb, data, &nbytes);
    else if (d->kind == 0) st = sd_ctl_devctl(ctp, msg, ocb, data, &nbytes);
    else st = ENOTTY;                                         /* Mode B CAN has no devctls */
    if (st != EOK) return st;
    memset(&msg->o, 0, sizeof msg->o);
    msg->o.ret_val = 0;
    msg->o.nbytes = (uint32_t)nbytes;
    return _RESMGR_PTR(ctp, &msg->o, sizeof msg->o + nbytes);
}

/* ---- setup ---- */
int sd_dev_init(sd_dev *d, const char *name, int kind, size_t rec_size, mode_t mode) {
    static int once;
    if (!once) {
        once = 1;
        iofunc_func_init(_RESMGR_CONNECT_NFUNCS, &connect_funcs, _RESMGR_IO_NFUNCS, &io_funcs);
        io_funcs.read = io_read;
        io_funcs.write = io_write;
        io_funcs.notify = io_notify;
        io_funcs.unblock = io_unblock;
        io_funcs.close_ocb = io_close_ocb;
        io_funcs.devctl = io_devctl;
        iofunc_mount_init(&mountpoint, sizeof mountpoint);
        mountpoint.funcs = &ocb_funcs;
    }
    memset(d, 0, sizeof *d);
    iofunc_attr_init(&d->attr, S_IFCHR | mode, NULL, NULL);
    d->attr.mount = &mountpoint;
    IOFUNC_NOTIFY_INIT(d->notify);
    pthread_mutex_init(&d->lock, NULL);
    d->name = name; d->kind = kind; d->rec_size = rec_size;
    if (rec_size && !(d->ring = calloc(SD_RING_RECS, rec_size))) return -1;
    return 0;
}

/* The same attribute (handle) may be attached at several paths: aliases share one ring. */
int sd_dev_attach(dispatch_t *dpp, sd_dev *d, const char *path) {
    resmgr_attr_t ra;
    memset(&ra, 0, sizeof ra);
    ra.nparts_max = 1;
    ra.msg_max_size = 4096;
    return resmgr_attach(dpp, &ra, path, _FTYPE_ANY, 0, &connect_funcs, &io_funcs, d);
}

void sd_dev_push(sd_dev *d, const void *rec) {
    pthread_mutex_lock(&d->lock);
    memcpy(d->ring + (d->wr % SD_RING_RECS) * d->rec_size, rec, d->rec_size);
    d->wr++;
    pthread_mutex_unlock(&d->lock);
}

void sd_dev_wake(sd_dev *d) {
    uint8_t buf[SD_READ_MAX * sizeof(sd_imu_sample)];
    for (;;) {
        rcvid_t r = 0; size_t n = 0; int found = 0;
        pthread_mutex_lock(&d->lock);
        for (struct sd_ocb *o = d->ocbs; o; o = o->next)
            if (o->waiting && o->rd < d->wr) {
                n = take_recs(d, o, buf, o->wait_nbytes);
                o->waiting = 0; r = o->wait_rcvid; found = 1;
                break;
            }
        if (!found) {
            iofunc_notify_trigger(d->notify, 1, IOFUNC_NOTIFY_INPUT);   /* wake select()/poll() clients */
            pthread_mutex_unlock(&d->lock);
            return;
        }
        pthread_mutex_unlock(&d->lock);
        MsgReply(r, (long)n, buf, n);                                    /* deferred reply, never under the lock */
    }
}

uint64_t sd_dev_overrun(sd_dev *d) {
    pthread_mutex_lock(&d->lock);
    uint64_t v = d->rx_overrun;
    pthread_mutex_unlock(&d->lock);
    return v;
}
