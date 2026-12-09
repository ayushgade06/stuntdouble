/* JSON-lines event formatting shared by sdd (QNX) and the host simulator — one wire format (docs/PROTOCOL.md).
 * SPDX-License-Identifier: Apache-2.0 */
#ifndef SD_EVENTS_H
#define SD_EVENTS_H
#include <stddef.h>
#include <stdint.h>
#include "props.h"
#include "stats.h"

typedef struct { char *s; size_t n, cap; int oom; } sd_sb;

void sd_sb_init(sd_sb *b);
void sd_sb_free(sd_sb *b);
void sd_sb_puts(sd_sb *b, const char *s);
void sd_sb_printf(sd_sb *b, const char *fmt, ...);
void sd_sb_json_str(sd_sb *b, const char *s, size_t maxlen); /* quoted + escaped */
void sd_sb_num(sd_sb *b, double v);                          /* null for NaN/inf */

/* Each appends exactly one line terminated by '\n'. */
void sd_ev_armed(sd_sb *b, uint64_t t0_ns, const char *timebase);
void sd_ev_stunt(sd_sb *b, unsigned idx, int on, double t_ms);
void sd_ev_sig(sd_sb *b, double t_ms, const sd_reel *r, const sd_oracle *o);
void sd_ev_tx(sd_sb *b, double t_ms, uint32_t id, uint8_t dlc, const uint8_t *data);
void sd_ev_violation(sd_sb *b, const sd_reel *r, unsigned prop, double t_ms, double latency_ms);

typedef struct {
    const char *verdict;      /* pass|fail|crash|invalid */
    const char *sut_exit;     /* terminated|exited:N|signal:NAME|none */
    const char *stream_sha256;
    const char *timebase;     /* "monotonic" on QNX, "virtual" in the simulator */
    sd_stats   *lateness;     /* NULL -> lateness_us:null */
    uint64_t dropped_sig_events, rx_overrun, records_released, records_dropped, records_injected;
} sd_done_info;
void sd_ev_done(sd_sb *b, const sd_reel *r, const sd_oracle *o, const sd_done_info *d);

/* Overall verdict from oracle results */
const char *sd_verdict_from_oracle(const sd_reel *r, const sd_oracle *o);
#endif
