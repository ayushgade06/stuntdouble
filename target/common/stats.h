/* Release-lateness statistics (exact percentiles + log2 histogram, 1 µs .. 1 s). SPDX-License-Identifier: Apache-2.0 */
#ifndef SD_STATS_H
#define SD_STATS_H
#include <stdint.h>
#include <stddef.h>

#define SD_HIST_BUCKETS 22 /* [0]: <1us, [k]: [2^(k-1), 2^k) us, last bucket open-ended */

typedef struct {
    uint32_t *v; size_t n, cap;     /* lateness samples in ns (saturating at UINT32_MAX) */
    uint64_t hist[SD_HIST_BUCKETS];
    uint64_t max_ns;
} sd_stats;

void   sd_stats_init(sd_stats *s);
void   sd_stats_free(sd_stats *s);
void   sd_stats_add(sd_stats *s, uint64_t late_ns);
/* Sorts in place; returns lateness in ns at quantile q in [0,1]. */
uint64_t sd_stats_quantile(sd_stats *s, double q);
#endif
