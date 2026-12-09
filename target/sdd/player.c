/* Real-time player (plan §17.4). Same release semantics as the virtual-time reference common/sim.c, but driven
 * by an absolute CLOCK_MONOTONIC timer that delivers pulses to a private channel, with lateness measured by
 * ClockCycles(). Runs SCHED_FIFO (-P, default 60), optionally pinned to one CPU (-c) via the runmask.
 *
 * Per iteration (all under g_take.lock, devices locked inside sd_dev_push()):
 *   stunt on/off events -> push due reel records into the fault engine (truth goes straight to the oracle)
 *   -> pop delivered records: stream hash, device ring, oracle_rx, lateness -> oracle tick -> decimated sig.
 * Then, outside every lock, blocked readers get their deferred MsgReply() and select() clients a notification.
 * SPDX-License-Identifier: Apache-2.0 */
#include "sdd.h"
#include "../common/sim.h"          /* sd_stream_hash_add(): one hash definition for host and target */
#include <errno.h>
#include <inttypes.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <sys/syspage.h>

sd_take g_take = { .lock = PTHREAD_MUTEX_INITIALIZER, .state = SD_STATE_IDLE };

#define MS 1000000ull
#define OVERLOAD_LATE_NS (50 * MS)  /* overload guard: > 50 ms late ... */
#define OVERLOAD_COUNT   100        /* ... for > 100 consecutive records -> verdict invalid */

static int chid = -1, coid = -1;
static timer_t timer_id;

static uint64_t umin(uint64_t a, uint64_t b) { return a < b ? a : b; }

uint64_t sd_cyc2ns(uint64_t c) {
    const uint64_t cps = SYSPAGE_ENTRY(qtime)->cycles_per_sec;
    return c / cps * 1000000000ull + (c % cps) * 1000000000ull / cps;   /* no 64-bit overflow for cps < 18 GHz */
}
static uint64_t mono_ns(void) {
    struct timespec ts; clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000000000ull + (uint64_t)ts.tv_nsec;
}
/* CLOCK_MONOTONIC "now" derived from ClockCycles() and the take's anchor (cheap, sub-µs resolution). */
static uint64_t now_abs(const sd_take *t) { return t->mono_base + sd_cyc2ns(ClockCycles() - t->cc_base); }

/* Oracle time must never go backwards: TX frames are stamped by resmgr threads, records by the player. */
static uint64_t otime(sd_take *t, uint64_t rel) { if (rel < t->last_t) return t->last_t; t->last_t = rel; return rel; }

void sd_player_kick(int code) { if (coid != -1) MsgSendPulse(coid, g_cfg.player_prio, code, 0); }

int sd_player_init(void) {
    /* Private channel: only this process can connect (no PROCMGR_AID_PUBLIC_CHANNEL needed). */
    if ((chid = ChannelCreate(_NTO_CHF_PRIVATE)) == -1) return -1;
    if ((coid = ConnectAttach(0 /* local node */, 0, chid, _NTO_SIDE_CHANNEL, 0)) == -1) return -1;
    struct sigevent ev;
    SIGEV_PULSE_INIT(&ev, coid, g_cfg.player_prio, SD_PC_TIMER, 0);
    if (timer_create(CLOCK_MONOTONIC, &ev, &timer_id) == -1) return -1;
    /* Ask for a high-resolution timer: tolerance below the tick size. Needs PROCMGR_AID_HIGH_RESOLUTION_TIMER,
     * so it is done here, before main() drops abilities. Must be set while the timer is inactive. */
    struct itimerspec tol = { .it_value = { 0, 1000 } };
    if (timer_settime(timer_id, TIMER_TOLERANCE, &tol, NULL) == -1)
        sd_log(SLOG2_WARNING, "timer tolerance (HRT) not set: %s; releases are tick-granular", strerror(errno));
    return 0;
}

static void arm_abs(uint64_t abs_ns) {
    struct itimerspec it = { .it_value = { (time_t)(abs_ns / 1000000000ull), (long)(abs_ns % 1000000000ull) } };
    timer_settime(timer_id, TIMER_ABSTIME, &it, NULL);
}

/* ---- calls from other threads ---- */
void sd_take_tx(sd_can_frame *f, int n) {
    sd_take *t = &g_take; int kick = 0;
    pthread_mutex_lock(&t->lock);
    uint64_t now = t->cc_base ? now_abs(t) : mono_ns();
    for (int i = 0; i < n; i++) f[i].t_ns = now;
    if (t->state == SD_STATE_RUNNING && t->o && t->accept_tx) {
        uint64_t rel = otime(t, now > t->t0 ? now - t->t0 : 0);
        sd_sb sb; sd_sb_init(&sb);
        for (int i = 0; i < n; i++) {
            sd_oracle_tx(t->o, rel, f[i].id, f[i].data);
            sd_ev_tx(&sb, (double)rel / 1e6, f[i].id, f[i].dlc, f[i].data);
            sd_emit(0, &sb);
        }
        sd_sb_free(&sb);
        kick = sd_oracle_next_deadline(t->o) < t->wake_at;   /* a TX opened an earlier deadline: re-arm */
    }
    pthread_mutex_unlock(&t->lock);
    if (kick) sd_player_kick(SD_PC_KICK);
}

void sd_take_abort(const char *why) {
    pthread_mutex_lock(&g_take.lock);
    int run = g_take.state == SD_STATE_RUNNING;
    if (run) g_take.abort_req = 1;
    pthread_mutex_unlock(&g_take.lock);
    if (run) { sd_log(SLOG2_WARNING, "take abort requested (%s)", why); sd_player_kick(SD_PC_KICK); }
}

void sd_take_status(sd_status *s) {
    sd_take *t = &g_take;
    memset(s, 0, sizeof *s);
    pthread_mutex_lock(&t->lock);
    s->state = (uint32_t)t->state;
    snprintf(s->take_id, sizeof s->take_id, "%s", t->take_id);
    if (t->state == SD_STATE_RUNNING) s->elapsed_ms = t->rel_now / MS;
    s->records_released = t->released;
    if (t->fe) { s->records_dropped = sd_fe_dropped(t->fe); s->records_injected = sd_fe_injected(t->fe); }
    s->violations = t->violations; s->dropped_sig_events = t->dropped_sig; s->takes_run = t->takes;
    pthread_mutex_unlock(&t->lock);
    s->rx_overrun = sd_dev_overrun(&sd_can0) + sd_dev_overrun(&sd_imu0);
    s->sut_pid = sd_sut_pid();
}

uint32_t sd_take_imu_rate(void) {
    uint32_t r = 0;
    pthread_mutex_lock(&g_take.lock);
    if (g_take.state != SD_STATE_IDLE)
        for (unsigned i = 0; i < g_take.reel.n_channels; i++)
            if (g_take.reel.channels[i].kind == SD_CH_IMU) { r = g_take.reel.channels[i].rate_hint_hz; break; }
    pthread_mutex_unlock(&g_take.lock);
    return r;
}

/* Oracle violation callback: runs under g_take.lock (player or a TX resmgr thread). */
static void on_violation(void *ctx, unsigned prop, uint64_t t_ns, double latency_ms) {
    sd_take *t = ctx;
    t->violations++;
    sd_trace(SD_TR_VIOLATION, "prop=%u name=%.16s t_ms=%.3f", prop, t->reel.props[prop].name, (double)t_ns / 1e6);
    if (t->viol_ev[prop]++ >= SD_VIOL_EV_MAX) return;
    sd_sb sb; sd_sb_init(&sb);
    sd_ev_violation(&sb, &t->reel, prop, (double)t_ns / 1e6, latency_ms);
    sd_emit(1, &sb);
    sd_sb_free(&sb);
}

/* ---- one take ---- */
typedef struct {
    uint8_t *active; uint32_t ri; uint64_t next_sig, sig_period, end;
    sd_sha256 hash; sd_stats late; unsigned late_run; int overload;
} run_state;

/* Process everything due at reel time rel. Returns a bitmask of devices that got data (1 can0, 2 imu0). */
static int step(sd_take *t, run_state *rs, uint64_t rel, sd_sb *sb) {
    const sd_reel *r = &t->reel; sd_record rec; int touched = 0;
    for (unsigned i = 0; i < r->n_faults; i++) {
        int a = sd_fe_active(t->fe, i, rel);
        if (a == rs->active[i]) continue;
        rs->active[i] = (uint8_t)a;
        double tm = (double)(a ? r->faults[i].start_ns : r->faults[i].end_ns) / 1e6;
        sd_ev_stunt(sb, i, a, tm); sd_emit(1, sb);
        sd_trace(a ? SD_TR_STUNT_ON : SD_TR_STUNT_OFF, "idx=%u type=%u t_ms=%.3f", i, r->faults[i].type, tm);
    }
    while (rs->ri < r->n_records) {
        sd_reel_record(r, rs->ri, &rec);
        if (rec.t_ns > rel) break;
        rs->ri++;
        if (rec.len == 12) { uint16_t id; double v; sd_rec_get_truth(&rec, &id, &v); sd_oracle_truth(t->o, otime(t, rec.t_ns), id, v); }
        else if (sd_fe_push(t->fe, &rec) < 0) { rs->overload = 1; return touched; }   /* OOM: invalid */
    }
    uint64_t rel_ns;
    while (sd_fe_pop(t->fe, rel, &rec, &rel_ns)) {
        t->released++;
        sd_stream_hash_add(&rs->hash, rel_ns, &rec);
        uint64_t late = rel - rel_ns;
        sd_stats_add(&rs->late, late);
        rs->late_run = late > OVERLOAD_LATE_NS ? rs->late_run + 1 : 0;
        if (rs->late_run > OVERLOAD_COUNT) rs->overload = 1;
        if (rec.len == 14) {
            sd_can_frame f; memset(&f, 0, sizeof f); uint8_t fl;
            sd_rec_get_can(&rec, &f.id, &f.dlc, &fl, f.data); f.flags = fl; f.t_ns = t->t0 + rel_ns;
            sd_dev_push(&sd_can0, &f); touched |= 1;
        } else if (rec.len == 28) {
            sd_imu_sample s; memset(&s, 0, sizeof s); float v[6];
            sd_rec_get_imu(&rec, v, &s.seq); s.t_ns = t->t0 + rec.t_ns;   /* sensor time (SKEW-able) */
            s.ax = v[0]; s.ay = v[1]; s.az = v[2]; s.gx = v[3]; s.gy = v[4]; s.gz = v[5];
            sd_dev_push(&sd_imu0, &s); touched |= 2;
        }
        sd_oracle_rx(t->o, otime(t, rel_ns), &rec);
    }
    sd_oracle_tick(t->o, otime(t, rel));
    if (rs->sig_period && rel >= rs->next_sig) {
        sd_ev_sig(sb, (double)rel / 1e6, r, t->o); sd_emit(0, sb);
        while (rs->next_sig <= rel) rs->next_sig += rs->sig_period;
    }
    return touched;
}

/* Next reel time anything is due: record, fault-engine release, oracle deadline, stunt edge, sig sample, end. */
static uint64_t next_due(sd_take *t, run_state *rs, uint64_t rel) {
    const sd_reel *r = &t->reel; sd_record rec;
    uint64_t m = rs->end;
    if (rs->ri < r->n_records) { sd_reel_record(r, rs->ri, &rec); m = umin(m, rec.t_ns); }
    m = umin(m, sd_fe_next_due(t->fe));
    m = umin(m, sd_oracle_next_deadline(t->o));
    for (unsigned i = 0; i < r->n_faults; i++) {
        if (r->faults[i].start_ns > rel) m = umin(m, r->faults[i].start_ns);
        if (r->faults[i].end_ns > rel) m = umin(m, r->faults[i].end_ns);
    }
    if (rs->sig_period) m = umin(m, rs->next_sig);
    return m;
}

static void run_take(sd_take *t) {
    run_state rs; memset(&rs, 0, sizeof rs);
    sd_stats_init(&rs.late); sd_sha256_init(&rs.hash);
    sd_sb sb; sd_sb_init(&sb);
    const char *verdict = NULL; char sut_exit[48] = "none", sig[24];
    uint64_t rel = 0, ovr0 = sd_dev_overrun(&sd_can0) + sd_dev_overrun(&sd_imu0);

    pthread_mutex_lock(&t->lock);
    if (t->state != SD_STATE_RUNNING) { pthread_mutex_unlock(&t->lock); return; }
    const sd_reel *r = &t->reel;
    t->fe = sd_fe_new(r, t->seed);
    t->o = sd_oracle_new(r, on_violation, t);
    t->viol_ev = calloc(r->n_props ? r->n_props : 1, sizeof *t->viol_ev);
    rs.active = calloc(r->n_faults ? r->n_faults : 1, 1);
    t->released = t->violations = t->dropped_sig = 0; t->abort_req = 0; t->last_t = 0; t->rel_now = 0;
    t->takes++;
    rs.end = r->duration_ns + (uint64_t)t->tail_ms * MS;
    rs.sig_period = t->sig_hz ? 1000000000ull / t->sig_hz : 0;
    t->cc_base = ClockCycles(); t->mono_base = mono_ns();
    t->t0 = t->mono_base + (uint64_t)t->lead_in_ms * MS;
    int ok = t->fe && t->o && t->viol_ev && rs.active;
    t->accept_tx = ok;
    sd_ev_armed(&sb, t->t0, "monotonic"); sd_emit(1, &sb);
    sd_trace(SD_TR_TAKE_START, "take=%s seed=%" PRIu64 " records=%u faults=%u", t->take_id, t->seed, r->n_records, r->n_faults);
    sd_log(SLOG2_INFO, "take %s armed: t0=%" PRIu64 " lead_in=%u ms tail=%u ms", t->take_id, t->t0, t->lead_in_ms, t->tail_ms);
    int has_sut = t->has_sut;
    pthread_mutex_unlock(&t->lock);

    /* The SUT is spawned during the lead-in, before t0. */
    if (!ok) verdict = "invalid";
    else if (has_sut) {
        int e = sd_sut_spawn(t->sut_path, t->sut_nargs, t->sut_args, t->sut_prio);
        if (e) { sd_log(SLOG2_ERROR, "spawn %s: %s", t->sut_path, strerror(e)); snprintf(sut_exit, sizeof sut_exit, "spawn_failed"); verdict = "invalid"; }
    }

    while (!verdict) {
        uint64_t now = now_abs(t);
        if (now >= t->t0) {
            rel = now - t->t0;
            pthread_mutex_lock(&t->lock);
            t->rel_now = rel;
            int touched = step(t, &rs, rel, &sb);
            int abort_req = t->abort_req;
            uint64_t next = rel >= rs.end ? rs.end : next_due(t, &rs, rel);
            t->wake_at = next;
            pthread_mutex_unlock(&t->lock);
            if (touched & 1) sd_dev_wake(&sd_can0);
            if (touched & 2) sd_dev_wake(&sd_imu0);
            if (abort_req || rs.overload) { verdict = "invalid"; break; }
            if (sd_sut_crashed(sig, sizeof sig)) { verdict = "crash"; snprintf(sut_exit, sizeof sut_exit, "signal:%s", sig); break; }
            if (rel >= rs.end) break;
            arm_abs(t->t0 + next);
        } else {
            if (sd_sut_crashed(sig, sizeof sig)) { verdict = "crash"; snprintf(sut_exit, sizeof sut_exit, "signal:%s", sig); break; }
            pthread_mutex_lock(&t->lock);
            int abort_req = t->abort_req;
            t->wake_at = 0;
            pthread_mutex_unlock(&t->lock);
            if (abort_req) { verdict = "invalid"; break; }
            arm_abs(t->t0);                                    /* lead-in: wake at t0 */
        }
        struct _pulse p;
        MsgReceivePulse(chid, &p, sizeof p, NULL);             /* timer, kick (TX/abort) or SUT-exit pulse */
    }
    { struct itimerspec off; memset(&off, 0, sizeof off); timer_settime(timer_id, 0, &off, NULL); }

    /* Finish: close stunts, finalize the oracle, stop the SUT, then report. */
    pthread_mutex_lock(&t->lock);
    uint64_t stop = umin(rel, rs.end);
    t->accept_tx = 0;
    if (ok) {
        for (unsigned i = 0; i < r->n_faults; i++)
            if (rs.active[i]) {
                sd_ev_stunt(&sb, i, 0, (double)umin(r->faults[i].end_ns, stop) / 1e6); sd_emit(1, &sb);
                sd_trace(SD_TR_STUNT_OFF, "idx=%u t_ms=%.3f", i, (double)umin(r->faults[i].end_ns, stop) / 1e6);
            }
        sd_oracle_finish(t->o, otime(t, stop));
    }
    pthread_mutex_unlock(&t->lock);

    if (has_sut && strcmp(sut_exit, "spawn_failed")) {
        char ex[48]; sd_sut_stop(ex, sizeof ex);
        if (!verdict || strcmp(verdict, "crash")) snprintf(sut_exit, sizeof sut_exit, "%s", ex);
    }

    pthread_mutex_lock(&t->lock);
    uint8_t dig[32]; char hex[65];
    sd_sha256_final(&rs.hash, dig); sd_sha256_hex(dig, hex);
    if (!verdict) verdict = sd_verdict_from_oracle(r, t->o);
    sd_done_info d = { verdict, sut_exit, hex, "monotonic", &rs.late, t->dropped_sig,
                       sd_dev_overrun(&sd_can0) + sd_dev_overrun(&sd_imu0) - ovr0, t->released,
                       t->fe ? sd_fe_dropped(t->fe) : 0, t->fe ? sd_fe_injected(t->fe) : 0 };
    if (t->o) sd_ev_done(&sb, r, t->o, &d);
    else sd_sb_printf(&sb, "{\"ev\":\"done\",\"verdict\":\"invalid\",\"timebase\":\"monotonic\",\"error\":\"out of memory\"}\n");
    sd_emit(1, &sb);
    uint64_t p50 = sd_stats_quantile(&rs.late, 0.5), p99 = sd_stats_quantile(&rs.late, 0.99);
    sd_trace(SD_TR_TAKE_END, "take=%s verdict=%s", t->take_id, verdict);
    sd_log(SLOG2_INFO, "take %s done: verdict=%s sut=%s released=%" PRIu64 " lateness p50=%.1fus p99=%.1fus max=%.1fus sha=%s",
           t->take_id, verdict, sut_exit, t->released, p50 / 1e3, p99 / 1e3, rs.late.max_ns / 1e3, hex);
    sd_oracle_free(t->o); t->o = NULL;
    sd_fe_free(t->fe); t->fe = NULL;
    free(t->viol_ev); t->viol_ev = NULL;
    t->state = SD_STATE_LOADED;                                /* the reel stays loaded for the next take */
    pthread_mutex_unlock(&t->lock);
    free(rs.active); sd_stats_free(&rs.late); sd_sb_free(&sb);
}

static void *player_main(void *arg) {
    (void)arg;
    if (g_cfg.cpu >= 0) {
        unsigned mask = 1u << g_cfg.cpu;                       /* GET_AND_SET: in = new mask, out = old mask */
        if (ThreadCtl(_NTO_TCTL_RUNMASK_GET_AND_SET, &mask) == -1)
            sd_log(SLOG2_WARNING, "runmask cpu %d: %s", g_cfg.cpu, strerror(errno));
    }
    for (;;) {
        struct _pulse p;
        if (MsgReceivePulse(chid, &p, sizeof p, NULL) == -1) continue;
        if (p.code == SD_PC_GO) run_take(&g_take);             /* stale timer/kick pulses while idle are ignored */
    }
    return NULL;
}

int sd_player_start(void) {
    pthread_attr_t a; struct sched_param sp = { .sched_priority = g_cfg.player_prio };
    pthread_t tid;
    pthread_attr_init(&a);
    pthread_attr_setinheritsched(&a, PTHREAD_EXPLICIT_SCHED);
    pthread_attr_setschedpolicy(&a, SCHED_FIFO);
    pthread_attr_setschedparam(&a, &sp);
    pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
    int e = pthread_create(&tid, &a, player_main, NULL);
    pthread_attr_destroy(&a);
    if (e) { errno = e; return -1; }
    pthread_setname_np(tid, "sd-player");
    return 0;
}
