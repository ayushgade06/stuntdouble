/* /dev/stuntdouble/ctl: daemon control via devctl (used by sdctl). SD_DCMD_STATUS, SD_DCMD_ABORT.
 * SPDX-License-Identifier: Apache-2.0 */
#include "sdd.h"
#include <errno.h>

int sd_ctl_devctl(resmgr_context_t *ctp, io_devctl_t *msg, struct sd_ocb *ocb, void *data, size_t *nbytes) {
    switch (msg->i.dcmd) {
    case SD_DCMD_STATUS:
        if (msg->i.nbytes < sizeof(sd_status)) return EINVAL;
        sd_take_status(data);
        *nbytes = sizeof(sd_status);
        return EOK;
    case SD_DCMD_ABORT:
        if (!(ocb->hdr.ioflag & _IO_FLAG_WR)) return EPERM;   /* abort needs the node opened for writing */
        sd_take_abort("sdctl");
        return EOK;
    default:
        return ENOTTY;
    }
}
