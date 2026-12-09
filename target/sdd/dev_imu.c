/* /dev/stuntdouble/imu0: read() returns whole 40-byte sd_imu_sample records (t_ns = delivered sensor time,
 * which a SKEW stunt can alter). The stream itself is served by dev_ring.c; this adds SD_DCMD_IMU_INFO.
 * SPDX-License-Identifier: Apache-2.0 */
#include "sdd.h"
#include <errno.h>

int sd_imu_devctl(resmgr_context_t *ctp, io_devctl_t *msg, struct sd_ocb *ocb, void *data, size_t *nbytes) {
    if (msg->i.dcmd != SD_DCMD_IMU_INFO) return ENOTTY;
    if (msg->i.nbytes < sizeof(sd_imu_info)) return EINVAL;
    sd_imu_info *info = data;
    info->rate_hz = sd_take_imu_rate();
    info->sample_size = sizeof(sd_imu_sample);
    pthread_mutex_lock(&sd_imu0.lock);
    info->released = sd_imu0.wr;
    pthread_mutex_unlock(&sd_imu0.lock);
    *nbytes = sizeof *info;
    return EOK;
}
