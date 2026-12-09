/* SPDX-License-Identifier: Apache-2.0 */
#include "tb.h"

static tb_reel sample(void) {
    tb_reel b; memset(&b, 0, sizeof b);
    b.duration_ns = 1000000000ull; b.seed = 42;
    b.ch[b.nch++] = (sd_channel){ 1, SD_CH_CAN, 100, "can0" };
    b.ch[b.nch++] = (sd_channel){ 2, SD_CH_IMU, 200, "imu0" };
    b.sig[b.nsig++] = (sd_signal){ 0, SD_SRC_CAN_RX, SD_SIGF_LE, 0x120, 0, 16, 0, 0.01, 0, "radar_distance" };
    uint8_t d[8] = { 0x10, 0x27, 0, 0, 0, 0, 0, 0 };
    float v[6] = { 1, 2, 3, 4, 5, 6 };
    tb_can(&b, 1000, 1, 0x120, d); tb_imu(&b, 2000, 2, v, 7); tb_can(&b, 3000, 1, 0x130, d);
    return b;
}

int main(int argc, char **argv) {
    tb_reel b = sample(); size_t len; uint8_t *buf = tb_build(&b, &len);
    sd_reel r;
    CHECK(sd_reel_parse(buf, len, &r) == SD_OK);
    CHECK(r.n_records == 3 && r.n_channels == 2 && r.n_signals == 1 && r.seed == 42);
    sd_record rec; sd_reel_record(&r, 1, &rec);
    float v[6]; uint32_t seq; sd_rec_get_imu(&rec, v, &seq);
    CHECK(rec.t_ns == 2000 && v[5] == 6.0f && seq == 7);
    sd_reel_record(&r, 0, &rec);
    uint32_t id; uint8_t dlc, fl, d[8]; sd_rec_get_can(&rec, &id, &dlc, &fl, d);
    CHECK(id == 0x120 && dlc == 8);
    CHECK_NEAR(sd_sig_decode(&r.signals[0], d), 100.0, 1e-9);
    sd_reel_free(&r);

    /* negative tests */
    uint8_t *m = malloc(len);
    memcpy(m, buf, len); m[0] = 'X'; CHECK(sd_reel_parse(m, len, &r) == SD_E_MAGIC);
    CHECK(sd_reel_parse(buf, 40, &r) == SD_E_SHORT);
    CHECK(sd_reel_parse(buf, len - 10, &r) == SD_E_OFFSET);                     /* truncated records */
    memcpy(m, buf, len); m[8] = 2; CHECK(sd_reel_parse(m, len, &r) == SD_E_VERSION);
    memcpy(m, buf, len); w32(m + 44, 0xFFFFFF00u); CHECK(sd_reel_parse(m, len, &r) == SD_E_OFFSET);
    memcpy(m, buf, len); w32(m + 60, 10); CHECK(sd_reel_parse(m, len, &r) == SD_E_OFFSET); /* records overlap header */
    { tb_reel u = sample(); u.rec[2].t_ns = 500; size_t l2; uint8_t *x = tb_build(&u, &l2);
      CHECK(sd_reel_parse(x, l2, &r) == SD_E_ORDER); free(x); }
    { tb_reel u = sample(); u.sig[0].len = 60; u.sig[0].start_bit = 10; size_t l2; uint8_t *x = tb_build(&u, &l2);
      CHECK(sd_reel_parse(x, l2, &r) == SD_E_FIELD); free(x); }
    { tb_reel u = sample(); u.f[u.nf++] = (sd_fault){ .type = 99, .channel = 1 }; size_t l2; uint8_t *x = tb_build(&u, &l2);
      CHECK(sd_reel_parse(x, l2, &r) == SD_E_FIELD); free(x); }

    /* signal codec: signed, saturating, big-endian */
    sd_signal s = { 1, SD_SRC_CAN_RX, SD_SIGF_LE | SD_SIGF_SIGNED, 0x120, 16, 16, 0, 0.01, 0, "rel" };
    uint8_t z[8] = {0};
    sd_sig_encode(&s, z, -12.34); CHECK_NEAR(sd_sig_decode(&s, z), -12.34, 1e-9);
    sd_sig_encode(&s, z, 1e9);    CHECK_NEAR(sd_sig_decode(&s, z), 327.67, 1e-9);
    CHECK(z[0] == 0 && z[1] == 0);                                              /* neighbours untouched */
    sd_signal be = { 2, SD_SRC_CAN_RX, 0, 0x1, 0, 12, 0, 1.0, 0, "be" };
    uint8_t y[8] = {0}; sd_sig_encode(&be, y, 0xABC); CHECK(y[0] == 0xAB && y[1] == 0xC0);
    CHECK_NEAR(sd_sig_decode(&be, y), 0xABC, 1e-9);

    /* golden reel produced by the Python encoder (host/tests regenerate it) */
    if (argc > 1) {
        FILE *f = fopen(argv[1], "rb");
        CHECK(f != NULL);
        if (f) {
            static uint8_t g[1 << 20]; size_t gl = fread(g, 1, sizeof g, f); fclose(f);
            CHECK(sd_reel_parse(g, gl, &r) == SD_OK);
            printf("golden: %u channels %u signals %u faults %u props %u records\n", r.n_channels, r.n_signals, r.n_faults, r.n_props, r.n_records);
            sd_reel_free(&r);
        }
    }
    free(m); free(buf); free(b.rec);
    TB_DONE();
}
