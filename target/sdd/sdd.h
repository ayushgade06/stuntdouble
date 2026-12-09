/* sdd internal header: shared state of the StuntDouble QNX 8.0 target daemon (plan §17.4).
 *
 * Threads: resmgr pool (inherits client priority through message passing), player (SCHED_FIFO 60, own
 * private channel, timer pulses), bridge (prio 10, TCP 7357), sut-reaper (prio 10).
 * Lock order: g_take.lock -> sd_dev.lock. Nobody MsgReply()s while holding either lock.
 * SPDX-License-Identifier: Apache-2.0 */
#ifndef SDD_H
#define SDD_H

struct sd_dev;
struct sd_ocb;
/* Extended attribute and OCB structures (must be defined before <sys/iofunc.h>). */
#define IOFUNC_ATTR_T       struct sd_dev
#define IOFUNC_OCB_T        struct sd_ocb
#define THREAD_POOL_PARAM_T dispatch_context_t
#include <sys/iofunc.h>
#include <sys/dispatch.h>
#include <sys/neutrino.h>
#include <sys/slog2.h>
#include <pthread.h>
#include <stdint.h>
#include "../common/reel.h"
#include "../common/faults.h"
#include "../common/props.h"
#include "../common/stats.h"
#include "../common/events.h"
#include "../common/sha256.h"
#include "sd_dcmd.h"

#define SDD_VERSION   "sdd/0.1"
#define SD_RING_RECS  4096u   /* records per device ring */
#define SD_READ_MAX   64u     /* records per read() reply */
#define SD_MAX_ALIAS  8
#define SD_MAX_SUTS   16
#define SD_VIOL_EV_MAX 64u    /* violation events streamed per property per take (all are counted in done) */

/* ---- devices (dev_ring.c, dev_can.c, dev_imu.c, dev_ctl.c) ---- */
struct sd_ocb {
    iofunc_ocb_t   hdr;          /* must be first */
    struct sd_ocb *next;         /* device's list of open OCBs */
    uint64_t       rd;           /* per-reader cursor: index of next record to read */
    uint64_t       overrun;      /* records this reader lost because it lagged > SD_RING_RECS */
    int            waiting;      /* a read is blocked on this OCB (deferred reply) */
    rcvid_t        wait_rcvid;
    size_t         wait_nbytes;
};

typedef struct sd_dev {
    iofunc_attr_t   attr;        /* must be first */
    iofunc_notify_t notify[3];   /* input / output / oband lists for select()/poll() */
    pthread_mutex_t lock;        /* QNX mutexes are priority-inheriting by default */
    const char     *name;        /* "can0", "imu0", "ctl" */
    int             kind;        /* SD_CH_CAN, SD_CH_IMU, or 0 for ctl */
    size_t          rec_size;    /* 24 (sd_can_frame), 40 (sd_imu_sample), 0 for ctl */
    uint8_t        *ring;        /* SD_RING_RECS * rec_size */
    uint64_t        wr;          /* records ever written (monotonic write index) */
    uint64_t        rx_overrun;  /* sum over readers */
    struct sd_ocb  *ocbs;
} sd_dev;

extern sd_dev sd_can0, sd_imu0, sd_ctl;

int   sd_dev_init(sd_dev *d, const char *name, int kind, size_t rec_size, mode_t mode);
int   sd_dev_attach(dispatch_t *dpp, sd_dev *d, const char *path);
void  sd_dev_push(sd_dev *d, const void *rec);       /* append one record; caller must call sd_dev_wake() */
void  sd_dev_wake(sd_dev *d);                         /* deferred replies + select() notification, lock-free replies */
uint64_t sd_dev_overrun(sd_dev *d);
/* per-kind handlers, dispatched from dev_ring.c */
int   sd_can_write(resmgr_context_t *ctp, io_write_t *msg, struct sd_ocb *ocb);                     /* dev_can.c */
int   sd_imu_devctl(resmgr_context_t *ctp, io_devctl_t *msg, struct sd_ocb *ocb, void *data, size_t *nbytes); /* dev_imu.c */
int   sd_ctl_devctl(resmgr_context_t *ctp, io_devctl_t *msg, struct sd_ocb *ocb, void *data, size_t *nbytes); /* dev_ctl.c */

/* ---- configuration (main.c) ---- */
typedef struct {
    int  player_prio, cpu, loopback, port, verbose;
    char token[256];
    const char *suts[SD_MAX_SUTS]; int nsuts;
    const char *dev_paths[3 + SD_MAX_ALIAS]; int ndev_paths;  /* every attached device path, for hello */
} sd_cfg;
extern sd_cfg g_cfg;

/* ---- take state (player.c) ---- */
typedef struct {
    pthread_mutex_t lock;
    int      state;                          /* SD_STATE_* */
    /* loaded reel */
    uint8_t *buf; size_t len; sd_reel reel;
    /* parameters of the armed/running take (set by the bridge under lock) */
    char     take_id[64]; uint64_t seed; unsigned sig_hz, tail_ms, lead_in_ms;
    int      has_sut, sut_nargs, sut_prio; char sut_path[256]; char sut_args[16][128];
    /* running take */
    sd_fe   *fe; sd_oracle *o; int accept_tx, abort_req;
    uint64_t cc_base, mono_base;             /* ClockCycles()/CLOCK_MONOTONIC anchor of this take */
    uint64_t t0;                             /* CLOCK_MONOTONIC ns of reel time 0 */
    uint64_t last_t;                         /* last reel time fed to the oracle (kept monotonic) */
    uint64_t wake_at;                        /* reel time the player timer is armed for */
    uint64_t rel_now;                        /* reel time of the player's last iteration (status) */
    unsigned *viol_ev;                       /* per-property violation events emitted */
    uint64_t released, violations, dropped_sig, takes;
} sd_take;
extern sd_take g_take;

enum { SD_PC_TIMER = _PULSE_CODE_MINAVAIL, SD_PC_GO, SD_PC_KICK, SD_PC_SUT };

int      sd_player_init(void);               /* before the privilege drop: channel, timer, HRT tolerance */
int      sd_player_start(void);
void     sd_player_kick(int code);
uint64_t sd_cyc2ns(uint64_t cycles);
void     sd_take_tx(sd_can_frame *f, int n);  /* stamps f[i].t_ns; oracle + tx events while running */
void     sd_take_abort(const char *why);
void     sd_take_status(sd_status *s);
uint32_t sd_take_imu_rate(void);

/* ---- bridge (bridge.c) ---- */
int  sd_bridge_init(void);                    /* socket/bind/listen, before the privilege drop */
int  sd_bridge_start(void);
void sd_emit(int critical, sd_sb *sb);        /* caller holds g_take.lock; consumes and resets sb */

/* ---- SUT lifecycle (sut.c) ---- */
int   sd_sut_init(void);
int   sd_sut_allowed(const char *path);
int   sd_sut_spawn(const char *path, int nargs, char (*args)[128], int prio); /* 0 or errno */
int   sd_sut_crashed(char *signame, size_t n); /* 1 if it died from a signal sdd did not send */
void  sd_sut_stop(char *exit_str, size_t n);    /* SIGTERM, SIGKILL after 500 ms; "terminated|exited:N|signal:NAME|none" */
pid_t sd_sut_pid(void);

/* ---- logging and tracing (trace.c) ---- */
enum { SD_TR_TAKE_START = 1, SD_TR_TAKE_END, SD_TR_STUNT_ON, SD_TR_STUNT_OFF, SD_TR_VIOLATION };
int  sd_log_init(int verbose);
void sd_log(int severity, const char *fmt, ...) __attribute__((format(printf, 2, 3)));   /* SLOG2_* */
void sd_trace(int code, const char *fmt, ...) __attribute__((format(printf, 2, 3)));

#endif
