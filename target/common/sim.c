/* SPDX-License-Identifier: Apache-2.0 */
#include "sim.h"
#include "events.h"
#include "faults.h"
#include "props.h"
#include <stdlib.h>
#include <string.h>

#define SD_VERSION "0.1.0"
const char *sd_version(void) { return SD_VERSION; }
void sd_free(void *p) { free(p); }

extern const sd_sut_vt sd_sut_aebd;      /* examples/aebd/aebd_logic.c */
extern const sd_sut_vt sd_sut_tiltalarm; /* examples/tiltalarm/tiltalarm_logic.c */

static const sd_sut_vt *find_sut(const char *name, int *variant) {
    *variant = 0;
    if (!strcmp(name, "aebd")) return &sd_sut_aebd;
    if (!strcmp(name, "aebd-bug")) { *variant = 1; return &sd_sut_aebd; }
    if (!strcmp(name, "tiltalarm")) return &sd_sut_tiltalarm;
    if (!strcmp(name, "tiltalarm-bug")) { *variant = 1; return &sd_sut_tiltalarm; }
    return NULL;
}

typedef struct { sd_sb *sb; const sd_reel *r; } vctx;
static void on_violation(void *c, unsigned prop, uint64_t t, double lat) {
    vctx *v = c; sd_ev_violation(v->sb, v->r, prop, (double)t / 1e6, lat);
}
static uint64_t umin(uint64_t a, uint64_t b) { return a < b ? a : b; }

char *sd_sim_run(const uint8_t *buf, size_t len, uint64_t seed, const char *sut_name,
                 unsigned signal_rate_hz, unsigned tail_ms, int *err) {
    *err = SD_OK;
    int variant; const sd_sut_vt *vt = find_sut(sut_name ? sut_name : "", &variant);
    if (!vt) { *err = -100; return NULL; }
    sd_reel r; int rc = sd_reel_parse(buf, len, &r);
    if (rc) { *err = rc; return NULL; }

    sd_sb sb; sd_sb_init(&sb);
    vctx vc = { &sb, &r };
    sd_fe *fe = sd_fe_new(&r, seed);
    sd_oracle *o = sd_oracle_new(&r, on_violation, &vc);
    void *sut = vt->create(variant);
    uint8_t *active = calloc(r.n_faults ? r.n_faults : 1, 1);
    if (!fe || !o || !sut || !active) { *err = SD_E_NOMEM; goto out; }

    sd_sha256 h; sd_sha256_init(&h);
    uint64_t end = r.duration_ns + (uint64_t)tail_ms * 1000000ull;
    uint64_t sig_period = signal_rate_hz ? 1000000000ull / signal_rate_hz : UINT64_MAX;
    uint64_t next_sig = 0, released = 0, now = 0;
    uint32_t ri = 0;
    sd_record rec;
    sd_ev_armed(&sb, 0, "virtual");

    for (;;) {
        uint64_t t_rec = UINT64_MAX;
        if (ri < r.n_records) { sd_reel_record(&r, ri, &rec); t_rec = rec.t_ns; }
        uint64_t t_b = UINT64_MAX;
        for (unsigned i = 0; i < r.n_faults; i++) {
            const sd_fault *f = &r.faults[i];
            if (f->start_ns > now || (f->start_ns == now && !active[i] && now < f->end_ns)) t_b = umin(t_b, f->start_ns);
            if (f->end_ns > now || (f->end_ns == now && active[i])) t_b = umin(t_b, f->end_ns);
        }
        now = umin(umin(umin(t_rec, sd_fe_next_due(fe)), umin(vt->next_timer_ns(sut), sd_oracle_next_deadline(o))),
                   umin(umin(t_b, next_sig), end));
        if (now >= end) break;

        for (unsigned i = 0; i < r.n_faults; i++) {
            int a = sd_fe_active(fe, i, now);
            if (a != active[i]) { active[i] = (uint8_t)a; sd_ev_stunt(&sb, i, a, (double)(a ? r.faults[i].start_ns : r.faults[i].end_ns) / 1e6); }
        }
        while (ri < r.n_records) {
            sd_reel_record(&r, ri, &rec);
            if (rec.t_ns > now) break;
            ri++;
            if (rec.len == 12) { uint16_t tid; double v; sd_rec_get_truth(&rec, &tid, &v); sd_oracle_truth(o, rec.t_ns, tid, v); }
            else if (sd_fe_push(fe, &rec) < 0) { *err = SD_E_NOMEM; goto out; }
        }
        uint64_t rel;
        while (sd_fe_pop(fe, now, &rec, &rel)) {
            released++;
            sd_stream_hash_add(&h, rel, &rec);
            if (rec.len == 14) {
                sd_can_frame f; memset(&f, 0, sizeof f); uint8_t fl;
                sd_rec_get_can(&rec, &f.id, &f.dlc, &fl, f.data); f.flags = fl; f.t_ns = rel;
                vt->on_can(sut, rel, &f);
            } else if (rec.len == 28) {
                sd_imu_sample s; memset(&s, 0, sizeof s); float v[6];
                sd_rec_get_imu(&rec, v, &s.seq); s.t_ns = rec.t_ns;
                s.ax = v[0]; s.ay = v[1]; s.az = v[2]; s.gx = v[3]; s.gy = v[4]; s.gz = v[5];
                vt->on_imu(sut, rel, &s);
            }
            sd_oracle_rx(o, rel, &rec);
        }
        if (vt->next_timer_ns(sut) <= now) {
            sd_can_frame tx[8];
            int n = vt->on_timer(sut, now, tx, 8);
            for (int k = 0; k < n; k++) {
                sd_oracle_tx(o, now, tx[k].id, tx[k].data);
                sd_ev_tx(&sb, (double)now / 1e6, tx[k].id, tx[k].dlc, tx[k].data);
            }
        }
        sd_oracle_tick(o, now);
        if (now >= next_sig) { sd_ev_sig(&sb, (double)now / 1e6, &r, o); next_sig += sig_period; }
    }
    for (unsigned i = 0; i < r.n_faults; i++)
        if (active[i]) sd_ev_stunt(&sb, i, 0, (double)umin(r.faults[i].end_ns, end) / 1e6);
    sd_oracle_finish(o, end);

    uint8_t dig[32]; char hex[65];
    sd_sha256_final(&h, dig); sd_sha256_hex(dig, hex);
    sd_done_info d = { sd_verdict_from_oracle(&r, o), "terminated", hex, "virtual", NULL,
                       0, 0, released, sd_fe_dropped(fe), sd_fe_injected(fe) };
    sd_ev_done(&sb, &r, o, &d);
    if (sb.oom) *err = SD_E_NOMEM;

out:
    if (sut) vt->destroy(sut);
    free(active); sd_oracle_free(o); sd_fe_free(fe); sd_reel_free(&r);
    if (*err) { sd_sb_free(&sb); return NULL; }
    return sb.s;
}
