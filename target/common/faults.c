/* SPDX-License-Identifier: Apache-2.0 */
#include "faults.h"
#include <stdlib.h>
#include <string.h>

#define STUCK_SLOTS 16

typedef struct { uint64_t release_ns, seq; sd_record rec; } item;
typedef struct { int used; uint32_t key; uint8_t payload[36]; uint8_t len; } stuck_slot;

typedef struct {
    sd_prng rng;
    stuck_slot stuck[STUCK_SLOTS];
    uint64_t flood_next;   /* next FLOOD frame time */
    uint32_t flood_seq;
} fstate;

struct sd_fe {
    const sd_reel *reel;
    fstate *st;
    item *heap; size_t n, cap;
    uint64_t seq, dropped, injected;
};

static int before(const item *a, const item *b) {
    return a->release_ns < b->release_ns || (a->release_ns == b->release_ns && a->seq < b->seq);
}
static int heap_push(sd_fe *fe, uint64_t rel, const sd_record *r) {
    if (fe->n == fe->cap) {
        size_t nc = fe->cap ? fe->cap * 2 : 256;
        item *h = realloc(fe->heap, nc * sizeof *h);
        if (!h) return -1;
        fe->heap = h; fe->cap = nc;
    }
    size_t i = fe->n++;
    fe->heap[i].release_ns = rel; fe->heap[i].seq = fe->seq++; fe->heap[i].rec = *r;
    while (i) {
        size_t p = (i - 1) / 2;
        if (!before(&fe->heap[i], &fe->heap[p])) break;
        item t = fe->heap[i]; fe->heap[i] = fe->heap[p]; fe->heap[p] = t; i = p;
    }
    return 0;
}
static void heap_pop(sd_fe *fe, item *out) {
    *out = fe->heap[0];
    fe->heap[0] = fe->heap[--fe->n];
    size_t i = 0;
    for (;;) {
        size_t l = 2 * i + 1, r = l + 1, m = i;
        if (l < fe->n && before(&fe->heap[l], &fe->heap[m])) m = l;
        if (r < fe->n && before(&fe->heap[r], &fe->heap[m])) m = r;
        if (m == i) break;
        item t = fe->heap[i]; fe->heap[i] = fe->heap[m]; fe->heap[m] = t; i = m;
    }
}

sd_fe *sd_fe_new(const sd_reel *r, uint64_t take_seed) {
    sd_fe *fe = calloc(1, sizeof *fe);
    if (!fe) return NULL;
    fe->reel = r;
    fe->st = calloc(r->n_faults ? r->n_faults : 1, sizeof(fstate));
    if (!fe->st) { free(fe); return NULL; }
    for (unsigned i = 0; i < r->n_faults; i++) {
        sd_prng_seed(&fe->st[i].rng, sd_fault_seed(take_seed, i));
        fe->st[i].flood_next = r->faults[i].start_ns;
    }
    return fe;
}
void sd_fe_free(sd_fe *fe) { if (fe) { free(fe->st); free(fe->heap); free(fe); } }
uint64_t sd_fe_dropped(const sd_fe *fe) { return fe->dropped; }
uint64_t sd_fe_injected(const sd_fe *fe) { return fe->injected; }

int sd_fe_active(const sd_fe *fe, unsigned idx, uint64_t t) {
    const sd_fault *f = &fe->reel->faults[idx];
    return t >= f->start_ns && t < f->end_ns;
}

static int matches(const sd_fault *f, const sd_record *r, uint32_t *can_id) {
    if (f->channel != r->channel) return 0;
    *can_id = 0;
    if (r->len == 14) { /* CAN payload */
        uint8_t dlc, fl, d[8]; sd_rec_get_can(r, can_id, &dlc, &fl, d);
        if (f->can_id_mask && ((*can_id & f->can_id_mask) != (f->can_id & f->can_id_mask))) return 0;
    }
    return 1;
}

static const sd_signal *find_rx_signal(const sd_reel *r, uint32_t sig_id, uint32_t can_id) {
    for (unsigned i = 0; i < r->n_signals; i++)
        if (r->signals[i].id == sig_id && r->signals[i].src == SD_SRC_CAN_RX && r->signals[i].can_id == can_id) return &r->signals[i];
    return NULL;
}

/* Add delta to the targeted value(s) of a record: IMU axes by mask, or one CAN signal (re-encoded, saturating). */
static void add_to_target(const sd_reel *reel, const sd_fault *f, sd_record *r, uint32_t can_id, double (*delta)(void *, int), void *ctx) {
    if (r->len == 28) {
        float v[6]; uint32_t seq; sd_rec_get_imu(r, v, &seq);
        uint32_t mask = f->target ? f->target : 0x3F;
        for (int k = 0; k < 6; k++) if (mask & (1u << k)) v[k] = (float)(v[k] + delta(ctx, k));
        sd_rec_set_imu(r, v, seq);
    } else if (r->len == 14) {
        const sd_signal *s = find_rx_signal(reel, f->target, can_id);
        if (!s) return;
        uint32_t id; uint8_t dlc, fl, d[8]; sd_rec_get_can(r, &id, &dlc, &fl, d);
        sd_sig_encode(s, d, sd_sig_decode(s, d) + delta(ctx, 0));
        sd_rec_set_can(r, id, dlc, fl, d);
    }
}
typedef struct { sd_prng *rng; double sigma; } noise_ctx;
static double noise_delta(void *c, int k) { (void)k; noise_ctx *n = c; return n->sigma * sd_prng_gauss(n->rng); }
static double const_delta(void *c, int k) { (void)k; return *(double *)c; }

int sd_fe_push(sd_fe *fe, const sd_record *in) {
    const sd_reel *reel = fe->reel;
    sd_record r = *in;
    uint64_t rel = in->t_ns;
    for (unsigned i = 0; i < reel->n_faults; i++) {
        const sd_fault *f = &reel->faults[i]; fstate *s = &fe->st[i];
        uint32_t can_id;
        if (f->type == SD_F_FLOOD || !matches(f, &r, &can_id)) continue;
        int active = in->t_ns >= f->start_ns && in->t_ns < f->end_ns;
        if (f->type == SD_F_STUCK) {
            uint32_t key = can_id; stuck_slot *slot = NULL;
            for (int k = 0; k < STUCK_SLOTS; k++)
                if (s->stuck[k].used && s->stuck[k].key == key) { slot = &s->stuck[k]; break; }
            if (!active && in->t_ns < f->start_ns) {
                if (!slot) for (int k = 0; k < STUCK_SLOTS; k++) if (!s->stuck[k].used) { slot = &s->stuck[k]; break; }
                if (slot) { slot->used = 1; slot->key = key; slot->len = r.len; memcpy(slot->payload, r.payload, 36); }
            } else if (active && slot) {
                memcpy(r.payload, slot->payload, 36); r.len = slot->len;
            }
            continue;
        }
        if (!active) continue;
        switch (f->type) {
        case SD_F_DROP: {
            float p = f->p > 0 ? f->p : 1.0f;
            if (sd_prng_unit(&s->rng) < p) { fe->dropped++; return 0; }
            break;
        }
        case SD_F_NOISE: { noise_ctx c = { &s->rng, f->params[0] }; add_to_target(reel, f, &r, can_id, noise_delta, &c); break; }
        case SD_F_BIAS: {
            double d = f->params[0] + f->params[1] * (double)(in->t_ns - f->start_ns) / 1e9;
            add_to_target(reel, f, &r, can_id, const_delta, &d); break;
        }
        case SD_F_DELAY: {
            double ms = f->params[0] + (f->params[1] > 0 ? f->params[1] * sd_prng_unit(&s->rng) : 0.0);
            if (ms > 0) rel += (uint64_t)(ms * 1e6);
            break;
        }
        case SD_F_BITFLIP: {
            float p = f->p > 0 ? f->p : 1.0f;
            if (sd_prng_unit(&s->rng) >= p) break;
            int k = f->params[0] >= 1 ? (int)f->params[0] : 1;
            unsigned nbits; uint8_t *base;
            if (r.len == 14) { nbits = 8u * (r.payload[4] > 8 ? 8 : r.payload[4]); base = r.payload + 6; }
            else if (r.len == 28) { nbits = 24u * 8u; base = r.payload; }
            else break;
            for (int j = 0; j < k && nbits; j++) {
                unsigned b = (unsigned)(sd_prng_next(&s->rng) % nbits);
                base[b / 8] ^= (uint8_t)(1u << (b % 8));
            }
            break;
        }
        case SD_F_SKEW:
            if (r.len == 28 || r.len == 14) {
                double ns = f->params[0];
                if (ns < 0 && (double)r.t_ns < -ns) r.t_ns = 0; else r.t_ns = (uint64_t)((double)r.t_ns + ns);
            }
            break;
        default: break;
        }
    }
    if (heap_push(fe, rel, &r) < 0) return -1;
    return 1;
}

static void gen_floods(sd_fe *fe, uint64_t upto) {
    const sd_reel *reel = fe->reel;
    for (unsigned i = 0; i < reel->n_faults; i++) {
        const sd_fault *f = &reel->faults[i]; fstate *s = &fe->st[i];
        if (f->type != SD_F_FLOOD || f->params[0] <= 0) continue;
        uint64_t period = (uint64_t)(1e9 / f->params[0]);
        if (!period) period = 1;
        while (s->flood_next < f->end_ns && s->flood_next <= upto) {
            sd_record r; memset(&r, 0, sizeof r);
            uint8_t d[8]; memset(d, (int)((unsigned)f->params[1] & 0xFF), 8);
            r.t_ns = s->flood_next; r.channel = f->channel;
            sd_rec_set_can(&r, f->can_id, 8, 0, d);
            if (heap_push(fe, s->flood_next, &r) < 0) return;
            fe->injected++; s->flood_seq++;
            s->flood_next += period;
        }
    }
}

uint64_t sd_fe_next_due(sd_fe *fe) {
    uint64_t m = fe->n ? fe->heap[0].release_ns : UINT64_MAX;
    for (unsigned i = 0; i < fe->reel->n_faults; i++) {
        const sd_fault *f = &fe->reel->faults[i];
        if (f->type == SD_F_FLOOD && f->params[0] > 0 && fe->st[i].flood_next < f->end_ns && fe->st[i].flood_next < m)
            m = fe->st[i].flood_next;
    }
    return m;
}

int sd_fe_pop(sd_fe *fe, uint64_t now, sd_record *out, uint64_t *release_ns) {
    gen_floods(fe, now);
    if (!fe->n || fe->heap[0].release_ns > now) return 0;
    item it; heap_pop(fe, &it);
    *out = it.rec; *release_ns = it.release_ns;
    return 1;
}
