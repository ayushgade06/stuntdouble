#!/bin/sh
# Boot a mkqnximage-built QNX 8.0 x86_64 disk in QEMU with user-mode networking and host port forwards:
#   host :2222 -> guest :22 (ssh), host :7357 -> guest :7357 (sdd bridge).
# `mkqnximage --run` uses its own (bridged) networking; use this script when you want plain hostfwd instead.
#   image/qemu-run.sh [path/to/image-dir]          (default: ~/qnx-sd-image)
# Env overrides: QEMU_DISK (disk file), QEMU_MEM (MiB), QEMU_CPUS, QEMU_NIC (QEMU NIC model), QEMU_EXTRA.
# SPDX-License-Identifier: Apache-2.0
set -eu
DIR=${1:-$HOME/qnx-sd-image}
DISK=${QEMU_DISK:-$DIR/output/disk-qemu.vmdk}
[ -f "$DISK" ] || { echo "qemu-run: no disk at $DISK (check 'ls $DIR/output' and set QEMU_DISK)" >&2; exit 1; }
ACCEL=""
[ -w /dev/kvm ] && ACCEL="-enable-kvm -cpu host"
exec qemu-system-x86_64 $ACCEL \
  -smp "${QEMU_CPUS:-2}" -m "${QEMU_MEM:-1024}" \
  -drive file="$DISK",if=ide,format=vmdk \
  -netdev user,id=n0,hostfwd=tcp::2222-:22,hostfwd=tcp::7357-:7357 \
  -device "${QEMU_NIC:-virtio-net-pci}",netdev=n0 \
  -nographic ${QEMU_EXTRA:-}
