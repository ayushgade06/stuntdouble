/* Oracle property semantics, edge cases and margin math. SPDX-License-Identifier: Apache-2.0 */
#include "tb.h"
#include "../common/props.h"

#define MS 1000000ull
static int nviol; static double viol_ms[16];
static void cb(void *c, unsigned p, uint64_t t, double lat) { (void)c; (void)p; (void)lat; if (nviol < 16) viol_ms[nviol] = t / 1e6; nviol++; }

/* signals: 0 = true_ttc (truth id 2), 1 = brake (TX 0x220, 8 bit, 0.004), 2 = speed (truth id 3) */
static tb_reel base(void) {
    tb_reel b; memset(&b, 0, sizeof b);
    b.duration_ns = 1000 * MS;
    b.ch[b.nch++] = (sd_channel){ 1, SD_CH_CAN, 50, "can0" };
    b.ch[b.nch++] = (sd_channel){ 3, SD_CH_TRUTH, 100, "truth" };
    b.sig[b.nsig++] = (sd_signal){ 0, SD_SRC_TRUTH, 0, 0, 0, 0, 2, 1.0, 0, "true_ttc" };
    b.sig[b.nsig++] = (sd_signal){ 1, SD_SRC_CAN_TX, SD_SIGF_LE, 0x220, 0, 8, 0, 0.004, 0, "brake" };
    b.sig[b.nsig++] = (sd_signal){ 2, SD_SRC_TRUTH, 0, 0, 0, 0, 3, 1.0, 0, "speed" };
    return b;
}
static sd_prop response(void) {
    sd_prop p; memset(&p, 0, sizeof p);
    p.type = SD_P_RESPONSE; p.sig_trig = 0; p.op_trig = SD_OP_LT; p.val_trig = 2.0;
    p.sig_exp = 1; p.op_exp = SD_OP_GE; p.val_exp = 0.4; p.within_ms = 150; strcpy(p.name, "R1");
    return p;
}
static sd_oracle *mk(tb_reel *b, sd_reel *r, uint8_t **buf) {
    size_t len; *buf = tb_build(b, &len); nviol = 0;
    if (sd_reel_parse(*buf, len, r) != SD_OK) return NULL;
    return sd_oracle_new(r, cb, NULL);
}
static void brake(sd_oracle *o, uint64_t t, double v) { uint8_t d[8] = { (uint8_t)(v * 250 + 0.5) }; sd_oracle_tx(o, t, 0x220, d); }

int main(void) {
    sd_reel r; uint8_t *buf; sd_oracle *o; const sd_prop_result *res;

    { /* satisfied: trigger at 100, brake at 150 -> latency 50, margin 100 */
        tb_reel b = base(); b.p[b.np++] = response(); o = mk(&b, &r, &buf);
        sd_oracle_truth(o, 50 * MS, 2, 3.0); brake(o, 60 * MS, 0);
        sd_oracle_truth(o, 100 * MS, 2, 1.9); brake(o, 150 * MS, 0.4);
        sd_oracle_finish(o, 1000 * MS); res = sd_oracle_result(o, 0);
        CHECK(!res->failed && !res->vacuous && res->triggers == 1);
        CHECK_NEAR(res->latency_ms, 50, 1e-9); CHECK_NEAR(res->margin, 100, 1e-9); CHECK(nviol == 0);
        sd_oracle_free(o); sd_reel_free(&r); free(buf); free(b.rec);
    }
    { /* late: violation at the deadline (250), latency measured afterwards (300), margin -150 */
        tb_reel b = base(); b.p[b.np++] = response(); o = mk(&b, &r, &buf);
        sd_oracle_truth(o, 100 * MS, 2, 1.9); sd_oracle_tick(o, 260 * MS);
        CHECK(nviol == 1); CHECK_NEAR(viol_ms[0], 250, 1e-9);
        brake(o, 400 * MS, 0.5); sd_oracle_finish(o, 1000 * MS); res = sd_oracle_result(o, 0);
        CHECK(res->failed && res->violations == 1);
        CHECK_NEAR(res->first_violation_ms, 250, 1e-9); CHECK_NEAR(res->latency_ms, 300, 1e-9); CHECK_NEAR(res->margin, -150, 1e-9);
        sd_oracle_free(o); sd_reel_free(&r); free(buf); free(b.rec);
    }
    { /* never satisfied: latency null, margin capped by take end (150 - 900) */
        tb_reel b = base(); b.p[b.np++] = response(); o = mk(&b, &r, &buf);
        sd_oracle_truth(o, 100 * MS, 2, 1.9); sd_oracle_finish(o, 1000 * MS); res = sd_oracle_result(o, 0);
        CHECK(res->failed && res->latency_ms < 0); CHECK_NEAR(res->margin, -750, 1e-9);
        sd_oracle_free(o); sd_reel_free(&r); free(buf); free(b.rec);
    }
    { /* vacuous pass */
        tb_reel b = base(); b.p[b.np++] = response(); o = mk(&b, &r, &buf);
        sd_oracle_truth(o, 100 * MS, 2, 5.0); sd_oracle_finish(o, 1000 * MS); res = sd_oracle_result(o, 0);
        CHECK(!res->failed && res->vacuous && res->triggers == 0);
        sd_oracle_free(o); sd_reel_free(&r); free(buf); free(b.rec);
    }
    { /* simultaneous: expect already true when trigger fires -> latency 0; re-arm after the trigger falls */
        tb_reel b = base(); b.p[b.np++] = response(); o = mk(&b, &r, &buf);
        brake(o, 90 * MS, 1.0); sd_oracle_truth(o, 100 * MS, 2, 1.5);
        sd_oracle_truth(o, 200 * MS, 2, 3.0); brake(o, 210 * MS, 0.0); sd_oracle_truth(o, 300 * MS, 2, 1.0);
        brake(o, 330 * MS, 1.0);
        sd_oracle_finish(o, 1000 * MS); res = sd_oracle_result(o, 0);
        CHECK(!res->failed && res->triggers == 2); CHECK_NEAR(res->margin, 120, 1e-9); CHECK_NEAR(res->latency_ms, 30, 1e-9);
        sd_oracle_free(o); sd_reel_free(&r); free(buf); free(b.rec);
    }
    { /* MAX_GAP on TX id after 100 ms: 20 ms heartbeat, then a 200 ms hole */
        tb_reel b = base(); sd_prop p; memset(&p, 0, sizeof p);
        p.type = SD_P_MAX_GAP; p.src_can_id = 0x220; p.gap_ms = 100; p.after_ms = 100; strcpy(p.name, "R3");
        b.p[b.np++] = p; o = mk(&b, &r, &buf);
        for (uint64_t t = 20; t <= 400; t += 20) brake(o, t * MS, 0);
        for (uint64_t t = 600; t <= 1000; t += 20) { sd_oracle_tick(o, t * MS); brake(o, t * MS, 0); }
        sd_oracle_finish(o, 1000 * MS); res = sd_oracle_result(o, 0);
        CHECK(res->failed && nviol == 1); CHECK_NEAR(res->first_violation_ms, 500, 1e-9); CHECK_NEAR(res->margin, -100, 1e-9);
        sd_oracle_free(o); sd_reel_free(&r); free(buf); free(b.rec);
    }
    { /* MAX_GAP trailing silence is a violation too */
        tb_reel b = base(); sd_prop p; memset(&p, 0, sizeof p);
        p.type = SD_P_MAX_GAP; p.src_can_id = 0x220; p.gap_ms = 100; p.after_ms = 0; strcpy(p.name, "R3");
        b.p[b.np++] = p; o = mk(&b, &r, &buf);
        brake(o, 10 * MS, 0); sd_oracle_finish(o, 500 * MS); res = sd_oracle_result(o, 0);
        CHECK(res->failed); CHECK_NEAR(res->first_violation_ms, 110, 1e-9);
        sd_oracle_free(o); sd_reel_free(&r); free(buf); free(b.rec);
    }
    { /* BOUND [0,1] on brake; NEVER speed > 30 */
        tb_reel b = base(); sd_prop p; memset(&p, 0, sizeof p);
        p.type = SD_P_BOUND; p.sig_trig = 1; p.val_trig = 0.0; p.val_exp = 0.9; strcpy(p.name, "R4"); b.p[b.np++] = p;
        sd_prop n; memset(&n, 0, sizeof n);
        n.type = SD_P_NEVER; n.sig_trig = 2; n.op_trig = SD_OP_GT; n.val_trig = 30; strcpy(n.name, "N1"); b.p[b.np++] = n;
        o = mk(&b, &r, &buf);
        brake(o, 10 * MS, 0.2); brake(o, 20 * MS, 1.0); brake(o, 30 * MS, 1.0); brake(o, 40 * MS, 0.0);
        sd_oracle_truth(o, 10 * MS, 3, 25); sd_oracle_truth(o, 20 * MS, 3, 29);
        sd_oracle_finish(o, 100 * MS);
        res = sd_oracle_result(o, 0); CHECK(res->failed && res->violations == 1); CHECK_NEAR(res->first_violation_ms, 20, 1e-9); CHECK_NEAR(res->margin, -0.1, 1e-9);
        res = sd_oracle_result(o, 1); CHECK(!res->failed); CHECK_NEAR(res->margin, 1, 1e-9);
        sd_oracle_free(o); sd_reel_free(&r); free(buf); free(b.rec);
    }
    TB_DONE();
}
