# CMake toolchain file: QNX SDP 8.0, aarch64le target, via qcc -Vgcc_ntoaarch64le.
# Requires QNX_HOST and QNX_TARGET from a sourced qnxsdp-env.sh.
# SPDX-License-Identifier: Apache-2.0
if(NOT DEFINED ENV{QNX_HOST} OR NOT DEFINED ENV{QNX_TARGET})
  message(FATAL_ERROR "QNX_HOST/QNX_TARGET not set: source <sdp>/qnxsdp-env.sh first")
endif()
set(CMAKE_SYSTEM_NAME QNX)
set(CMAKE_SYSTEM_VERSION 8.0.0)
set(CMAKE_SYSTEM_PROCESSOR aarch64le)
set(QNX_HOST   "$ENV{QNX_HOST}")
set(QNX_TARGET "$ENV{QNX_TARGET}")
# CMake's QNX support passes CMAKE_C_COMPILER_TARGET to qcc as -V<target>.
set(CMAKE_C_COMPILER "${QNX_HOST}/usr/bin/qcc${CMAKE_HOST_EXECUTABLE_SUFFIX}")
set(CMAKE_C_COMPILER_TARGET gcc_ntoaarch64le)
set(CMAKE_SYSROOT "${QNX_TARGET}")
set(CMAKE_FIND_ROOT_PATH "${QNX_TARGET}" "${QNX_TARGET}/aarch64le")
set(CMAKE_FIND_ROOT_PATH_MODE_PROGRAM NEVER)
set(CMAKE_FIND_ROOT_PATH_MODE_LIBRARY ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_INCLUDE ONLY)
