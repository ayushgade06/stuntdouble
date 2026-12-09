/* On-target F1 acceptance test for the sdd resource managers (QNX only).
 *   dev_smoke [/dev/stuntdouble/can0|/dev/stuntdouble/imu0] [timeout_s]
 * Start it BEFORE a take (scripts/hil-smoke.sh does: dev_smoke & ; sd take run ...). Checks:
 *   nodes exist, unknown devctl -> ENOTTY, short buffer -> EINVAL, O_NONBLOCK with no data -> EAGAIN,
 *   blocking read waits for the take (deferred reply), select() wakes on data, two readers get every record.
 * SPDX-License-Identifier: Apache-2.0 */
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <sys/select.h>
#include <sys/stat.h>
#include "../sdd/sd_dcmd.h"

#define N_CMP 200
static int fails;
static void check(int ok, const char *what) { printf("%s  %s\n", ok ? "PASS" : "FAIL", what); if (!ok) fails++; fflush(stdout); }

static size_t rec_size;
static int timeout_s = 60;

static ssize_t read_n(int fd, unsigned char *buf, size_t n) {          /* read exactly n bytes of records */
    size_t got = 0;
    while (got < n) { ssize_t k = read(fd, buf + got, n - got); if (k <= 0) return -1; got += (size_t)k; }
    return (ssize_t)got;
}

static void *select_thread(void *arg) {
    int fd = *(int *)arg;
    fd_set rf; FD_ZERO(&rf); FD_SET(fd, &rf);
    struct timeval tv = { timeout_s, 0 };
    return (void *)(intptr_t)(select(fd + 1, &rf, NULL, NULL, &tv) == 1 && FD_ISSET(fd, &rf));
}

int main(int argc, char **argv) {
    const char *dev = argc > 1 ? argv[1] : SD_DEV_DIR "/can0";
    if (argc > 2) timeout_s = atoi(argv[2]);
    rec_size = strstr(dev, "imu") ? 40 : 24;
    struct stat st;
    check(stat(SD_DEV_DIR "/can0", &st) == 0 && stat(SD_DEV_DIR "/imu0", &st) == 0 && stat(SD_DEV_DIR "/ctl", &st) == 0,
          "ls /dev/stuntdouble lists can0 imu0 ctl");

    int a = open(dev, O_RDONLY), b = open(dev, O_RDONLY), nb = open(dev, O_RDONLY | O_NONBLOCK), ctl = open(SD_DEV_DIR "/ctl", O_RDONLY);
    if (a == -1 || b == -1 || nb == -1 || ctl == -1) { printf("FAIL  open %s: %s\n", dev, strerror(errno)); return 1; }

    check(devctl(a, __DION(_DCMD_MISC, 0x7F), NULL, 0, NULL) == ENOTTY, "unknown devctl -> ENOTTY (data device)");
    check(devctl(ctl, __DION(_DCMD_MISC, 0x7F), NULL, 0, NULL) == ENOTTY, "unknown devctl -> ENOTTY (ctl)");
    sd_status s; check(devctl(ctl, SD_DCMD_STATUS, &s, sizeof s, NULL) == EOK, "SD_DCMD_STATUS");
    if (rec_size == 40) { sd_imu_info ii; check(devctl(a, SD_DCMD_IMU_INFO, &ii, sizeof ii, NULL) == EOK && ii.sample_size == 40, "SD_DCMD_IMU_INFO"); }

    unsigned char one;
    errno = 0; check(read(a, &one, 1) == -1 && errno == EINVAL, "short buffer read -> EINVAL");
    unsigned char tmp[64];
    errno = 0; check(read(nb, tmp, sizeof tmp) == -1 && errno == EAGAIN, "O_NONBLOCK read with no data -> EAGAIN (run before the take)");

    /* Blocking read on A while another thread select()s on B: both must wake when the take releases data. */
    pthread_t th; pthread_create(&th, NULL, select_thread, &b);
    printf("....  waiting up to %d s for a take to start (blocking read)\n", timeout_s); fflush(stdout);
    static unsigned char ra[N_CMP * 40], rb[N_CMP * 40];
    struct timespec t0, t1; clock_gettime(CLOCK_MONOTONIC, &t0);
    ssize_t k = read(a, ra, rec_size);                                    /* blocks: deferred reply */
    clock_gettime(CLOCK_MONOTONIC, &t1);
    double waited = (double)(t1.tv_sec - t0.tv_sec) + (double)(t1.tv_nsec - t0.tv_nsec) / 1e9;
    check(k == (ssize_t)rec_size, "blocking read returned one whole record");
    printf("        blocked %.3f s before the first record\n", waited);
    void *sel; pthread_join(th, &sel);
    check(sel != NULL, "select() woke with the reader readable");

    /* Both readers were opened before any data: they must see the identical record stream. */
    check(read_n(a, ra + rec_size, (N_CMP - 1) * rec_size) > 0 && read_n(b, rb, N_CMP * rec_size) > 0, "read 200 records on both readers");
    check(memcmp(ra, rb, N_CMP * rec_size) == 0, "two readers each get every record (broadcast)");

    printf("%s: %d failure(s)\n", fails ? "FAIL" : "PASS", fails);
    return fails ? 1 : 0;
}
