/* sdd — StuntDouble target daemon for QNX OS 8.0 (plan §17.4).
 *
 *   sdd -t /etc/stuntdouble/token [-P 60] [-c cpu] [-p 7357] [-L] [-v]
 *       [-a can0=/dev/can0] [-a imu0=/dev/imu0] [-s /usr/bin/aebd] ...
 *
 *   -t file   bridge token (>= 32 characters; surrounding whitespace ignored)    required
 *   -P prio   player SCHED_FIFO priority (default 60, max 63 = unprivileged ceiling)
 *   -c cpu    pin the player thread to one CPU (runmask)
 *   -p port   bridge TCP port (default 7357)
 *   -a d=path also attach device d (can0|imu0|ctl) at path, for SUTs with hard-coded paths
 *   -s path   allow this SUT binary (exact path), repeatable
 *   -L        loop SUT CAN TX frames back to can0 readers
 *   -v        also log to stderr
 *
 * Init order matters: everything that needs a privileged ability (path attach, HRT timer tolerance) happens
 * first, then procmgr_ability() drops and locks every ability not needed afterwards, then the resmgr thread
 * pool takes over the main thread.
 * SPDX-License-Identifier: Apache-2.0 */
#include "sdd.h"
#include <errno.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/procmgr.h>

sd_cfg g_cfg = { .player_prio = 60, .cpu = -1, .port = 7357 };

static void usage(void) {
    fprintf(stderr, "usage: sdd -t tokenfile [-P prio] [-c cpu] [-p port] [-a dev=path]... [-s sut]... [-L] [-v]\n");
    exit(2);
}

static int read_token(const char *path) {
    FILE *f = fopen(path, "r");
    if (!f) return -1;
    size_t n = fread(g_cfg.token, 1, sizeof g_cfg.token - 1, f);
    fclose(f);
    g_cfg.token[n] = 0;
    char *s = g_cfg.token;
    while (*s == ' ' || *s == '\t' || *s == '\n' || *s == '\r') s++;
    memmove(g_cfg.token, s, strlen(s) + 1);
    for (n = strlen(g_cfg.token); n && strchr(" \t\r\n", g_cfg.token[n - 1]); n--) g_cfg.token[n - 1] = 0;
    return n >= 32 ? 0 : -1;
}

static int attach(dispatch_t *dpp, sd_dev *d, const char *path) {
    if (sd_dev_attach(dpp, d, path) == -1) { sd_log(SLOG2_ERROR, "resmgr_attach %s: %s", path, strerror(errno)); return -1; }
    g_cfg.dev_paths[g_cfg.ndev_paths++] = path;
    return 0;
}

/* Keep only what sdd needs after init; deny and lock everything else (root and non-root domains).
 *   spawn       posix_spawn() of the allowlisted SUT for each take
 *   connection  deliver select()/poll() notification pulses to clients running under another user ID
 *   prot_exec   map executable code (shared objects) — kept so a late library load cannot fail
 * Not kept: pathspace (all paths attached), high_resolution_timer (tolerance already set), priority (all
 * priorities <= 63), signal/wait (the SUT runs under sdd's own user ID). */
static int drop_abilities(void) {
    const unsigned dom = PROCMGR_ADN_ROOT | PROCMGR_ADN_NONROOT;
    return procmgr_ability(0,
        dom | PROCMGR_AOP_ALLOW | PROCMGR_AOP_LOCK | PROCMGR_AID_SPAWN,
        PROCMGR_ADN_ROOT | PROCMGR_AOP_ALLOW | PROCMGR_AOP_LOCK | PROCMGR_AID_CONNECTION,
        dom | PROCMGR_AOP_ALLOW | PROCMGR_AOP_LOCK | PROCMGR_AID_PROT_EXEC,
        dom | PROCMGR_AOP_DENY | PROCMGR_AOP_LOCK | PROCMGR_AID_EOL);
}

int main(int argc, char **argv) {
    const char *tokfile = NULL, *aliases[SD_MAX_ALIAS]; int nal = 0, c;
    while ((c = getopt(argc, argv, "t:P:c:p:a:s:Lvh")) != -1) {
        switch (c) {
        case 't': tokfile = optarg; break;
        case 'P': g_cfg.player_prio = atoi(optarg); break;
        case 'c': g_cfg.cpu = atoi(optarg); break;
        case 'p': g_cfg.port = atoi(optarg); break;
        case 'a': if (nal == SD_MAX_ALIAS) usage(); aliases[nal++] = optarg; break;
        case 's': if (g_cfg.nsuts == SD_MAX_SUTS) usage(); g_cfg.suts[g_cfg.nsuts++] = optarg; break;
        case 'L': g_cfg.loopback = 1; break;
        case 'v': g_cfg.verbose = 1; break;
        default: usage();
        }
    }
    if (!tokfile || g_cfg.player_prio < 1 || g_cfg.player_prio > 63 || g_cfg.cpu > 31 || g_cfg.port < 1 || g_cfg.port > 65535) usage();
    if (sd_log_init(g_cfg.verbose)) fprintf(stderr, "sdd: slog2_register failed, logging to stderr\n");
    if (read_token(tokfile)) { sd_log(SLOG2_ERROR, "token file %s missing or shorter than 32 characters", tokfile); return 1; }
    signal(SIGPIPE, SIG_IGN);

    dispatch_t *dpp = dispatch_create();
    if (!dpp) { sd_log(SLOG2_ERROR, "dispatch_create: %s", strerror(errno)); return 1; }
    if (sd_dev_init(&sd_can0, "can0", SD_CH_CAN, sizeof(sd_can_frame), 0666) ||
        sd_dev_init(&sd_imu0, "imu0", SD_CH_IMU, sizeof(sd_imu_sample), 0444) ||
        sd_dev_init(&sd_ctl, "ctl", 0, 0, 0660)) { sd_log(SLOG2_ERROR, "out of memory"); return 1; }
    if (attach(dpp, &sd_can0, SD_DEV_DIR "/can0") || attach(dpp, &sd_imu0, SD_DEV_DIR "/imu0") ||
        attach(dpp, &sd_ctl, SD_DEV_DIR "/ctl")) return 1;
    for (int i = 0; i < nal; i++) {                           /* -a can0=/dev/can0 */
        char *eq = strchr(aliases[i], '=');
        if (!eq || eq[1] != '/') usage();
        *eq = 0;
        sd_dev *d = !strcmp(aliases[i], "can0") ? &sd_can0 : !strcmp(aliases[i], "imu0") ? &sd_imu0 :
                    !strcmp(aliases[i], "ctl") ? &sd_ctl : NULL;
        if (!d || attach(dpp, d, eq + 1)) usage();
    }

    if (sd_player_init()) { sd_log(SLOG2_ERROR, "player init: %s", strerror(errno)); return 1; }
    if (sd_bridge_init()) { sd_log(SLOG2_ERROR, "bridge port %d: %s", g_cfg.port, strerror(errno)); return 1; }
    if (sd_sut_init() || sd_player_start() || sd_bridge_start()) { sd_log(SLOG2_ERROR, "threads: %s", strerror(errno)); return 1; }

    if (drop_abilities() == -1) { sd_log(SLOG2_ERROR, "procmgr_ability: %s", strerror(errno)); return 1; }

    thread_pool_attr_t pa;
    memset(&pa, 0, sizeof pa);
    pa.handle = dpp;
    pa.context_alloc = dispatch_context_alloc;
    pa.block_func = dispatch_block;
    pa.unblock_func = dispatch_unblock;
    pa.handler_func = dispatch_handler;
    pa.context_free = dispatch_context_free;
    pa.lo_water = 2; pa.increment = 1; pa.hi_water = 4; pa.maximum = 16;
    thread_pool_t *tp = thread_pool_create(&pa, POOL_FLAG_EXIT_SELF);
    if (!tp) { sd_log(SLOG2_ERROR, "thread_pool_create: %s", strerror(errno)); return 1; }
    sd_log(SLOG2_INFO, SDD_VERSION " ready: %d device paths, %d SUTs allowed, player FIFO %d cpu %d, port %d",
           g_cfg.ndev_paths, g_cfg.nsuts, g_cfg.player_prio, g_cfg.cpu, g_cfg.port);
    thread_pool_start(tp);                                     /* does not return (POOL_FLAG_EXIT_SELF) */
    return 0;
}
