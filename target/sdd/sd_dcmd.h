/* Public devctl API of the StuntDouble devices (/dev/stuntdouble/{imu0,ctl}).
 * Used by sdd, sdctl and tests/dev_smoke.c. QNX only (<devctl.h>).
 * SPDX-License-Identifier: Apache-2.0 */
#ifndef SD_DCMD_H
#define SD_DCMD_H
#include <stdint.h>
#include <devctl.h>

#define SD_DEV_DIR "/dev/stuntdouble"

/* imu0: sample rate hint from the loaded reel's IMU channel, and the record size read() returns */
typedef struct {
    uint32_t rate_hz;      /* 0 if no reel loaded / no IMU channel */
    uint32_t sample_size;  /* sizeof(sd_imu_sample) == 40 */
    uint64_t released;     /* samples released into the ring since sdd start */
} sd_imu_info;

enum { SD_STATE_IDLE = 0, SD_STATE_LOADED = 1, SD_STATE_RUNNING = 2 };

/* ctl: daemon status */
typedef struct {
    uint32_t state;              /* SD_STATE_* */
    int32_t  sut_pid;            /* -1 if none */
    char     take_id[64];        /* last/current take, NUL-terminated */
    uint64_t elapsed_ms;         /* reel time of the running take (0 if idle) */
    uint64_t records_released, records_dropped, records_injected;
    uint64_t rx_overrun, violations, dropped_sig_events;
    uint64_t takes_run;
} sd_status;

/* __DIOF: data flows from the driver to the client; __DION: no data. Class _DCMD_MISC. */
#define SD_DCMD_IMU_INFO __DIOF(_DCMD_MISC, 0x51, sd_imu_info)
#define SD_DCMD_STATUS   __DIOF(_DCMD_MISC, 0x52, sd_status)
#define SD_DCMD_ABORT    __DION(_DCMD_MISC, 0x53)

#endif
