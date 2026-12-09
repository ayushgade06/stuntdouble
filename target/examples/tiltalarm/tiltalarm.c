/* tiltalarm — demo roll alarm for QNX 8.0: reads /dev/imu0, estimates roll, writes alarm frame 0x300 to
 * /dev/can0 every 50 ms. Logic in tiltalarm_logic.c (shared with the host simulator).
 * Built twice: tiltalarm and tiltalarm-bug (-DTILT_BUG_NO_WATCHDOG: no fail-safe on IMU loss).
 *   tiltalarm [-c /dev/can0] [-i /dev/imu0] [-p prio]   (default SCHED_FIFO 40 unless already FIFO)
 * SPDX-License-Identifier: Apache-2.0 */
#include "tiltalarm_logic.h"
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

#ifdef TILT_BUG_NO_WATCHDOG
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
        else { fprintf(stderr, "usage: tiltalarm [-c can] [-i imu] [-p prio]\n"); return 2; }
    }
    int pol; struct sched_param sp;
    pthread_getschedparam(pthread_self(), &pol, &sp);
    if (prio || pol != SCHED_FIFO) {
        sp.sched_priority = prio ? prio : 40;
        if ((errno = pthread_setschedparam(pthread_self(), SCHED_FIFO, &sp))) perror("tiltalarm: SCHED_FIFO");
    }
    int can = open(can_path, O_WRONLY), imu = open(imu_path, O_RDONLY);
    if (can == -1 || imu == -1) { fprintf(stderr, "tiltalarm: open %s / %s: %s\n", can_path, imu_path, strerror(errno)); return 1; }

    tilt_state s; tilt_init(&s, VARIANT);
    const uint64_t start = mono_ns();
    for (;;) {
        uint64_t now = mono_ns() - start, next = tilt_next_timer(&s);
        if (now >= next) {
            sd_can_frame out[2];
            int n = tilt_on_timer(&s, now, out, 2);
            if (n > 0 && write(can, out, (size_t)n * sizeof out[0]) == -1) perror("tiltalarm: write");
            continue;
        }
        fd_set rf; FD_ZERO(&rf); FD_SET(imu, &rf);
        uint64_t wait = next - now;
        struct timeval tv = { (time_t)(wait / 1000000000ull), (long)(wait % 1000000000ull / 1000) };
        int r = select(imu + 1, &rf, NULL, NULL, &tv);
        if (r < 0) { if (errno == EINTR) continue; perror("tiltalarm: select"); return 1; }
        if (r > 0 && FD_ISSET(imu, &rf)) {
            sd_imu_sample m[32];
            ssize_t k = read(imu, m, sizeof m);
            for (ssize_t i = 0; i < k / (ssize_t)sizeof m[0]; i++) tilt_on_imu(&s, mono_ns() - start, &m[i]);
        }
    }
}
