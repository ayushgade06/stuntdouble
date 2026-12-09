/* SUT lifecycle (plan §17.4): allowlist, posix_spawn() with an explicit SCHED_FIFO priority, a reaper thread,
 * SIGTERM then SIGKILL after 500 ms, and crash detection (death by a signal sdd did not send).
 * SPDX-License-Identifier: Apache-2.0 */
#include "sdd.h"
#include <errno.h>
#include <sched.h>
#include <signal.h>
#include <spawn.h>
#include <stdio.h>
#include <string.h>
#include <time.h>
#include <sys/wait.h>

extern char **environ;

static pthread_mutex_t m = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t  cv;                      /* CLOCK_MONOTONIC condvar, initialised in sd_sut_init() */
static pid_t pid = -1;                          /* current SUT, -1 if none */
static int   exited, wstatus, stopping;

static const char *signame(int s) {
    static const struct { int n; const char *s; } t[] = {
        { SIGSEGV, "SIGSEGV" }, { SIGABRT, "SIGABRT" }, { SIGBUS, "SIGBUS" }, { SIGFPE, "SIGFPE" }, { SIGILL, "SIGILL" },
        { SIGKILL, "SIGKILL" }, { SIGTERM, "SIGTERM" }, { SIGINT, "SIGINT" }, { SIGQUIT, "SIGQUIT" }, { SIGPIPE, "SIGPIPE" },
        { SIGHUP, "SIGHUP" }, { SIGTRAP, "SIGTRAP" }, { SIGSYS, "SIGSYS" }, { SIGALRM, "SIGALRM" }, { SIGUSR1, "SIGUSR1" },
        { SIGUSR2, "SIGUSR2" } };
    for (size_t i = 0; i < sizeof t / sizeof t[0]; i++) if (t[i].n == s) return t[i].s;
    return "SIG?";
}

int sd_sut_allowed(const char *path) {
    for (int i = 0; i < g_cfg.nsuts; i++) if (!strcmp(path, g_cfg.suts[i])) return 1;   /* exact path match only */
    return 0;
}

pid_t sd_sut_pid(void) { pthread_mutex_lock(&m); pid_t p = exited ? -1 : pid; pthread_mutex_unlock(&m); return p; }

int sd_sut_spawn(const char *path, int nargs, char (*args)[128], int prio) {
    if (!sd_sut_allowed(path)) return EPERM;                 /* checked again here: defence in depth */
    char *argv[16 + 2];                                  /* path + up to 16 args (g_take.sut_args) + NULL */
    int k = 0;
    argv[k++] = (char *)path;
    for (int i = 0; i < nargs && i < 16; i++) argv[k++] = args[i];
    argv[k] = NULL;

    posix_spawnattr_t a; sigset_t none, dfl; struct sched_param sp = { .sched_priority = prio > 63 ? 63 : prio < 1 ? 1 : prio };
    posix_spawnattr_init(&a);
    posix_spawnattr_setflags(&a, POSIX_SPAWN_SETSCHEDULER | POSIX_SPAWN_SETSCHEDPARAM | POSIX_SPAWN_SETSIGMASK | POSIX_SPAWN_SETSIGDEF);
    posix_spawnattr_setschedpolicy(&a, SCHED_FIFO);
    posix_spawnattr_setschedparam(&a, &sp);
    sigemptyset(&none); posix_spawnattr_setsigmask(&a, &none);
    sigemptyset(&dfl); sigaddset(&dfl, SIGPIPE); sigaddset(&dfl, SIGTERM); sigaddset(&dfl, SIGINT);
    posix_spawnattr_setsigdefault(&a, &dfl);                 /* sdd ignores SIGPIPE: the SUT must not inherit that */

    pthread_mutex_lock(&m);
    pid_t p;
    int e = posix_spawn(&p, path, NULL, &a, argv, environ);
    if (!e) { pid = p; exited = 0; stopping = 0; pthread_cond_broadcast(&cv); }   /* wakes the reaper */
    pthread_mutex_unlock(&m);
    posix_spawnattr_destroy(&a);
    if (!e) sd_log(SLOG2_INFO, "SUT %s pid %d SCHED_FIFO %d", path, (int)p, sp.sched_priority);
    return e;
}

int sd_sut_crashed(char *name, size_t n) {
    pthread_mutex_lock(&m);
    int c = pid != -1 && exited && !stopping && WIFSIGNALED(wstatus);
    if (c) snprintf(name, n, "%s", signame(WTERMSIG(wstatus)));
    pthread_mutex_unlock(&m);
    return c;
}

static int wait_exit(unsigned ms) {                           /* caller holds m */
    struct timespec ts; clock_gettime(CLOCK_MONOTONIC, &ts);
    ts.tv_sec += ms / 1000; ts.tv_nsec += (long)(ms % 1000) * 1000000L;
    if (ts.tv_nsec >= 1000000000L) { ts.tv_sec++; ts.tv_nsec -= 1000000000L; }
    while (!exited) if (pthread_cond_timedwait(&cv, &m, &ts) == ETIMEDOUT) break;
    return exited;
}

void sd_sut_stop(char *out, size_t n) {
    pthread_mutex_lock(&m);
    if (pid == -1) { snprintf(out, n, "none"); pthread_mutex_unlock(&m); return; }
    if (!exited) {
        stopping = 1;
        kill(pid, SIGTERM);
        if (!wait_exit(500)) { kill(pid, SIGKILL); wait_exit(2000); }
    }
    if (!exited) snprintf(out, n, "unreaped");
    else if (WIFEXITED(wstatus) && !stopping) snprintf(out, n, "exited:%d", WEXITSTATUS(wstatus));
    else if (WIFSIGNALED(wstatus) && !stopping) snprintf(out, n, "signal:%s", signame(WTERMSIG(wstatus)));
    else snprintf(out, n, "terminated");
    pid = -1;
    pthread_mutex_unlock(&m);
}

static void *reaper(void *arg) {
    (void)arg;
    for (;;) {
        pthread_mutex_lock(&m);
        while (pid == -1 || exited) pthread_cond_wait(&cv, &m);
        pid_t p = pid;
        pthread_mutex_unlock(&m);
        int st;
        while (waitpid(p, &st, 0) == -1 && errno == EINTR) {}
        pthread_mutex_lock(&m);
        if (p == pid) { wstatus = st; exited = 1; pthread_cond_broadcast(&cv); }
        pthread_mutex_unlock(&m);
        sd_log(SLOG2_INFO, "SUT pid %d exit status 0x%x", (int)p, st);
        sd_player_kick(SD_PC_SUT);
    }
    return NULL;
}

int sd_sut_init(void) {
    pthread_condattr_t ca;
    pthread_condattr_init(&ca);
    pthread_condattr_setclock(&ca, CLOCK_MONOTONIC);
    pthread_cond_init(&cv, &ca);
    pthread_condattr_destroy(&ca);
    pthread_attr_t a; struct sched_param sp = { .sched_priority = 10 };
    pthread_t tid;
    pthread_attr_init(&a);
    pthread_attr_setinheritsched(&a, PTHREAD_EXPLICIT_SCHED);
    pthread_attr_setschedpolicy(&a, SCHED_RR);
    pthread_attr_setschedparam(&a, &sp);
    pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
    int e = pthread_create(&tid, &a, reaper, NULL);
    pthread_attr_destroy(&a);
    if (e) { errno = e; return -1; }
    pthread_setname_np(tid, "sd-reaper");
    return 0;
}
