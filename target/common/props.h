/* On-target oracle: checks requirement properties over decoded signals, including hidden truth signals.
 * The SUT sees the stunt; the oracle sees reality. AI never decides verdicts — this code does.
 * SPDX-License-Identifier: Apache-2.0 */
#ifndef SD_PROPS_H
#define SD_PROPS_H
#include "reel.h"

typedef struct {
    int      failed;              /* 0 pass, 1 fail */
    int      vacuous;             /* RESPONSE trigger never fired */
    double   first_violation_ms;  /* <0 if none */
    double   margin;              /* worst margin: ms for RESPONSE/MAX_GAP, signal units for BOUND/NEVER */
    double   latency_ms;          /* RESPONSE: worst measured latency, <0 if never satisfied / none */
    uint32_t triggers, violations;
} sd_prop_result;

typedef void (*sd_violation_cb)(void *ctx, unsigned prop_idx, uint64_t t_ns, double latency_ms);

typedef struct sd_oracle sd_oracle;

sd_oracle *sd_oracle_new(const sd_reel *r, sd_violation_cb cb, void *ctx);
void       sd_oracle_free(sd_oracle *o);
void       sd_oracle_rx(sd_oracle *o, uint64_t t_ns, const sd_record *delivered); /* CAN RX or IMU seen by the SUT */
void       sd_oracle_tx(sd_oracle *o, uint64_t t_ns, uint32_t can_id, const uint8_t data[8]);
void       sd_oracle_truth(sd_oracle *o, uint64_t t_ns, uint16_t truth_id, double value);
void       sd_oracle_tick(sd_oracle *o, uint64_t t_ns);
void       sd_oracle_finish(sd_oracle *o, uint64_t t_ns);
uint64_t   sd_oracle_next_deadline(const sd_oracle *o); /* UINT64_MAX if none */
int        sd_oracle_value(const sd_oracle *o, unsigned sig_idx, double *v); /* 1 if valid */
const sd_prop_result *sd_oracle_result(const sd_oracle *o, unsigned prop_idx);
int        sd_cmp(int op, double a, double b);

#endif
