/* Exact expected outputs for each stunt type on synthetic input. SPDX-License-Identifier: Apache-2.0 */
#include "tb.h"
#include "../common/faults.h"

#define MS 1000000ull

/* 10 CAN frames on 0x120 every 10 ms (data[0]=i, data[1..2]=distance cm = 1000+i), plus 10 IMU samples */
static tb_reel base(void) {
    tb_reel b; memset(&b, 0, sizeof b);
    b.duration_ns = 100 * MS;
    b.ch[b.nch++] = (sd_channel){ 1, SD_CH_CAN, 100, "can0" };
    b.ch[b.nch++] = (sd_channel){ 2, SD_CH_IMU, 100, "imu0" };
    b.sig[b.nsig++] = (sd_signal){ 0, SD_SRC_CAN_RX, SD_SIGF_LE, 0x120, 8, 16, 0, 0.01, 0, "dist" };
    for (int i = 0; i < 10; i++) {
        uint8_t d[8] = { (uint8_t)i, (uint8_t)((1000 + i) & 0xFF), (uint8_t)((1000 + i) >> 8), 0, 0, 0, 0, 0 };
        tb_can(&b, i * 10 * MS, 1, 0x120, d);
        float v[6] = { (float)i, 0, 9.81f, 0, 0, 0 };
        tb_imu(&b, i * 10 * MS + 5 * MS, 2, v, (uint32_t)i);
    }
    return b;
}
static sd_fault fault(int type, int ch, uint64_t s_ms, uint64_t e_ms) {
    sd_fault f; memset(&f, 0, sizeof f);
    f.type = (uint8_t)type; f.channel = (uint8_t)ch; f.start_ns = s_ms * MS; f.end_ns = e_ms * MS;
    if (ch == 1) { f.can_id = 0x120; f.can_id_mask = 0x7FF; }
    return f;
}

typedef struct { sd_record r[64]; uint64_t rel[64]; int n; } outv;

static void run(tb_reel *b, uint64_t seed, outv *o) {
    size_t len; uint8_t *buf = tb_build(b, &len); sd_reel r;
    if (sd_reel_parse(buf, len, &r) != SD_OK) { CHECK(0); free(buf); return; }
    sd_fe *fe = sd_fe_new(&r, seed); o->n = 0;
    for (uint32_t i = 0; i < r.n_records; i++) {
        sd_record rec; sd_reel_record(&r, i, &rec);
        sd_fe_push(fe, &rec);
        while (o->n < 64 && sd_fe_pop(fe, rec.t_ns, &o->r[o->n], &o->rel[o->n])) o->n++;
    }
    while (o->n < 64 && sd_fe_pop(fe, UINT64_MAX - 1, &o->r[o->n], &o->rel[o->n])) o->n++;
    sd_fe_free(fe); sd_reel_free(&r); free(buf);
}
static int can_i(const sd_record *r) { return r->len == 14 ? r->payload[6] : -1; }
static int ncan(const outv *o) { int n = 0; for (int i = 0; i < o->n; i++) n += o->r[i].len == 14; return n; }

int main(void) {
    outv o, o2;
    { tb_reel b = base(); run(&b, 1, &o); CHECK(o.n == 20); free(b.rec); }

    { /* DROP p=1 over [20,50) ms drops CAN frames 2,3,4 only */
        tb_reel b = base(); b.f[b.nf++] = fault(SD_F_DROP, 1, 20, 50); run(&b, 1, &o);
        CHECK(ncan(&o) == 7);
        int seen[10] = {0}; for (int i = 0; i < o.n; i++) if (can_i(&o.r[i]) >= 0) seen[can_i(&o.r[i])] = 1;
        CHECK(!seen[2] && !seen[3] && !seen[4] && seen[1] && seen[5]); free(b.rec);
    }
    { /* STUCK over [30,60): frames 3,4,5 carry frame 2's payload */
        tb_reel b = base(); b.f[b.nf++] = fault(SD_F_STUCK, 1, 30, 60); run(&b, 1, &o);
        int vals[10], k = 0; for (int i = 0; i < o.n; i++) if (o.r[i].len == 14) vals[k++] = can_i(&o.r[i]);
        CHECK(k == 10 && vals[2] == 2 && vals[3] == 2 && vals[4] == 2 && vals[5] == 2 && vals[6] == 6); free(b.rec);
    }
    { /* BIAS on CAN signal: +5 m to distance in window, exact re-encode */
        tb_reel b = base(); sd_fault f = fault(SD_F_BIAS, 1, 0, 30); f.target = 0; f.params[0] = 5.0f; b.f[b.nf++] = f; run(&b, 1, &o);
        int k = 0;
        for (int i = 0; i < o.n; i++) if (o.r[i].len == 14) {
            uint16_t dcm = (uint16_t)(o.r[i].payload[7] | o.r[i].payload[8] << 8);
            CHECK(dcm == (uint16_t)(1000 + k + (k < 3 ? 500 : 0))); k++;
        }
        free(b.rec);
    }
    { /* BIAS + drift on IMU axis 0 (mask 1) */
        tb_reel b = base(); sd_fault f = fault(SD_F_BIAS, 2, 0, 100); f.target = 1; f.params[0] = 1.0f; f.params[1] = 10.0f; b.f[b.nf++] = f; run(&b, 1, &o);
        for (int i = 0; i < o.n; i++) if (o.r[i].len == 28) {
            float v[6]; uint32_t seq; sd_rec_get_imu(&o.r[i], v, &seq);
            double expect = seq + 1.0 + 10.0 * (seq * 10 + 5) / 1000.0;
            CHECK_NEAR(v[0], expect, 1e-4); CHECK_NEAR(v[2], 9.81, 1e-5);
        }
        free(b.rec);
    }
    { /* DELAY 25 ms on CAN in [0,30): release shifted exactly, order by release time */
        tb_reel b = base(); sd_fault f = fault(SD_F_DELAY, 1, 0, 30); f.params[0] = 25.0f; b.f[b.nf++] = f; run(&b, 1, &o);
        for (int i = 0; i < o.n; i++) if (can_i(&o.r[i]) >= 0 && can_i(&o.r[i]) < 3) CHECK(o.rel[i] == (uint64_t)can_i(&o.r[i]) * 10 * MS + 25 * MS);
        for (int i = 1; i < o.n; i++) CHECK(o.rel[i] >= o.rel[i - 1]);
        free(b.rec);
    }
    { /* BITFLIP k=1: exactly one bit differs per in-window frame; deterministic per seed */
        tb_reel b = base(); sd_fault f = fault(SD_F_BITFLIP, 1, 0, 100); f.params[0] = 1; b.f[b.nf++] = f;
        run(&b, 7, &o); run(&b, 7, &o2);
        int k = 0;
        for (int i = 0; i < o.n; i++) if (o.r[i].len == 14) {
            uint8_t orig[8] = { (uint8_t)k, (uint8_t)((1000 + k) & 0xFF), (uint8_t)((1000 + k) >> 8), 0, 0, 0, 0, 0 };
            int bits = 0; for (int j = 0; j < 8; j++) bits += __builtin_popcount(orig[j] ^ o.r[i].payload[6 + j]);
            CHECK(bits == 1); k++;
        }
        CHECK(o.n == o2.n && memcmp(o.r, o2.r, sizeof(sd_record) * o.n) == 0);
        free(b.rec);
    }
    { /* NOISE: deterministic per seed, different across seeds, only inside window */
        tb_reel b = base(); sd_fault f = fault(SD_F_NOISE, 2, 50, 100); f.target = 1; f.params[0] = 0.5f; b.f[b.nf++] = f;
        run(&b, 3, &o); run(&b, 3, &o2);
        CHECK(memcmp(o.r, o2.r, sizeof(sd_record) * o.n) == 0);
        run(&b, 4, &o2);
        int diff = 0;
        for (int i = 0; i < o.n; i++) if (o.r[i].len == 28) {
            float v[6]; uint32_t seq; sd_rec_get_imu(&o.r[i], v, &seq);
            if (seq < 5) CHECK(v[0] == (float)seq); else diff += v[0] != (float)seq;
        }
        CHECK(diff == 5);
        CHECK(memcmp(o.r, o2.r, sizeof(sd_record) * o.n) != 0);
        free(b.rec);
    }
    { /* FLOOD 1 kHz over [10,20) ms on id 0x7FF, pattern 0xAA: exactly 10 frames */
        tb_reel b = base(); sd_fault f = fault(SD_F_FLOOD, 1, 10, 20); f.can_id = 0x7FF; f.params[0] = 1000; f.params[1] = 0xAA; b.f[b.nf++] = f; run(&b, 1, &o);
        int fl = 0; for (int i = 0; i < o.n; i++) if (o.r[i].len == 14 && o.r[i].payload[0] == 0xFF && o.r[i].payload[1] == 0x07) { fl++; CHECK(o.r[i].payload[6] == 0xAA); }
        CHECK(fl == 10 && o.n == 30); free(b.rec);
    }
    { /* SKEW IMU sensor timestamps by +3 ms */
        tb_reel b = base(); sd_fault f = fault(SD_F_SKEW, 2, 0, 100); f.params[0] = 3e6f; b.f[b.nf++] = f; run(&b, 1, &o);
        for (int i = 0; i < o.n; i++) if (o.r[i].len == 28) { float v[6]; uint32_t seq; sd_rec_get_imu(&o.r[i], v, &seq); CHECK(o.r[i].t_ns == seq * 10 * MS + 8 * MS); }
        free(b.rec);
    }
    { /* composition: DROP p=0.5 then DELAY — deterministic per seed */
        tb_reel b = base(); sd_fault f = fault(SD_F_DROP, 1, 0, 100); f.p = 0.5f; b.f[b.nf++] = f;
        sd_fault g = fault(SD_F_DELAY, 1, 0, 100); g.params[0] = 5; g.params[1] = 5; b.f[b.nf++] = g;
        run(&b, 99, &o); run(&b, 99, &o2);
        CHECK(o.n == o2.n && memcmp(o.rel, o2.rel, sizeof(uint64_t) * o.n) == 0);
        CHECK(ncan(&o) > 0 && ncan(&o) < 10);
        free(b.rec);
    }
    TB_DONE();
}
