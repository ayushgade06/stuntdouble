/* Host simulator: runs one take in VIRTUAL time with the same fault engine and oracle that sdd runs on QNX.
 * It exists so the toolchain can be demonstrated and unit-tested without a QNX target. It does not
 * measure real-time behaviour and must always be labelled "simulated" (timebase "virtual").
 * SPDX-License-Identifier: Apache-2.0 */
#ifndef SD_SIM_H
#define SD_SIM_H
#include <stdint.h>
#include <stddef.h>
#include "reel.h"
#include "sha256.h"

/* A SUT's control logic, compiled from the same source as its QNX binary (e.g. examples/aebd/aebd_logic.c). */
typedef struct sd_sut_vt {
    const char *name;
    void    *(*create)(int variant);
    void     (*destroy)(void *self);
    void     (*on_can)(void *self, uint64_t now_ns, const sd_can_frame *f);
    void     (*on_imu)(void *self, uint64_t now_ns, const sd_imu_sample *s);
    uint64_t (*next_timer_ns)(void *self);                                  /* absolute, UINT64_MAX if none */
    int      (*on_timer)(void *self, uint64_t now_ns, sd_can_frame *out, int max_out); /* returns #TX frames */
} sd_sut_vt;

/* Stream hash over what the SUT actually receives (release offset, channel, len, payload). */
static inline void sd_stream_hash_add(sd_sha256 *h, uint64_t rel_ns, const sd_record *r) {
    uint8_t b[10];
    for (int i = 0; i < 8; i++) b[i] = (uint8_t)(rel_ns >> (8 * i));
    b[8] = r->channel; b[9] = r->len;
    sd_sha256_update(h, b, 10);
    sd_sha256_update(h, r->payload, r->len);
}

/* Runs a take. Returns a malloc'd buffer of JSON lines (free with sd_free) or NULL; *err gets SD_E_* / -100 unknown SUT. */
char *sd_sim_run(const uint8_t *reel, size_t len, uint64_t seed, const char *sut_name,
                 unsigned signal_rate_hz, unsigned tail_ms, int *err);
void  sd_free(void *p);
/* Library version string, for the hello payload. */
const char *sd_version(void);
#endif
