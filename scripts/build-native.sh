#!/usr/bin/env bash
# Build the host shared library (target/build-host/libsdcommon.so, or sdcommon.dll on Windows)
# that the Python host loads via ctypes. Override the location with SD_NATIVE_LIB.
set -euo pipefail
cd "$(dirname "$0")/.."
# Windows + WinLibs gcc installed under a path containing a space: gcc cannot find cc1/as.
# Workaround: junction the toolchain to a space-free path and point gcc at it, e.g. in Git Bash:
#   cmd //c mklink //J .toolchain-mingw64 "<WinLibs dir>\mingw64"
#   export PATH="$PWD/.toolchain-mingw64/bin:$PATH" GCC_EXEC_PREFIX="$PWD/.toolchain-mingw64/lib/gcc/"
make -C target lib
