/* aebd — demo automatic-emergency-braking ECU for QNX 8.0. An ordinary, unmodified-looking application:
 * it opens /dev/can0 and /dev/imu0 (sdd aliases them to the /dev/stuntdouble nodes), waits in select() with a
 * timeout to its next 20 ms period, reads whole sd_can_frame / sd_imu_sample records and writes brake
 * frames 0x220. All control logic is in aebd_logic.c, shared with the host simulator.
 * Built twice: aebd (fixed) and aebd-bug (-DAEBD_BUG_STALE_RADAR, see README.md).
 *   aebd [-c /dev/can0] [-i /dev/imu0] [-p prio]     (default SCHED_FIFO 40 unless already FIFO)
 * SPDX-License-Identifier: Apache-2.0 */
#include "aebd_logic.h"
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <sys/select.h>

#ifdef AEBD_BUG_STALE_RADAR
#define VARIANT 1
#else
#define VARIANT 0
#endif

static uint64_t mono_ns(void) {
    struct timespec ts; clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000000000ull + (uint64_t)ts.tv_nsec;
}

int main(int argc, char **argv) {
    const char *can_path = "/dev/can0", *imu_path = "/dev/imu0"; int prio = 0, c;
    while ((c = getopt(argc, argv, "c:i:p:")) != -1) {
        if (c == 'c') can_path = optarg; else if (c == 'i') imu_path = optarg; else if (c == 'p') prio = atoi(optarg);
        else { fprintf(stderr, "usage: aebd [-c can] [-i imu] [-p prio]\n"); return 2; }
    }
    int pol; struct sched_param sp;
    pthread_getschedparam(pthread_self(), &pol, &sp);
    if (prio || pol != SCHED_FIFO) {                      /* keep the priority sdd spawned us with */
        sp.sched_priority = prio ? prio : 40;
        if ((errno = pthread_setschedparam(pthread_self(), SCHED_FIFO, &sp))) perror("aebd: SCHED_FIFO");
    }
    int can = open(can_path, O_RDWR);
    if (can == -1) { fprintf(stderr, "aebd: %s: %s\n", can_path, strerror(errno)); return 1; }
    int imu = open(imu_path, O_RDONLY);                   /* optional: IMU ax is only logged */

    aebd_state s; aebd_init(&s, VARIANT);
    const uint64_t start = mono_ns();
    for (;;) {
        uint64_t now = mono_ns() - start, next = aebd_next_timer(&s);
        if (now >= next) {
            sd_can_frame out[4];
            int n = aebd_on_timer(&s, now, out, 4);
            if (n > 0 && write(can, out, (size_t)n * sizeof out[0]) == -1) perror("aebd: write");
            continue;
        }
        fd_set rf; FD_ZERO(&rf); FD_SET(can, &rf); if (imu != -1) FD_SET(imu, &rf);
        uint64_t wait = next - now;
        struct timeval tv = { (time_t)(wait / 1000000000ull), (long)(wait % 1000000000ull / 1000) };
        int r = select((can > imu ? can : imu) + 1, &rf, NULL, NULL, &tv);
        if (r < 0) { if (errno == EINTR) continue; perror("aebd: select"); return 1; }
        if (FD_ISSET(can, &rf)) {
            sd_can_frame f[32];
            ssize_t k = read(can, f, sizeof f);           /* whole frames only */
            for (ssize_t i = 0; i < k / (ssize_t)sizeof f[0]; i++) aebd_on_can(&s, mono_ns() - start, &f[i]);
        }
        if (imu != -1 && FD_ISSET(imu, &rf)) {
            sd_imu_sample m[32];
            ssize_t k = read(imu, m, sizeof m);
            for (ssize_t i = 0; i < k / (ssize_t)sizeof m[0]; i++) aebd_on_imu(&s, mono_ns() - start, &m[i]);
        }
    }
}
