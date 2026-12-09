/* tiltalarm control logic — shared by the QNX binary (tiltalarm.c) and the host simulator.
 * Reads an IMU, estimates roll from gravity (atan2(ay, az)), and broadcasts alarm frame 0x300
 * [u8 alarm | u8 roll_deg] every 50 ms. Alarm when |roll| > 30 deg.
 * Variant 1 (= -DTILT_BUG_NO_WATCHDOG) keeps trusting the last IMU sample when samples stop arriving.
 * SPDX-License-Identifier: Apache-2.0 */
#ifndef TILTALARM_LOGIC_H
#define TILTALARM_LOGIC_H
#include <stdint.h>
#include "../../common/reel.h"

#define TILT_ALARM_ID 0x300u
#define TILT_PERIOD_NS 50000000ull
#define TILT_STALE_NS  50000000ull
#define TILT_LIMIT_DEG 30.0

typedef struct { int bug, have; double roll_deg; uint64_t last_ns, next_ns; uint32_t last_seq; } tilt_state;

void     tilt_init(tilt_state *s, int bug);
void     tilt_on_imu(tilt_state *s, uint64_t now_ns, const sd_imu_sample *m);
uint64_t tilt_next_timer(const tilt_state *s);
int      tilt_on_timer(tilt_state *s, uint64_t now_ns, sd_can_frame *out, int max_out);
#endif
