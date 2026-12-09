/* aebd control logic — shared by the QNX binary (aebd.c) and the host simulator.
 * Inputs:  radar 0x120 [distance cm u16 LE | rel_speed cm/s i16 LE (lead-ego) | alive counter u8]
 *          wheel 0x130 [speed 0.01 km/h u16 LE]   IMU ax (logged only)
 * Output:  brake 0x220 [u8, 1/250] every 20 ms
 * Variant 1 (= -DAEBD_BUG_STALE_RADAR) uses the last radar value regardless of its age. This bug is
 * planted for the demo; the Stunt Coordinator is never told about it.
 * SPDX-License-Identifier: Apache-2.0 */
#ifndef AEBD_LOGIC_H
#define AEBD_LOGIC_H
#include <stdint.h>
#include "../../common/reel.h"

#define AEBD_RADAR_ID 0x120u
#define AEBD_WHEEL_ID 0x130u
#define AEBD_BRAKE_ID 0x220u
#define AEBD_PERIOD_NS 20000000ull
#define AEBD_STALE_NS  60000000ull

typedef struct {
    int bug;
    int have_radar, have_fresh;
    double dist_m, rel_mps;          /* last received radar values */
    uint8_t counter;
    uint64_t fresh_ns;               /* time the alive counter last advanced */
    double fresh_ttc;                /* TTC computed at fresh_ns */
    double ego_kmh, imu_ax;
    uint64_t next_ns;
    double last_brake;
} aebd_state;

void     aebd_init(aebd_state *s, int bug);
void     aebd_on_can(aebd_state *s, uint64_t now_ns, const sd_can_frame *f);
void     aebd_on_imu(aebd_state *s, uint64_t now_ns, const sd_imu_sample *m);
uint64_t aebd_next_timer(const aebd_state *s);
int      aebd_on_timer(aebd_state *s, uint64_t now_ns, sd_can_frame *out, int max_out);
double   aebd_ttc(double dist_m, double rel_mps);
#endif
