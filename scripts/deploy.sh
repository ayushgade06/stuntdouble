#!/bin/sh
# Copy freshly built target binaries to a running QNX target and restart sdd.
#   SD_TARGET=root@192.168.122.50 scripts/deploy.sh [x86_64|aarch64le]
#   SD_SSH_PORT=2222 SD_TARGET=root@127.0.0.1 scripts/deploy.sh          (QEMU with image/qemu-run.sh)
# The token is NOT copied: it was installed with the image (image/mkqnximage.md) or set up by hand.
# SPDX-License-Identifier: Apache-2.0
set -eu
ARCH=${1:-x86_64}
: "${SD_TARGET:?set SD_TARGET=user@host}"
PORT=${SD_SSH_PORT:-22}
ROOT=$(cd "$(dirname "$0")/.." && pwd)
B="$ROOT/build-qnx-$ARCH"
DEST=/data/stuntdouble/bin
BINS="sdd sdctl aebd aebd-bug tiltalarm tiltalarm-bug dev_smoke"
for b in $BINS; do [ -f "$B/$b" ] || { echo "missing $B/$b: run scripts/build-target.sh $ARCH" >&2; exit 1; }; done
ssh -p "$PORT" "$SD_TARGET" "mkdir -p $DEST; slay -f sdd 2>/dev/null; true"
(cd "$B" && scp -P "$PORT" $BINS "$SD_TARGET:$DEST/")
ssh -p "$PORT" "$SD_TARGET" "D=$DEST; nohup \$D/sdd -t /data/stuntdouble/token -P 60 -a can0=/dev/can0 -a imu0=/dev/imu0 \
  -s \$D/aebd -s \$D/aebd-bug -s \$D/tiltalarm -s \$D/tiltalarm-bug </dev/null >/dev/null 2>&1 & \
  waitfor /dev/stuntdouble/ctl 5 && ls /dev/stuntdouble && \$D/sdctl status"
