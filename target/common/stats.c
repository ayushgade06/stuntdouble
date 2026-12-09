/* SPDX-License-Identifier: Apache-2.0 */
#include "stats.h"
#include <stdlib.h>
#include <string.h>

void sd_stats_init(sd_stats *s) { memset(s, 0, sizeof *s); }
void sd_stats_free(sd_stats *s) { free(s->v); memset(s, 0, sizeof *s); }

void sd_stats_add(sd_stats *s, uint64_t ns) {
    if (s->n == s->cap) {
        size_t nc = s->cap ? s->cap * 2 : 4096;
        uint32_t *v = realloc(s->v, nc * sizeof *v);
        if (!v) return; /* stats are best-effort; never fail the take */
        s->v = v; s->cap = nc;
    }
    s->v[s->n++] = ns > UINT32_MAX ? UINT32_MAX : (uint32_t)ns;
    uint64_t us = ns / 1000; int b = 0;
    while (us && b < SD_HIST_BUCKETS - 1) { us >>= 1; b++; }
    s->hist[b]++;
    if (ns > s->max_ns) s->max_ns = ns;
}

static int cmp_u32(const void *a, const void *b) {
    uint32_t x = *(const uint32_t *)a, y = *(const uint32_t *)b; return (x > y) - (x < y);
}
uint64_t sd_stats_quantile(sd_stats *s, double q) {
    if (!s->n) return 0;
    qsort(s->v, s->n, sizeof *s->v, cmp_u32);
    size_t i = (size_t)(q * (double)(s->n - 1) + 0.5);
    if (i >= s->n) i = s->n - 1;
    return s->v[i];
}
