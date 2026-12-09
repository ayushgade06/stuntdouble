/* StuntDouble reel format v1 — see docs/REEL_FORMAT.md.
 * Portable C11: built with qcc for QNX and with host gcc for unit tests / the simulator.
 * SPDX-License-Identifier: Apache-2.0 */
#ifndef SD_REEL_H
#define SD_REEL_H
#include <stddef.h>
#include <stdint.h>

#define SD_REEL_MAGIC   "SDREEL01"
#define SD_REEL_VERSION 1u
#define SD_REEL_MAX_BYTES (64u * 1024u * 1024u)

#define SD_HDR_SIZE    64
#define SD_CHAN_SIZE   24
#define SD_SIG_SIZE    48
#define SD_FAULT_SIZE  64
#define SD_PROP_SIZE   64
#define SD_REC_SIZE    48

enum { SD_CH_CAN = 1, SD_CH_IMU = 2, SD_CH_TRUTH = 3 };
enum { SD_SRC_CAN_RX = 1, SD_SRC_CAN_TX = 2, SD_SRC_IMU = 3, SD_SRC_TRUTH = 4 };
enum { SD_SIGF_LE = 1, SD_SIGF_SIGNED = 2 };

enum {
    SD_F_DROP = 1, SD_F_STUCK, SD_F_NOISE, SD_F_BIAS, SD_F_DELAY,
    SD_F_BITFLIP, SD_F_FLOOD, SD_F_SKEW, SD_F__COUNT
};
enum { SD_P_RESPONSE = 1, SD_P_MAX_GAP, SD_P_BOUND, SD_P_NEVER };
enum { SD_OP_LT = 1, SD_OP_LE, SD_OP_GT, SD_OP_GE, SD_OP_EQ, SD_OP_NE };
enum { SD_PROPF_GAP_SIGNAL = 1 }; /* MAX_GAP watches sig_trig updates instead of a TX can id */

typedef struct { uint8_t id, kind; uint16_t rate_hint_hz; char name[21]; } sd_channel;

typedef struct {
    uint16_t id; uint8_t src, flags; uint32_t can_id;
    uint8_t start_bit, len; uint16_t aux; /* IMU axis 0..5 or truth id */
    double scale, offset; char name[17];
} sd_signal;

typedef struct {
    uint8_t type, channel; uint32_t can_id, can_id_mask, target;
    uint64_t start_ns, end_ns; float p; float params[4];
} sd_fault;

typedef struct {
    uint8_t type, op_trig, op_exp, flags; uint16_t sig_trig, sig_exp;
    double val_trig, val_exp; uint32_t within_ms, gap_ms, after_ms, src_can_id; char name[17];
} sd_prop;

typedef struct { uint64_t t_ns; uint8_t channel, len; uint8_t payload[36]; } sd_record;

/* What an application reads/writes on the device nodes (Mode B "native" API). */
typedef struct { uint64_t t_ns; uint32_t id; uint8_t dlc, flags, pad[2]; uint8_t data[8]; } sd_can_frame;   /* 24 B */
typedef struct { uint64_t t_ns; float ax, ay, az, gx, gy, gz; uint32_t seq; uint32_t flags; } sd_imu_sample; /* 40 B */

typedef struct {
    uint32_t version, flags; uint64_t duration_ns, seed;
    uint16_t n_channels, n_signals, n_faults, n_props; uint32_t n_records;
    sd_channel *channels; sd_signal *signals; sd_fault *faults; sd_prop *props;
    const uint8_t *records_raw; /* points into caller's buffer; decode with sd_reel_record() */
} sd_reel;

enum {
    SD_OK = 0, SD_E_SHORT = -1, SD_E_MAGIC = -2, SD_E_VERSION = -3, SD_E_OFFSET = -4,
    SD_E_ORDER = -5, SD_E_NOMEM = -6, SD_E_FIELD = -7, SD_E_SIZE = -8
};

/* Parse buf (not copied: records_raw keeps pointing into it). Returns SD_OK or SD_E_*. */
int  sd_reel_parse(const uint8_t *buf, size_t len, sd_reel *out);
void sd_reel_free(sd_reel *r);
void sd_reel_record(const sd_reel *r, uint32_t i, sd_record *out);
const char *sd_reel_strerror(int code);

/* Payload helpers */
void sd_rec_get_can(const sd_record *r, uint32_t *id, uint8_t *dlc, uint8_t *flags, uint8_t data[8]);
void sd_rec_set_can(sd_record *r, uint32_t id, uint8_t dlc, uint8_t flags, const uint8_t data[8]);
void sd_rec_get_imu(const sd_record *r, float v[6], uint32_t *seq);
void sd_rec_set_imu(sd_record *r, const float v[6], uint32_t seq);
void sd_rec_get_truth(const sd_record *r, uint16_t *truth_id, double *value);

/* CAN signal codec (Intel = little-endian bit numbering; "BE" = big-endian u64, start_bit counted from MSB). */
double sd_sig_decode(const sd_signal *s, const uint8_t data[8]);
void   sd_sig_encode(const sd_signal *s, uint8_t data[8], double value); /* saturates */

#endif
