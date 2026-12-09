/* End-to-end virtual-time take with the real aebd logic: the planted stale-radar bug is caught by the oracle,
 * the fixed variant passes, and the delivered stream hash is deterministic. SPDX-License-Identifier: Apache-2.0 */
#include "tb.h"
#include "../common/sim.h"

#define MS 1000000ull

static tb_reel scene(int with_stuck) {
    tb_reel b; memset(&b, 0, sizeof b);
    b.duration_ns = 3000 * MS; b.seed = 1;
    b.ch[b.nch++] = (sd_channel){ 1, SD_CH_CAN, 150, "can0" };
    b.ch[b.nch++] = (sd_channel){ 3, SD_CH_TRUTH, 100, "truth" };
    b.sig[b.nsig++] = (sd_signal){ 0, SD_SRC_TRUTH, 0, 0, 0, 0, 2, 1.0, 0, "true_ttc" };
    b.sig[b.nsig++] = (sd_signal){ 1, SD_SRC_CAN_TX, SD_SIGF_LE, 0x220, 0, 8, 0, 0.004, 0, "brake" };
    b.sig[b.nsig++] = (sd_signal){ 2, SD_SRC_CAN_RX, SD_SIGF_LE, 0x120, 0, 16, 0, 0.01, 0, "radar_distance" };
    sd_prop p; memset(&p, 0, sizeof p);
    p.type = SD_P_RESPONSE; p.sig_trig = 0; p.op_trig = SD_OP_LT; p.val_trig = 2.0;
    p.sig_exp = 1; p.op_exp = SD_OP_GE; p.val_exp = 0.4; p.within_ms = 150; strcpy(p.name, "R1_brake_response");
    b.p[b.np++] = p;
    sd_prop g; memset(&g, 0, sizeof g);
    g.type = SD_P_MAX_GAP; g.src_can_id = 0x220; g.gap_ms = 100; g.after_ms = 500; strcpy(g.name, "R3_heartbeat");
    b.p[b.np++] = g;
    uint8_t cnt = 0;
    for (uint64_t t = 0; t < 3000; t += 10) {
        double d = 30.0 - 10.0 * t / 1000.0; if (d < 0) d = 0;
        if (t % 20 == 0) {
            uint16_t cm = (uint16_t)(d * 100); int16_t rel = -1000;
            uint8_t x[8] = { (uint8_t)cm, (uint8_t)(cm >> 8), (uint8_t)rel, (uint8_t)((uint16_t)rel >> 8), cnt++, 0, 0, 0 };
            tb_can(&b, t * MS, 1, 0x120, x);
        }
        uint16_t sp = 8000; uint8_t w[8] = { (uint8_t)sp, (uint8_t)(sp >> 8) };
        tb_can(&b, t * MS + 1, 1, 0x130, w);
        tb_truth(&b, t * MS + 2, 3, 2, d / 10.0);
    }
    if (with_stuck) {
        sd_fault f; memset(&f, 0, sizeof f);
        f.type = SD_F_STUCK; f.channel = 1; f.can_id = 0x120; f.can_id_mask = 0x7FF; f.start_ns = 800 * MS; f.end_ns = 1500 * MS;
        b.f[b.nf++] = f;
    }
    return b;
}

static char *take(tb_reel *b, const char *sut, uint64_t seed) {
    size_t len; uint8_t *buf = tb_build(b, &len); int err;
    char *out = sd_sim_run(buf, len, seed, sut, 50, 500, &err);
    free(buf); CHECK(out != NULL && err == 0);
    return out;
}
static const char *done_line(const char *s) { const char *d = strstr(s, "{\"ev\":\"done\""); return d ? d : ""; }
static void sha(const char *s, char out[65]) { const char *p = strstr(s, "\"stream_sha256\":\""); memset(out, 0, 65); if (p) memcpy(out, p + 17, 64); }

int main(void) {
    tb_reel b0 = scene(0), b1 = scene(1);
    char *a = take(&b0, "aebd-bug", 1), *bb = take(&b0, "aebd", 1);
    CHECK(strstr(done_line(a), "\"verdict\":\"pass\"") != NULL);   /* the bug is latent */
    CHECK(strstr(done_line(bb), "\"verdict\":\"pass\"") != NULL);
    char *c = take(&b1, "aebd-bug", 1), *d = take(&b1, "aebd", 1);
    CHECK(strstr(done_line(c), "\"verdict\":\"fail\"") != NULL);   /* stuck radar breaks the buggy build */
    CHECK(strstr(c, "{\"ev\":\"violation\",\"idx\":0") != NULL);
    CHECK(strstr(c, "\"ev\":\"stunt\",\"idx\":0,\"state\":\"on\",\"t_ms\":800") != NULL);
    CHECK(strstr(done_line(d), "\"verdict\":\"pass\"") != NULL);   /* the fix holds */
    char *e = take(&b1, "aebd-bug", 1);
    char h1[65], h2[65], h3[65]; sha(c, h1); sha(e, h2); sha(a, h3);
    CHECK(strlen(h1) == 64 && strcmp(h1, h2) == 0 && strcmp(h1, h3) != 0);
    int err; uint8_t junk[10] = {0};
    CHECK(sd_sim_run(junk, 10, 1, "aebd", 50, 0, &err) == NULL && err == SD_E_SHORT);
    size_t l; uint8_t *buf = tb_build(&b0, &l);
    CHECK(sd_sim_run(buf, l, 1, "rm -rf", 50, 0, &err) == NULL && err == -100);
    free(buf);
    if (getenv("SD_PRINT")) printf("%s", done_line(c));
    sd_free(a); sd_free(bb); sd_free(c); sd_free(d); sd_free(e); free(b0.rec); free(b1.rec);
    TB_DONE();
}
