/* Tiny test harness + in-memory reel builder for the portable C tests. SPDX-License-Identifier: Apache-2.0 */
#ifndef SD_TB_H
#define SD_TB_H
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../common/reel.h"

static int tb_fail = 0, tb_n = 0;
#define CHECK(c) do { tb_n++; if (!(c)) { tb_fail++; fprintf(stderr, "FAIL %s:%d: %s\n", __FILE__, __LINE__, #c); } } while (0)
#define CHECK_NEAR(a, b, eps) CHECK(((a) - (b)) < (eps) && ((b) - (a)) < (eps))
#define TB_DONE() do { printf("%d checks, %d failed\n", tb_n, tb_fail); return tb_fail ? 1 : 0; } while (0)

typedef struct {
    sd_channel ch[8]; int nch;
    sd_signal sig[16]; int nsig;
    sd_fault f[8]; int nf;
    sd_prop p[8]; int np;
    sd_record *rec; int nrec, caprec;
    uint64_t duration_ns, seed;
} tb_reel;

static inline void w16(uint8_t *p, uint16_t v) { p[0] = (uint8_t)v; p[1] = (uint8_t)(v >> 8); }
static inline void w32(uint8_t *p, uint32_t v) { for (int i = 0; i < 4; i++) p[i] = (uint8_t)(v >> (8 * i)); }
static inline void w64(uint8_t *p, uint64_t v) { for (int i = 0; i < 8; i++) p[i] = (uint8_t)(v >> (8 * i)); }
static inline void wf32(uint8_t *p, float f) { uint32_t u; memcpy(&u, &f, 4); w32(p, u); }
static inline void wf64(uint8_t *p, double d) { uint64_t u; memcpy(&u, &d, 8); w64(p, u); }

static inline void tb_add_rec(tb_reel *b, const sd_record *r) {
    if (b->nrec == b->caprec) { b->caprec = b->caprec ? b->caprec * 2 : 64; b->rec = realloc(b->rec, b->caprec * sizeof *b->rec); }
    b->rec[b->nrec++] = *r;
}
static inline void tb_can(tb_reel *b, uint64_t t, uint8_t ch, uint32_t id, const uint8_t d[8]) {
    sd_record r; memset(&r, 0, sizeof r); r.t_ns = t; r.channel = ch; sd_rec_set_can(&r, id, 8, 0, d); tb_add_rec(b, &r);
}
static inline void tb_imu(tb_reel *b, uint64_t t, uint8_t ch, const float v[6], uint32_t seq) {
    sd_record r; memset(&r, 0, sizeof r); r.t_ns = t; r.channel = ch; sd_rec_set_imu(&r, v, seq); tb_add_rec(b, &r);
}
static inline void tb_truth(tb_reel *b, uint64_t t, uint8_t ch, uint16_t id, double v) {
    sd_record r; memset(&r, 0, sizeof r); r.t_ns = t; r.channel = ch; r.len = 12; w16(r.payload, id); wf64(r.payload + 4, v); tb_add_rec(b, &r);
}

/* Serialize to a malloc'd buffer. */
static inline uint8_t *tb_build(const tb_reel *b, size_t *len) {
    size_t oc = 64, os = oc + 24 * b->nch, of = os + 48 * b->nsig, op = of + 64 * b->nf, orr = op + 64 * b->np;
    *len = orr + 48 * (size_t)b->nrec;
    uint8_t *u = calloc(1, *len);
    memcpy(u, SD_REEL_MAGIC, 8); w32(u + 8, 1); w64(u + 16, b->duration_ns); w64(u + 24, b->seed);
    w16(u + 32, (uint16_t)b->nch); w16(u + 34, (uint16_t)b->nsig); w16(u + 36, (uint16_t)b->nf); w16(u + 38, (uint16_t)b->np);
    w32(u + 40, (uint32_t)b->nrec); w32(u + 44, (uint32_t)oc); w32(u + 48, (uint32_t)os); w32(u + 52, (uint32_t)of);
    w32(u + 56, (uint32_t)op); w32(u + 60, (uint32_t)orr);
    for (int i = 0; i < b->nch; i++) { uint8_t *p = u + oc + 24 * i; p[0] = b->ch[i].id; p[1] = b->ch[i].kind; w16(p + 2, b->ch[i].rate_hint_hz); memcpy(p + 4, b->ch[i].name, strlen(b->ch[i].name)); }
    for (int i = 0; i < b->nsig; i++) {
        const sd_signal *s = &b->sig[i]; uint8_t *p = u + os + 48 * i;
        w16(p, s->id); p[2] = s->src; p[3] = s->flags; w32(p + 4, s->can_id); p[8] = s->start_bit; p[9] = s->len; w16(p + 10, s->aux);
        wf64(p + 12, s->scale); wf64(p + 20, s->offset); memcpy(p + 28, s->name, strlen(s->name));
    }
    for (int i = 0; i < b->nf; i++) {
        const sd_fault *f = &b->f[i]; uint8_t *p = u + of + 64 * i;
        p[0] = f->type; p[1] = f->channel; w32(p + 4, f->can_id); w32(p + 8, f->can_id_mask); w32(p + 12, f->target);
        w64(p + 16, f->start_ns); w64(p + 24, f->end_ns); wf32(p + 32, f->p);
        for (int k = 0; k < 4; k++) wf32(p + 36 + 4 * k, f->params[k]);
    }
    for (int i = 0; i < b->np; i++) {
        const sd_prop *q = &b->p[i]; uint8_t *p = u + op + 64 * i;
        p[0] = q->type; p[1] = q->op_trig; p[2] = q->op_exp; p[3] = q->flags; w16(p + 4, q->sig_trig); w16(p + 6, q->sig_exp);
        wf64(p + 8, q->val_trig); wf64(p + 16, q->val_exp); w32(p + 24, q->within_ms); w32(p + 28, q->gap_ms);
        w32(p + 32, q->after_ms); w32(p + 36, q->src_can_id); memcpy(p + 40, q->name, strlen(q->name));
    }
    for (int i = 0; i < b->nrec; i++) {
        uint8_t *p = u + orr + 48 * i; w64(p, b->rec[i].t_ns); p[8] = b->rec[i].channel; p[9] = b->rec[i].len; memcpy(p + 12, b->rec[i].payload, 36);
    }
    return u;
}
#endif
