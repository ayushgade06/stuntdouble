/* SPDX-License-Identifier: Apache-2.0 */
#include "tiltalarm_logic.h"
#include "../../common/sim.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

void tilt_init(tilt_state *s, int bug) { memset(s, 0, sizeof *s); s->bug = bug; s->next_ns = TILT_PERIOD_NS; }

void tilt_on_imu(tilt_state *s, uint64_t now, const sd_imu_sample *m) {
    /* A repeated sequence number means the sample is a duplicate (e.g. a frozen sensor): not fresh. */
    if (s->have && m->seq == s->last_seq) return;
    s->roll_deg = atan2(m->ay, m->az) * 180.0 / M_PI;
    s->last_ns = now; s->last_seq = m->seq; s->have = 1;
}

uint64_t tilt_next_timer(const tilt_state *s) { return s->next_ns; }

int tilt_on_timer(tilt_state *s, uint64_t now, sd_can_frame *out, int max_out) {
    while (s->next_ns <= now) s->next_ns += TILT_PERIOD_NS;
    int alarm = s->have && fabs(s->roll_deg) > TILT_LIMIT_DEG;
    if (!s->bug && (!s->have || now - s->last_ns > TILT_STALE_NS)) alarm = 1; /* FIX: fail safe on IMU loss */
    if (max_out < 1) return 0;
    memset(&out[0], 0, sizeof out[0]);
    out[0].t_ns = now; out[0].id = TILT_ALARM_ID; out[0].dlc = 2;
    out[0].data[0] = (uint8_t)alarm;
    double r = fabs(s->roll_deg); out[0].data[1] = (uint8_t)(r > 255 ? 255 : r);
    return 1;
}

static void *vt_create(int v) { tilt_state *s = malloc(sizeof *s); if (s) tilt_init(s, v); return s; }
static void vt_destroy(void *p) { free(p); }
static void vt_can(void *p, uint64_t t, const sd_can_frame *f) { (void)p; (void)t; (void)f; }
static void vt_imu(void *p, uint64_t t, const sd_imu_sample *m) { tilt_on_imu(p, t, m); }
static uint64_t vt_next(void *p) { return tilt_next_timer(p); }
static int vt_timer(void *p, uint64_t t, sd_can_frame *o, int n) { return tilt_on_timer(p, t, o, n); }
const sd_sut_vt sd_sut_tiltalarm = { "tiltalarm", vt_create, vt_destroy, vt_can, vt_imu, vt_next, vt_timer };
