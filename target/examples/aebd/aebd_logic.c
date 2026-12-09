/* SPDX-License-Identifier: Apache-2.0 */
#include "aebd_logic.h"
#include "../../common/sim.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

double aebd_ttc(double dist_m, double rel_mps) {
    double closing = -rel_mps;
    return closing > 0.1 ? dist_m / closing : INFINITY;
}

void aebd_init(aebd_state *s, int bug) {
    memset(s, 0, sizeof *s);
    s->bug = bug;
    s->fresh_ttc = INFINITY;
    s->next_ns = AEBD_PERIOD_NS;
}

void aebd_on_can(aebd_state *s, uint64_t now, const sd_can_frame *f) {
    if (f->id == AEBD_RADAR_ID && f->dlc >= 5) {
        uint16_t d = (uint16_t)(f->data[0] | f->data[1] << 8);
        int16_t v = (int16_t)(uint16_t)(f->data[2] | f->data[3] << 8);
        s->dist_m = d / 100.0; s->rel_mps = v / 100.0;
        if (!s->have_fresh || f->data[4] != s->counter) {
            s->have_fresh = 1; s->counter = f->data[4];
            s->fresh_ns = now; s->fresh_ttc = aebd_ttc(s->dist_m, s->rel_mps);
        }
        s->have_radar = 1;
    } else if (f->id == AEBD_WHEEL_ID && f->dlc >= 2) {
        s->ego_kmh = (uint16_t)(f->data[0] | f->data[1] << 8) / 100.0;
    }
}

void aebd_on_imu(aebd_state *s, uint64_t now, const sd_imu_sample *m) { (void)now; s->imu_ax = m->ax; }

uint64_t aebd_next_timer(const aebd_state *s) { return s->next_ns; }

int aebd_on_timer(aebd_state *s, uint64_t now, sd_can_frame *out, int max_out) {
    while (s->next_ns <= now) s->next_ns += AEBD_PERIOD_NS;
    double brake = 0.0;
    if (s->have_radar && s->ego_kmh > 1.0) {
        double ttc;
        int stale = 0;
        if (!s->bug && now - s->fresh_ns > AEBD_STALE_NS) {
            /* FIX: radar data is stale (alive counter frozen or frames missing): degrade to a
             * conservative estimate and pre-brake. */
            ttc = s->fresh_ttc - (double)(now - s->fresh_ns) / 1e9;
            stale = 1;
        } else
            ttc = aebd_ttc(s->dist_m, s->rel_mps); /* BUG variant: trusts the last value whatever its age */
        if (ttc < 1.2) brake = 1.0;
        else if (ttc < 2.0) brake = 0.4;
        if (stale && brake < 0.4) brake = 0.4;
    }
    s->last_brake = brake;
    if (max_out < 1) return 0;
    memset(&out[0], 0, sizeof out[0]);
    out[0].t_ns = now; out[0].id = AEBD_BRAKE_ID; out[0].dlc = 1;
    out[0].data[0] = (uint8_t)lround(brake * 250.0);
    return 1;
}

/* Simulator adapter */
static void *vt_create(int v) { aebd_state *s = malloc(sizeof *s); if (s) aebd_init(s, v); return s; }
static void vt_destroy(void *p) { free(p); }
static void vt_can(void *p, uint64_t t, const sd_can_frame *f) { aebd_on_can(p, t, f); }
static void vt_imu(void *p, uint64_t t, const sd_imu_sample *m) { aebd_on_imu(p, t, m); }
static uint64_t vt_next(void *p) { return aebd_next_timer(p); }
static int vt_timer(void *p, uint64_t t, sd_can_frame *o, int n) { return aebd_on_timer(p, t, o, n); }
const sd_sut_vt sd_sut_aebd = { "aebd", vt_create, vt_destroy, vt_can, vt_imu, vt_next, vt_timer };
