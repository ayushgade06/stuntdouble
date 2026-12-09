/* Minimal SHA-256 (FIPS 180-4). SPDX-License-Identifier: Apache-2.0 */
#ifndef SD_SHA256_H
#define SD_SHA256_H
#include <stddef.h>
#include <stdint.h>
typedef struct { uint32_t h[8]; uint64_t len; uint8_t buf[64]; size_t n; } sd_sha256;
void sd_sha256_init(sd_sha256 *c);
void sd_sha256_update(sd_sha256 *c, const void *data, size_t len);
void sd_sha256_final(sd_sha256 *c, uint8_t out[32]);
void sd_sha256_hex(const uint8_t d[32], char out[65]);
#endif
