#!/bin/sh
# Build the QNX target binaries with CMake + qcc.   scripts/build-target.sh [x86_64|aarch64le] [cmake args...]
# Needs a sourced qnxsdp-env.sh (QNX_HOST, QNX_TARGET). Output: build-qnx-<arch>/.
# SPDX-License-Identifier: Apache-2.0
set -eu
ARCH=${1:-x86_64}; [ $# -gt 0 ] && shift
case "$ARCH" in x86_64|aarch64le) ;; *) echo "arch must be x86_64 or aarch64le" >&2; exit 2;; esac
: "${QNX_HOST:?source <sdp>/qnxsdp-env.sh first}" "${QNX_TARGET:?source <sdp>/qnxsdp-env.sh first}"
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cmake -S "$ROOT/target" -B "$ROOT/build-qnx-$ARCH" -DCMAKE_TOOLCHAIN_FILE="$ROOT/target/cmake/qnx-$ARCH.cmake" "$@"
cmake --build "$ROOT/build-qnx-$ARCH" -j
ls -l "$ROOT/build-qnx-$ARCH"/sdd "$ROOT/build-qnx-$ARCH"/sdctl "$ROOT/build-qnx-$ARCH"/aebd*
