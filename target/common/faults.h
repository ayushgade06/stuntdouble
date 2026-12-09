/* Deterministic fault ("stunt") engine. Portable C11.
 * Records enter in reel order via sd_fe_push(); delivered records leave in release order via sd_fe_pop().
 * Every output passes through a min-heap keyed by (release_ns, seq), so DELAY and FLOOD compose cleanly.
 * SPDX-License-Identifier: Apache-2.0 */
#ifndef SD_FAULTS_H
#define SD_FAULTS_H
#include "reel.h"
#include "prng.h"

typedef struct sd_fe sd_fe;

sd_fe   *sd_fe_new(const sd_reel *r, uint64_t take_seed);
void     sd_fe_free(sd_fe *fe);
/* Apply stunts to one reel record (reel time rec->t_ns). Returns 1 if queued, 0 if dropped, <0 on OOM. */
int      sd_fe_push(sd_fe *fe, const sd_record *rec);
/* Earliest pending release time (heap or next FLOOD frame); UINT64_MAX if none. */
uint64_t sd_fe_next_due(sd_fe *fe);
/* Pop one record due at or before now_ns. Returns 1 and fills out/release_ns, or 0. */
int      sd_fe_pop(sd_fe *fe, uint64_t now_ns, sd_record *out, uint64_t *release_ns);
/* 1 if stunt idx is active at reel time t_ns */
int      sd_fe_active(const sd_fe *fe, unsigned idx, uint64_t t_ns);
/* Counters */
uint64_t sd_fe_dropped(const sd_fe *fe);
uint64_t sd_fe_injected(const sd_fe *fe);

/* Fault seeds: take_seed ^ (index * 0x9E3779B97F4A7C15) per plan §17.4 */
static inline uint64_t sd_fault_seed(uint64_t take_seed, unsigned idx) { return take_seed ^ ((uint64_t)idx * 0x9E3779B97F4A7C15ull); }

#endif
