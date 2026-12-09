/* SPDX-License-Identifier: Apache-2.0 */
#include "props.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

typedef struct { int valid; double v; uint64_t t; } sigval;

typedef struct {
    int prev_trig;       /* last evaluated trigger condition */
    int open, violated;  /* RESPONSE obligation */
    uint64_t trig_t, deadline;
    int have_last; uint64_t last_t; int gap_flagged; double max_gap_ms; /* MAX_GAP */
    int in_excursion;    /* BOUND / NEVER */
    sd_prop_result res;
} pstate;

struct sd_oracle {
    const sd_reel *r;
    sigval *sv;
    pstate *ps;
    sd_violation_cb cb; void *ctx;
};

int sd_cmp(int op, double a, double b) {
    switch (op) {
    case SD_OP_LT: return a < b;  case SD_OP_LE: return a <= b;
    case SD_OP_GT: return a > b;  case SD_OP_GE: return a >= b;
    case SD_OP_EQ: return a == b; case SD_OP_NE: return a != b;
    default: return 0;
    }
}
static int sig_index(const sd_reel *r, uint16_t id) {
    for (unsigned i = 0; i < r->n_signals; i++) if (r->signals[i].id == id) return (int)i;
    return -1;
}
static int cond(const sd_oracle *o, uint16_t sig, int op, double val) {
    int i = sig_index(o->r, sig);
    if (i < 0 || !o->sv[i].valid) return 0;
    return sd_cmp(op, o->sv[i].v, val);
}
static double ms(uint64_t ns) { return (double)ns / 1e6; }

static void violate(sd_oracle *o, unsigned i, uint64_t t, double latency) {
    pstate *p = &o->ps[i];
    p->res.violations++;
    if (!p->res.failed) { p->res.failed = 1; p->res.first_violation_ms = ms(t); }
    if (o->cb) o->cb(o->ctx, i, t, latency);
}
static void minmargin(pstate *p, double m) { if (m < p->res.margin) p->res.margin = m; }

sd_oracle *sd_oracle_new(const sd_reel *r, sd_violation_cb cb, void *ctx) {
    sd_oracle *o = calloc(1, sizeof *o);
    if (!o) return NULL;
    o->r = r; o->cb = cb; o->ctx = ctx;
    o->sv = calloc(r->n_signals ? r->n_signals : 1, sizeof(sigval));
    o->ps = calloc(r->n_props ? r->n_props : 1, sizeof(pstate));
    if (!o->sv || !o->ps) { sd_oracle_free(o); return NULL; }
    for (unsigned i = 0; i < r->n_props; i++) {
        o->ps[i].res.first_violation_ms = -1; o->ps[i].res.latency_ms = -1; o->ps[i].res.margin = INFINITY;
    }
    return o;
}
void sd_oracle_free(sd_oracle *o) { if (o) { free(o->sv); free(o->ps); free(o); } }

/* RESPONSE: check whether an open obligation is satisfied at time t */
static void response_check_expect(sd_oracle *o, unsigned i, uint64_t t) {
    const sd_prop *q = &o->r->props[i]; pstate *p = &o->ps[i];
    if (!p->open || !cond(o, q->sig_exp, q->op_exp, q->val_exp)) return;
    double lat = ms(t - p->trig_t);
    minmargin(p, (double)q->within_ms - lat);
    if (lat > p->res.latency_ms) p->res.latency_ms = lat;
    p->open = 0; p->violated = 0;
}

static void gap_event(sd_oracle *o, unsigned i, uint64_t t) {
    const sd_prop *q = &o->r->props[i]; pstate *p = &o->ps[i];
    uint64_t after = (uint64_t)q->after_ms * 1000000ull;
    if (t >= after) {
        uint64_t ref = p->have_last && p->last_t > after ? p->last_t : after;
        double g = ms(t - ref);
        if (g > p->max_gap_ms) p->max_gap_ms = g;
        if (g > q->gap_ms && !p->gap_flagged) violate(o, i, ref + (uint64_t)q->gap_ms * 1000000ull, -1);
    }
    p->have_last = 1; p->last_t = t; p->gap_flagged = 0;
}

static void on_signal(sd_oracle *o, unsigned sidx, uint64_t t) {
    uint16_t sid = o->r->signals[sidx].id;
    for (unsigned i = 0; i < o->r->n_props; i++) {
        const sd_prop *q = &o->r->props[i]; pstate *p = &o->ps[i];
        switch (q->type) {
        case SD_P_RESPONSE:
            if (q->sig_trig == sid) {
                int c = cond(o, q->sig_trig, q->op_trig, q->val_trig);
                if (c && !p->prev_trig && !p->open) {
                    p->open = 1; p->violated = 0; p->trig_t = t;
                    p->deadline = t + (uint64_t)q->within_ms * 1000000ull;
                    p->res.triggers++;
                }
                p->prev_trig = c;
                response_check_expect(o, i, t);
            }
            if (q->sig_exp == sid) response_check_expect(o, i, t);
            break;
        case SD_P_MAX_GAP:
            if ((q->flags & SD_PROPF_GAP_SIGNAL) && q->sig_trig == sid) gap_event(o, i, t);
            break;
        case SD_P_BOUND:
            if (q->sig_trig == sid) {
                double v = o->sv[sidx].v;
                minmargin(p, fmin(v - q->val_trig, q->val_exp - v));
                int out = v < q->val_trig || v > q->val_exp;
                if (out && !p->in_excursion) violate(o, i, t, -1);
                p->in_excursion = out;
            }
            break;
        case SD_P_NEVER:
            if (q->sig_trig == sid) {
                double v = o->sv[sidx].v, d;
                switch (q->op_trig) {
                case SD_OP_LT: case SD_OP_LE: d = v - q->val_trig; break;
                case SD_OP_GT: case SD_OP_GE: d = q->val_trig - v; break;
                case SD_OP_EQ: d = fabs(v - q->val_trig); break;
                default: d = -fabs(v - q->val_trig); break;
                }
                minmargin(p, d);
                int bad = sd_cmp(q->op_trig, v, q->val_trig);
                if (bad && !p->in_excursion) violate(o, i, t, -1);
                p->in_excursion = bad;
            }
            break;
        }
    }
}

static void set_sig(sd_oracle *o, unsigned i, double v, uint64_t t) {
    o->sv[i].valid = 1; o->sv[i].v = v; o->sv[i].t = t;
    on_signal(o, i, t);
}

void sd_oracle_rx(sd_oracle *o, uint64_t t, const sd_record *rec) {
    sd_oracle_tick(o, t);
    if (rec->len == 14) {
        uint32_t id; uint8_t dlc, fl, d[8]; sd_rec_get_can(rec, &id, &dlc, &fl, d);
        for (unsigned i = 0; i < o->r->n_signals; i++) {
            const sd_signal *s = &o->r->signals[i];
            if (s->src == SD_SRC_CAN_RX && s->can_id == id) set_sig(o, i, sd_sig_decode(s, d), t);
        }
    } else if (rec->len == 28) {
        float v[6]; uint32_t seq; sd_rec_get_imu(rec, v, &seq);
        for (unsigned i = 0; i < o->r->n_signals; i++) {
            const sd_signal *s = &o->r->signals[i];
            if (s->src == SD_SRC_IMU && s->aux < 6) set_sig(o, i, v[s->aux] * s->scale + s->offset, t);
        }
    }
}

void sd_oracle_tx(sd_oracle *o, uint64_t t, uint32_t can_id, const uint8_t data[8]) {
    sd_oracle_tick(o, t);
    for (unsigned i = 0; i < o->r->n_props; i++) {
        const sd_prop *q = &o->r->props[i];
        if (q->type == SD_P_MAX_GAP && !(q->flags & SD_PROPF_GAP_SIGNAL) && q->src_can_id == can_id) {
            gap_event(o, i, t);
        }
    }
    for (unsigned i = 0; i < o->r->n_signals; i++) {
        const sd_signal *s = &o->r->signals[i];
        if (s->src == SD_SRC_CAN_TX && s->can_id == can_id) set_sig(o, i, sd_sig_decode(s, data), t);
    }
}

void sd_oracle_truth(sd_oracle *o, uint64_t t, uint16_t truth_id, double value) {
    sd_oracle_tick(o, t);
    for (unsigned i = 0; i < o->r->n_signals; i++) {
        const sd_signal *s = &o->r->signals[i];
        if (s->src == SD_SRC_TRUTH && s->aux == truth_id) set_sig(o, i, value * s->scale + s->offset, t);
    }
}

void sd_oracle_tick(sd_oracle *o, uint64_t t) {
    for (unsigned i = 0; i < o->r->n_props; i++) {
        const sd_prop *q = &o->r->props[i]; pstate *p = &o->ps[i];
        if (q->type == SD_P_RESPONSE && p->open && !p->violated && t > p->deadline) {
            p->violated = 1;
            violate(o, i, p->deadline, -1);
        } else if (q->type == SD_P_MAX_GAP && !p->gap_flagged) {
            uint64_t after = (uint64_t)q->after_ms * 1000000ull;
            if (t < after) continue;
            uint64_t ref = p->have_last && p->last_t > after ? p->last_t : after;
            uint64_t lim = ref + (uint64_t)q->gap_ms * 1000000ull;
            if (t > lim) { p->gap_flagged = 1; violate(o, i, lim, -1); }
        }
    }
}

uint64_t sd_oracle_next_deadline(const sd_oracle *o) {
    uint64_t m = UINT64_MAX;
    for (unsigned i = 0; i < o->r->n_props; i++) {
        const sd_prop *q = &o->r->props[i]; const pstate *p = &o->ps[i];
        if (q->type == SD_P_RESPONSE && p->open && !p->violated && p->deadline + 1 < m) m = p->deadline + 1;
        if (q->type == SD_P_MAX_GAP && !p->gap_flagged) {
            uint64_t after = (uint64_t)q->after_ms * 1000000ull;
            uint64_t ref = p->have_last && p->last_t > after ? p->last_t : after;
            uint64_t lim = ref + (uint64_t)q->gap_ms * 1000000ull + 1;
            if (lim < m) m = lim;
        }
    }
    return m;
}

void sd_oracle_finish(sd_oracle *o, uint64_t t) {
    sd_oracle_tick(o, t);
    for (unsigned i = 0; i < o->r->n_props; i++) {
        const sd_prop *q = &o->r->props[i]; pstate *p = &o->ps[i];
        switch (q->type) {
        case SD_P_RESPONSE:
            if (p->open && p->violated) {
                double m = (double)q->within_ms - ms(t - p->trig_t);
                if (m < -1000.0 - q->within_ms) m = -1000.0 - q->within_ms;
                minmargin(p, m); p->res.latency_ms = -1;
            }
            if (p->res.triggers == 0) { p->res.vacuous = 1; p->res.margin = q->within_ms; }
            break;
        case SD_P_MAX_GAP: {
            uint64_t after = (uint64_t)q->after_ms * 1000000ull;
            if (t > after) {
                uint64_t ref = p->have_last && p->last_t > after ? p->last_t : after;
                double g = ms(t - ref);
                if (g > p->max_gap_ms) p->max_gap_ms = g;
            }
            p->res.margin = (double)q->gap_ms - p->max_gap_ms;
            break;
        }
        default:
            if (isinf(p->res.margin)) p->res.margin = 0;
            break;
        }
        if (isinf(p->res.margin)) p->res.margin = q->within_ms;
    }
}

int sd_oracle_value(const sd_oracle *o, unsigned i, double *v) {
    if (i >= o->r->n_signals || !o->sv[i].valid) return 0;
    *v = o->sv[i].v; return 1;
}
const sd_prop_result *sd_oracle_result(const sd_oracle *o, unsigned i) { return &o->ps[i].res; }
