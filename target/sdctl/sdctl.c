/* sdctl — query or abort the StuntDouble daemon through devctl() on /dev/stuntdouble/ctl.
 *   sdctl [status]      print state, take id, elapsed time and counters
 *   sdctl abort         abort the running take (verdict invalid); needs write access to the node
 * SPDX-License-Identifier: Apache-2.0 */
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include "../sdd/sd_dcmd.h"

int main(int argc, char **argv) {
    const char *cmd = argc > 1 ? argv[1] : "status";
    int abort_cmd = !strcmp(cmd, "abort");
    if (!abort_cmd && strcmp(cmd, "status")) { fprintf(stderr, "usage: sdctl [status|abort]\n"); return 2; }
    int fd = open(SD_DEV_DIR "/ctl", abort_cmd ? O_RDWR : O_RDONLY);
    if (fd == -1) { fprintf(stderr, "sdctl: open %s/ctl: %s (is sdd running?)\n", SD_DEV_DIR, strerror(errno)); return 1; }
    int e;
    if (abort_cmd) {
        e = devctl(fd, SD_DCMD_ABORT, NULL, 0, NULL);            /* devctl() returns an errno value, not -1 */
        if (e != EOK) { fprintf(stderr, "sdctl: abort: %s\n", strerror(e)); return 1; }
        printf("abort requested\n");
        return 0;
    }
    sd_status s;
    if ((e = devctl(fd, SD_DCMD_STATUS, &s, sizeof s, NULL)) != EOK) { fprintf(stderr, "sdctl: status: %s\n", strerror(e)); return 1; }
    static const char *names[] = { "idle", "loaded", "running" };
    printf("state        %s\ntake         %s\nelapsed_ms   %llu\nsut_pid      %d\n"
           "released     %llu\ndropped      %llu\ninjected     %llu\nviolations   %llu\nrx_overrun   %llu\n"
           "dropped_sig  %llu\ntakes        %llu\n",
           s.state < 3 ? names[s.state] : "?", s.take_id[0] ? s.take_id : "-", (unsigned long long)s.elapsed_ms, (int)s.sut_pid,
           (unsigned long long)s.records_released, (unsigned long long)s.records_dropped, (unsigned long long)s.records_injected,
           (unsigned long long)s.violations, (unsigned long long)s.rx_overrun, (unsigned long long)s.dropped_sig_events,
           (unsigned long long)s.takes_run);
    close(fd);
    return 0;
}
