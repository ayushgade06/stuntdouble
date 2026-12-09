"""ctypes binding to the portable C core (target/common) built as a host shared library.

One implementation of the fault engine and oracle runs on both QNX (inside sdd) and the host simulator.
Build it with `make -C target lib` (or scripts/build-native.sh). Override the path with SD_NATIVE_LIB.
"""
from __future__ import annotations

import ctypes
import os
import sys
from pathlib import Path

_lib = None


def lib_path() -> Path:
    if os.environ.get("SD_NATIVE_LIB"):
        return Path(os.environ["SD_NATIVE_LIB"])
    name = "sdcommon.dll" if sys.platform == "win32" else "libsdcommon.so"
    here = Path(__file__).resolve()
    for root in (here.parents[2] / "target" / "build-host", here.parent / "_native"):
        if (root / name).exists():
            return root / name
    return here.parents[2] / "target" / "build-host" / name


def available() -> bool:
    try:
        load()
        return True
    except OSError:
        return False


def load():
    global _lib
    if _lib is None:
        p = lib_path()
        if not p.exists():
            raise OSError(f"native library not found at {p}; run `make -C target lib` (see README)")
        lib = ctypes.CDLL(str(p))
        lib.sd_sim_run.restype = ctypes.c_void_p
        lib.sd_sim_run.argtypes = [ctypes.c_char_p, ctypes.c_size_t, ctypes.c_uint64, ctypes.c_char_p,
                                   ctypes.c_uint, ctypes.c_uint, ctypes.POINTER(ctypes.c_int)]
        lib.sd_free.argtypes = [ctypes.c_void_p]
        lib.sd_version.restype = ctypes.c_char_p
        _lib = lib
    return _lib


ERRORS = {-1: "truncated reel", -2: "bad magic", -3: "unsupported version", -4: "section offset out of range",
          -5: "records not sorted by time", -6: "out of memory", -7: "invalid field value", -8: "reel too large",
          -100: "unknown SUT"}


def sim_run(reel: bytes, seed: int, sut: str, signal_rate_hz: int = 50, tail_ms: int = 1000) -> list[str]:
    lib = load()
    err = ctypes.c_int(0)
    ptr = lib.sd_sim_run(reel, len(reel), seed & 0xFFFFFFFFFFFFFFFF, sut.encode(), signal_rate_hz, tail_ms, ctypes.byref(err))
    if not ptr:
        raise ValueError(ERRORS.get(err.value, f"error {err.value}"))
    try:
        return ctypes.string_at(ptr).decode().splitlines()
    finally:
        lib.sd_free(ptr)


def version() -> str:
    return load().sd_version().decode()
