/* SPDX-License-Identifier: Apache-2.0 */
#include "reel.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

static uint16_t rd16(const uint8_t *p) { return (uint16_t)(p[0] | (p[1] << 8)); }
static uint32_t rd32(const uint8_t *p) { return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24); }
static uint64_t rd64(const uint8_t *p) { return (uint64_t)rd32(p) | ((uint64_t)rd32(p + 4) << 32); }
static float rdf32(const uint8_t *p) { uint32_t u = rd32(p); float f; memcpy(&f, &u, 4); return f; }
static double rdf64(const uint8_t *p) { uint64_t u = rd64(p); double d; memcpy(&d, &u, 8); return d; }
static void wr32(uint8_t *p, uint32_t v) { p[0] = (uint8_t)v; p[1] = (uint8_t)(v >> 8); p[2] = (uint8_t)(v >> 16); p[3] = (uint8_t)(v >> 24); }
static void wrf32(uint8_t *p, float f) { uint32_t u; memcpy(&u, &f, 4); wr32(p, u); }

const char *sd_reel_strerror(int c) {
    switch (c) {
    case SD_OK: return "ok";
    case SD_E_SHORT: return "truncated reel";
    case SD_E_MAGIC: return "bad magic";
    case SD_E_VERSION: return "unsupported version";
    case SD_E_OFFSET: return "section offset out of range";
    case SD_E_ORDER: return "records not sorted by time";
    case SD_E_NOMEM: return "out of memory";
    case SD_E_FIELD: return "invalid field value";
    case SD_E_SIZE: return "reel too large";
    default: return "unknown error";
    }
}

static int range_ok(size_t len, uint32_t off, size_t count, size_t elem) {
    if (count == 0) return 1;
    if (off < SD_HDR_SIZE) return 0;
    if (count > (SIZE_MAX - off) / elem) return 0;
    return (size_t)off + count * elem <= len;
}

int sd_reel_parse(const uint8_t *buf, size_t len, sd_reel *r) {
    memset(r, 0, sizeof *r);
    if (len > SD_REEL_MAX_BYTES) return SD_E_SIZE;
    if (len < SD_HDR_SIZE) return SD_E_SHORT;
    if (memcmp(buf, SD_REEL_MAGIC, 8) != 0) return SD_E_MAGIC;
    r->version = rd32(buf + 8);
    if (r->version != SD_REEL_VERSION) return SD_E_VERSION;
    r->flags = rd32(buf + 12);
    r->duration_ns = rd64(buf + 16);
    r->seed = rd64(buf + 24);
    r->n_channels = rd16(buf + 32); r->n_signals = rd16(buf + 34);
    r->n_faults = rd16(buf + 36);   r->n_props = rd16(buf + 38);
    r->n_records = rd32(buf + 40);
    uint32_t oc = rd32(buf + 44), os = rd32(buf + 48), of = rd32(buf + 52), op = rd32(buf + 56), orr = rd32(buf + 60);
    if (!range_ok(len, oc, r->n_channels, SD_CHAN_SIZE) || !range_ok(len, os, r->n_signals, SD_SIG_SIZE) ||
        !range_ok(len, of, r->n_faults, SD_FAULT_SIZE) || !range_ok(len, op, r->n_props, SD_PROP_SIZE) ||
        !range_ok(len, orr, r->n_records, SD_REC_SIZE))
        return SD_E_OFFSET;

    r->channels = calloc(r->n_channels ? r->n_channels : 1, sizeof(sd_channel));
    r->signals = calloc(r->n_signals ? r->n_signals : 1, sizeof(sd_signal));
    r->faults = calloc(r->n_faults ? r->n_faults : 1, sizeof(sd_fault));
    r->props = calloc(r->n_props ? r->n_props : 1, sizeof(sd_prop));
    if (!r->channels || !r->signals || !r->faults || !r->props) { sd_reel_free(r); return SD_E_NOMEM; }

    for (unsigned i = 0; i < r->n_channels; i++) {
        const uint8_t *p = buf + oc + i * SD_CHAN_SIZE; sd_channel *c = &r->channels[i];
        c->id = p[0]; c->kind = p[1]; c->rate_hint_hz = rd16(p + 2); memcpy(c->name, p + 4, 20);
        if (c->kind < SD_CH_CAN || c->kind > SD_CH_TRUTH) { sd_reel_free(r); return SD_E_FIELD; }
    }
    for (unsigned i = 0; i < r->n_signals; i++) {
        const uint8_t *p = buf + os + i * SD_SIG_SIZE; sd_signal *s = &r->signals[i];
        s->id = rd16(p); s->src = p[2]; s->flags = p[3]; s->can_id = rd32(p + 4);
        s->start_bit = p[8]; s->len = p[9]; s->aux = rd16(p + 10);
        s->scale = rdf64(p + 12); s->offset = rdf64(p + 20); memcpy(s->name, p + 28, 16);
        if (s->src < SD_SRC_CAN_RX || s->src > SD_SRC_TRUTH) { sd_reel_free(r); return SD_E_FIELD; }
        if ((s->src == SD_SRC_CAN_RX || s->src == SD_SRC_CAN_TX) &&
            (s->len == 0 || s->len > 64 || (unsigned)s->start_bit + s->len > 64)) { sd_reel_free(r); return SD_E_FIELD; }
        if (s->src == SD_SRC_IMU && s->aux > 5) { sd_reel_free(r); return SD_E_FIELD; }
    }
    for (unsigned i = 0; i < r->n_faults; i++) {
        const uint8_t *p = buf + of + i * SD_FAULT_SIZE; sd_fault *f = &r->faults[i];
        f->type = p[0]; f->channel = p[1]; f->can_id = rd32(p + 4); f->can_id_mask = rd32(p + 8);
        f->target = rd32(p + 12); f->start_ns = rd64(p + 16); f->end_ns = rd64(p + 24); f->p = rdf32(p + 32);
        for (int k = 0; k < 4; k++) f->params[k] = rdf32(p + 36 + 4 * k);
        if (f->type < SD_F_DROP || f->type >= SD_F__COUNT || f->end_ns < f->start_ns) { sd_reel_free(r); return SD_E_FIELD; }
    }
    for (unsigned i = 0; i < r->n_props; i++) {
        const uint8_t *p = buf + op + i * SD_PROP_SIZE; sd_prop *q = &r->props[i];
        q->type = p[0]; q->op_trig = p[1]; q->op_exp = p[2]; q->flags = p[3];
        q->sig_trig = rd16(p + 4); q->sig_exp = rd16(p + 6);
        q->val_trig = rdf64(p + 8); q->val_exp = rdf64(p + 16);
        q->within_ms = rd32(p + 24); q->gap_ms = rd32(p + 28); q->after_ms = rd32(p + 32); q->src_can_id = rd32(p + 36);
        memcpy(q->name, p + 40, 16);
        if (q->type < SD_P_RESPONSE || q->type > SD_P_NEVER) { sd_reel_free(r); return SD_E_FIELD; }
    }
    r->records_raw = buf + orr;
    uint64_t prev = 0;
    for (uint32_t i = 0; i < r->n_records; i++) {
        const uint8_t *p = r->records_raw + (size_t)i * SD_REC_SIZE;
        uint64_t t = rd64(p);
        if (t < prev) { sd_reel_free(r); return SD_E_ORDER; }
        if (p[9] > 36) { sd_reel_free(r); return SD_E_FIELD; }
        prev = t;
    }
    return SD_OK;
}

void sd_reel_free(sd_reel *r) {
    free(r->channels); free(r->signals); free(r->faults); free(r->props);
    r->channels = NULL; r->signals = NULL; r->faults = NULL; r->props = NULL;
}

void sd_reel_record(const sd_reel *r, uint32_t i, sd_record *out) {
    const uint8_t *p = r->records_raw + (size_t)i * SD_REC_SIZE;
    out->t_ns = rd64(p); out->channel = p[8]; out->len = p[9];
    memcpy(out->payload, p + 12, 36);
}

void sd_rec_get_can(const sd_record *r, uint32_t *id, uint8_t *dlc, uint8_t *flags, uint8_t data[8]) {
    *id = rd32(r->payload); *dlc = r->payload[4]; *flags = r->payload[5]; memcpy(data, r->payload + 6, 8);
}
void sd_rec_set_can(sd_record *r, uint32_t id, uint8_t dlc, uint8_t flags, const uint8_t data[8]) {
    wr32(r->payload, id); r->payload[4] = dlc; r->payload[5] = flags; memcpy(r->payload + 6, data, 8); r->len = 14;
}
void sd_rec_get_imu(const sd_record *r, float v[6], uint32_t *seq) {
    for (int k = 0; k < 6; k++) v[k] = rdf32(r->payload + 4 * k);
    *seq = rd32(r->payload + 24);
}
void sd_rec_set_imu(sd_record *r, const float v[6], uint32_t seq) {
    for (int k = 0; k < 6; k++) wrf32(r->payload + 4 * k, v[k]);
    wr32(r->payload + 24, seq); r->len = 28;
}
void sd_rec_get_truth(const sd_record *r, uint16_t *truth_id, double *value) {
    *truth_id = rd16(r->payload); *value = rdf64(r->payload + 4);
}

static uint64_t data_u64(const uint8_t d[8], int le) {
    uint64_t v = 0;
    for (int i = 0; i < 8; i++) v |= (uint64_t)d[le ? i : 7 - i] << (8 * i);
    return v;
}
static void u64_data(uint64_t v, uint8_t d[8], int le) {
    for (int i = 0; i < 8; i++) d[le ? i : 7 - i] = (uint8_t)(v >> (8 * i));
}
static unsigned sig_shift(const sd_signal *s) {
    return (s->flags & SD_SIGF_LE) ? s->start_bit : (unsigned)(64 - s->start_bit - s->len);
}
static uint64_t sig_mask(const sd_signal *s) { return s->len >= 64 ? ~0ull : ((1ull << s->len) - 1); }

double sd_sig_decode(const sd_signal *s, const uint8_t data[8]) {
    int le = (s->flags & SD_SIGF_LE) != 0;
    uint64_t raw = (data_u64(data, le) >> sig_shift(s)) & sig_mask(s);
    double v;
    if ((s->flags & SD_SIGF_SIGNED) && s->len < 64 && (raw >> (s->len - 1)) & 1)
        v = (double)(int64_t)(raw | ~sig_mask(s));
    else if (s->flags & SD_SIGF_SIGNED)
        v = (double)(int64_t)raw;
    else
        v = (double)raw;
    return v * s->scale + s->offset;
}

void sd_sig_encode(const sd_signal *s, uint8_t data[8], double value) {
    int le = (s->flags & SD_SIGF_LE) != 0;
    double rawf = (s->scale != 0.0) ? (value - s->offset) / s->scale : 0.0;
    double lo, hi;
    if (s->flags & SD_SIGF_SIGNED) { lo = -ldexp(1.0, s->len - 1); hi = ldexp(1.0, s->len - 1) - 1; }
    else { lo = 0; hi = ldexp(1.0, s->len) - 1; }
    if (rawf != rawf) rawf = 0; /* NaN */
    rawf = floor(rawf + 0.5);
    if (rawf < lo) rawf = lo;
    if (rawf > hi) rawf = hi;
    uint64_t raw = (uint64_t)(int64_t)rawf & sig_mask(s);
    uint64_t word = data_u64(data, le);
    unsigned sh = sig_shift(s);
    word = (word & ~(sig_mask(s) << sh)) | (raw << sh);
    u64_data(word, data, le);
}
