/* /dev/stuntdouble/can0 (Mode B "native" CAN API, plan §17.4): read() returns whole 24-byte sd_can_frame
 * records released by the player; write() accepts whole frames from the SUT, which are timestamped, fed to
 * the oracle and streamed as `tx` events. TX frames are looped back to readers only with sdd -L.
 * Mode A (dev-can compat devctls via <sys/can_dcmd.h>) is not implemented: see docs/QNX_EVIDENCE.md.
 * SPDX-License-Identifier: Apache-2.0 */
#include "sdd.h"
#include <errno.h>
#include <string.h>

#define SD_TX_MAX 64   /* frames handled per write() message */

int sd_can_write(resmgr_context_t *ctp, io_write_t *msg, struct sd_ocb *ocb) {
    size_t nbytes = _IO_WRITE_GET_NBYTES(msg);
    size_t n = nbytes / sizeof(sd_can_frame);
    if (!n) return EINVAL;                       /* partial frames are rejected, like short reads */
    if (n > SD_TX_MAX) n = SD_TX_MAX;            /* short write: the client's write() returns what we took */
    sd_can_frame f[SD_TX_MAX];
    if (resmgr_msgget(ctp, f, n * sizeof f[0], sizeof(msg->i)) != (ssize_t)(n * sizeof f[0])) return EFAULT;
    for (size_t i = 0; i < n; i++) {
        if (f[i].dlc > 8) f[i].dlc = 8;
        memset(f[i].data + f[i].dlc, 0, 8u - f[i].dlc);   /* bytes past DLC are not on the wire */
        f[i].flags = 0; memset(f[i].pad, 0, sizeof f[i].pad);
    }
    sd_take_tx(f, (int)n);                       /* stamps t_ns, oracle + tx events if a take runs */
    if (g_cfg.loopback) {
        for (size_t i = 0; i < n; i++) sd_dev_push(&sd_can0, &f[i]);
        sd_dev_wake(&sd_can0);
    }
    _IO_SET_WRITE_NBYTES(ctp, (int64_t)(n * sizeof f[0]));
    return _RESMGR_NPARTS(0);
}
