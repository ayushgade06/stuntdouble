/* Purpose-built parser for the few bridge request shapes (docs/PROTOCOL.md). Portable C11, unit-tested on
 * the host (tests/test_json.c). It accepts any valid JSON object, keeps the fields below, ignores the rest.
 * Event output does NOT live here: it uses common/events.c so sdd and the simulator share one wire format.
 * SPDX-License-Identifier: Apache-2.0 */
#ifndef SD_JSON_H
#define SD_JSON_H
#include <stddef.h>
#include <stdint.h>

#define SD_J_MAXARGS 16

typedef struct {
    char op[16], token[128], client[64], sha256[65], take_id[64];
    int has_size;  uint64_t size;
    int has_seed;  uint64_t seed;
    int has_sut;   char sut_path[256];
    int sut_nargs; char sut_args[SD_J_MAXARGS][128];
    int has_prio;  int sut_prio;
    int has_rate;  unsigned signal_rate_hz;
    int has_tail;  unsigned tail_ms;
    int has_lead;  unsigned lead_in_ms;
} sd_jreq;

enum { SD_J_OK = 0, SD_J_SYNTAX = -1, SD_J_TYPE = -2, SD_J_LONG = -3 };

/* Parse one request line (no trailing newline needed). Returns SD_J_*. */
int sd_json_parse_req(const char *s, size_t len, sd_jreq *out);

#endif
