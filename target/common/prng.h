/* xoshiro256** (Blackman & Vigna, public domain) seeded via splitmix64.
 * SPDX-License-Identifier: Apache-2.0 */
#ifndef SD_PRNG_H
#define SD_PRNG_H
#include <math.h>
#include <stdint.h>

typedef struct { uint64_t s[4]; int has_spare; double spare; } sd_prng;

static inline uint64_t sd_splitmix64(uint64_t *x) {
    uint64_t z = (*x += 0x9E3779B97F4A7C15ull);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
    return z ^ (z >> 31);
}
static inline void sd_prng_seed(sd_prng *p, uint64_t seed) {
    for (int i = 0; i < 4; i++) p->s[i] = sd_splitmix64(&seed);
    p->has_spare = 0; p->spare = 0;
}
static inline uint64_t sd_rotl(uint64_t x, int k) { return (x << k) | (x >> (64 - k)); }
static inline uint64_t sd_prng_next(sd_prng *p) {
    uint64_t *s = p->s, r = sd_rotl(s[1] * 5, 7) * 9, t = s[1] << 17;
    s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3]; s[2] ^= t; s[3] = sd_rotl(s[3], 45);
    return r;
}
/* uniform in [0,1) with 53 bits */
static inline double sd_prng_unit(sd_prng *p) { return (double)(sd_prng_next(p) >> 11) * (1.0 / 9007199254740992.0); }
/* standard normal, Marsaglia polar method (deterministic, no libm-specific trig) */
static inline double sd_prng_gauss(sd_prng *p) {
    if (p->has_spare) { p->has_spare = 0; return p->spare; }
    double u, v, s;
    do { u = 2.0 * sd_prng_unit(p) - 1.0; v = 2.0 * sd_prng_unit(p) - 1.0; s = u * u + v * v; } while (s >= 1.0 || s == 0.0);
    double m = sqrt(-2.0 * log(s) / s);
    p->spare = v * m; p->has_spare = 1;
    return u * m;
}
#endif
