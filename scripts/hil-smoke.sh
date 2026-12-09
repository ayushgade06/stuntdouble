#!/bin/sh
# Hardware-in-the-loop smoke tests against a real QNX 8.0 target running sdd.
#   scripts/hil-smoke.sh {imu|can|e2e|aeb|sut|timing|all}
# Drives the host CLI `sd` (host/) and ssh to the target (for dev_smoke, pidin, slay).
#
# Environment (defaults suit image/qemu-run.sh port forwards):
#   SD_TARGET_NAME  sd target name                     (qemu)
#   SD_TARGET_ADDR  bridge address                     (127.0.0.1:7357)
#   SD_TOKEN_FILE   token file                         (image/local-token.txt)
#   SD_SSH          ssh command prefix for the target  ("ssh -p 2222 root@127.0.0.1")
#   SD_BIN          binary directory on the target     (/data/stuntdouble/bin)
#   SD_SCENE_MIN / SD_SCENE_IMU / SD_SCENE_AEB / SD_SCENE_TIMING   scene files (see defaults below)
# `sd take run` exit codes: 0 pass, 1 fail, 2 crash/invalid/error.
# SPDX-License-Identifier: Apache-2.0
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd)
T=${SD_TARGET_NAME:-qemu}
ADDR=${SD_TARGET_ADDR:-127.0.0.1:7357}
TOK=${SD_TOKEN_FILE:-$ROOT/image/local-token.txt}
SSH=${SD_SSH:-ssh -p 2222 root@127.0.0.1}
BIN=${SD_BIN:-/data/stuntdouble/bin}
MIN=${SD_SCENE_MIN:-$ROOT/scenes/golden/min.scene.yaml}
IMU=${SD_SCENE_IMU:-$MIN}
AEB=${SD_SCENE_AEB:-$ROOT/scenes/aeb-highway.scene.yaml}
TIMING=${SD_SCENE_TIMING:-$ROOT/scenes/timing-1khz.scene.yaml}
STUCK_RADAR='type=stuck,channel=can0,can_id=0x120,start_ms=8000,duration_ms=3000'
DROP_ALL='type=drop,channel=can0,start_ms=1000,duration_ms=1000'

PASS=0; FAIL=0
ok()   { PASS=$((PASS + 1)); echo "PASS  $*"; }
bad()  { FAIL=$((FAIL + 1)); echo "FAIL  $*"; }
expect() { # expect <exit-code> <description> <command...>
    want=$1; what=$2; shift 2
    out=$("$@" 2>&1); rc=$?
    LAST_OUT=$out
    if [ "$rc" -eq "$want" ]; then ok "$what (exit $rc)"; else bad "$what (exit $rc, want $want)"; echo "$out" | tail -5 | sed 's/^/      /'; fi
}
take() { sd take run "$@" --target "$T" --json; }
sha_of() { printf '%s\n' "$1" | grep -o '"stream_sha256":"[0-9a-f]*"' | tail -1; }

setup() {
    sd target add "$T" "$ADDR" --token-file "$TOK" >/dev/null 2>&1 || true   # idempotent enough: may already exist
    expect 0 "sd target ping $T" sd target ping "$T"
}

# F1: dev_smoke must start before the take (it checks EAGAIN on an idle device, then blocks).
dev_smoke_during_take() { # <device> <scene> [take args...]
    dev=$1; scene=$2; shift 2
    $SSH "$BIN/dev_smoke $dev 60" > /tmp/sd_dev_smoke.$$ 2>&1 &
    sp=$!
    sleep 2
    expect 0 "take on $(basename "$scene") while dev_smoke reads $dev" take "$scene" "$@"
    wait $sp; drc=$?
    sed 's/^/      /' /tmp/sd_dev_smoke.$$; rm -f /tmp/sd_dev_smoke.$$
    [ $drc -eq 0 ] && ok "dev_smoke $dev" || bad "dev_smoke $dev"
}

t_imu() {
    echo "== imu: F1 on imu0, IMU replay, lateness"
    dev_smoke_during_take /dev/stuntdouble/imu0 "$IMU"
    printf '%s\n' "$LAST_OUT" | grep -o '"lateness_us":{[^}]*}' | sed 's/,"hist".*//; s/^/      /'
    $SSH "$BIN/sdctl status; ls /dev/stuntdouble" | sed 's/^/      /'
}

t_can() {
    echo "== can: F1 on can0, stunts, determinism (same seed -> same stream_sha256, 5 runs)"
    dev_smoke_during_take /dev/stuntdouble/can0 "$MIN"
    first=""; same=1
    for i in 1 2 3 4 5; do
        out=$(take "$MIN" --seed 7 --stunt "$DROP_ALL" 2>&1); h=$(sha_of "$out")
        echo "      run $i: $h"
        [ -z "$first" ] && first=$h
        [ -n "$h" ] && [ "$h" = "$first" ] || same=0
    done
    [ $same -eq 1 ] && ok "stream_sha256 identical across 5 runs" || bad "stream_sha256 differs across runs"
}

t_e2e() {
    echo "== e2e: M4 acceptance"
    expect 0 "golden min scene passes" take "$MIN" --sut "$BIN/aebd"
    expect 1 "DROP stunt violates max_gap" take "$MIN" --sut "$BIN/aebd" --stunt "$DROP_ALL"
    printf '%s\n' "$LAST_OUT" | grep -o '"first_violation_ms":[0-9.]*' | head -3 | sed 's/^/      /'
    expect 2 "non-allowlisted SUT is rejected" take "$MIN" --sut /bin/sh
    printf '%s\n' "$LAST_OUT" | grep -q E_SUT_NOT_ALLOWED && ok "E_SUT_NOT_ALLOWED reported" || bad "E_SUT_NOT_ALLOWED missing"
    bogus=$(mktemp); head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$bogus"
    sd target add "$T-badtok" "$ADDR" --token-file "$bogus" >/dev/null 2>&1 || true
    out=$(sd target ping "$T-badtok" 2>&1); rc=$?
    { [ $rc -ne 0 ] && printf '%s\n' "$out" | grep -q E_AUTH; } && ok "wrong token -> E_AUTH" || bad "wrong token not rejected (rc=$rc)"
    rm -f "$bogus"
}

t_aeb() {
    echo "== aeb: planted bug is latent, a STUCK radar stunt exposes it, the fixed build survives it"
    expect 0 "aebd baseline" take "$AEB" --sut "$BIN/aebd"
    expect 0 "aebd-bug baseline (bug latent)" take "$AEB" --sut "$BIN/aebd-bug"
    expect 1 "aebd-bug + stuck radar fails" take "$AEB" --sut "$BIN/aebd-bug" --stunt "$STUCK_RADAR"
    expect 0 "aebd + stuck radar passes" take "$AEB" --sut "$BIN/aebd" --stunt "$STUCK_RADAR"
}

t_sut() {
    echo "== sut: priority via pidin, crash verdict on SIGSEGV"
    take "$AEB" --sut "$BIN/aebd" > /tmp/sd_sut.$$ 2>&1 &
    tp=$!
    sleep 3
    $SSH "pidin -p aebd; pidin -p sdd" | sed 's/^/      /'
    $SSH "pidin -p aebd" | grep -q '40f' && ok "aebd runs SCHED_FIFO 40 (pidin)" || bad "aebd priority is not 40f"
    $SSH "slay -s SIGSEGV aebd"
    wait $tp; rc=$?
    grep -q '"verdict":"crash"' /tmp/sd_sut.$$ && grep -q 'signal:SIGSEGV' /tmp/sd_sut.$$ && [ $rc -eq 2 ] \
        && ok "SIGSEGV -> verdict crash, sut exit signal:SIGSEGV" || bad "crash not detected (rc=$rc)"
    rm -f /tmp/sd_sut.$$
}

t_timing() {
    echo "== timing: F2 (60 s at 1 kHz; every record released in order; lateness p50/p99/max)"
    [ -f "$TIMING" ] || { bad "timing scene $TIMING not found (set SD_SCENE_TIMING)"; return; }
    expect 0 "1 kHz timing take" take "$TIMING"
    printf '%s\n' "$LAST_OUT" | grep -o '"lateness_us":{[^}]*}' | sed 's/,"hist".*//; s/^/      /'
    printf '%s\n' "$LAST_OUT" | grep -o '"records":{[^}]*}' | sed 's/^/      /'
    $SSH "slog2info -b stuntdouble | tail -3" | sed 's/^/      /'
}

case "${1:-}" in
    imu|can|e2e|aeb|sut|timing) setup; "t_$1" ;;
    all) setup; t_imu; t_can; t_e2e; t_aeb; t_sut; t_timing ;;
    *) echo "usage: $0 {imu|can|e2e|aeb|sut|timing|all}" >&2; exit 2 ;;
esac
echo "hil-smoke: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
