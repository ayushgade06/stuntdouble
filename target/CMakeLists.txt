# QNX SDP 8.0 build of the StuntDouble target binaries (sdd, sdctl, example SUTs, dev_smoke).
#   source ~/qnx800/qnxsdp-env.sh
#   cmake -S target -B build-qnx-x86_64 -DCMAKE_TOOLCHAIN_FILE=target/cmake/qnx-x86_64.cmake && cmake --build build-qnx-x86_64
# (scripts/build-target.sh wraps this.) The portable core's host tests use the Makefile instead.
# SPDX-License-Identifier: Apache-2.0
cmake_minimum_required(VERSION 3.16)
project(stuntdouble_target C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()
add_compile_options(-Wall -Wextra -Wno-unused-parameter)
# QNX extensions (rcvid_t, resmgr, ClockCycles, ...) are visible by default with qcc; _QNX_SOURCE makes it explicit.
add_compile_definitions(_QNX_SOURCE)

# libsocket: io-sock socket API. Linked when present so the build works whether 8.0 keeps it separate from libc.
find_library(SD_LIB_SOCKET socket)

add_library(sdcommon STATIC
  common/reel.c common/faults.c common/props.c common/stats.c common/sha256.c common/events.c)
target_link_libraries(sdcommon PUBLIC m)

add_executable(sdd
  sdd/main.c sdd/dev_ring.c sdd/dev_can.c sdd/dev_imu.c sdd/dev_ctl.c
  sdd/player.c sdd/bridge.c sdd/sut.c sdd/trace.c sdd/json.c)
target_link_libraries(sdd PRIVATE sdcommon slog2)
if(SD_LIB_SOCKET)
  target_link_libraries(sdd PRIVATE ${SD_LIB_SOCKET})
endif()

add_executable(sdctl sdctl/sdctl.c)

# Example SUTs: the same *_logic.c the host simulator runs. -bug variants enable the planted defect.
foreach(v IN ITEMS "" "-bug")
  add_executable(aebd${v} examples/aebd/aebd.c examples/aebd/aebd_logic.c)
  target_link_libraries(aebd${v} PRIVATE m)
  add_executable(tiltalarm${v} examples/tiltalarm/tiltalarm.c examples/tiltalarm/tiltalarm_logic.c)
  target_link_libraries(tiltalarm${v} PRIVATE m)
endforeach()
target_compile_definitions(aebd-bug PRIVATE AEBD_BUG_STALE_RADAR)
target_compile_definitions(tiltalarm-bug PRIVATE TILT_BUG_NO_WATCHDOG)

add_executable(dev_smoke tests/dev_smoke.c)

install(TARGETS sdd sdctl aebd aebd-bug tiltalarm tiltalarm-bug dev_smoke RUNTIME DESTINATION bin)
