# Host build of the portable C core: shared library for the Python host (ctypes) + unit tests.
# The QNX daemon itself is built with CMake + qcc (see CMakeLists.txt, scripts/build-target.sh).
ifeq ($(origin CC),default)
  CC = gcc
endif
CFLAGS  ?= -O2 -std=c11 -Wall -Wextra -Wno-unused-parameter -D_DEFAULT_SOURCE
COMMON   = common/reel.c common/faults.c common/props.c common/stats.c common/sha256.c common/events.c common/sim.c \
           examples/aebd/aebd_logic.c examples/tiltalarm/tiltalarm_logic.c
OUT     ?= build-host
ifeq ($(OS),Windows_NT)
  LIB = $(OUT)/sdcommon.dll
  EXE = .exe
else
  LIB = $(OUT)/libsdcommon.so
  EXE =
  CFLAGS += -fPIC
endif
TESTS = test_reel test_faults test_props test_sim test_json

.PHONY: all lib test clean
all: lib
lib: $(LIB)
$(LIB): $(COMMON) common/*.h | $(OUT)
	$(CC) $(CFLAGS) -shared -o $@ $(COMMON) -lm
$(OUT):
	mkdir -p $(OUT)
# sdd request parser is portable: unit-test it on the host too
$(OUT)/test_json$(EXE): tests/test_json.c sdd/json.c sdd/json.h | $(OUT)
	$(CC) $(CFLAGS) -o $@ $< sdd/json.c
$(OUT)/%$(EXE): tests/%.c $(COMMON) common/*.h | $(OUT)
	$(CC) $(CFLAGS) -o $@ $< $(COMMON) -lm
test: $(addprefix $(OUT)/,$(addsuffix $(EXE),$(TESTS)))
	@set -e; for t in $^; do echo "== $$t"; ./$$t; done
clean:
	rm -rf $(OUT)
