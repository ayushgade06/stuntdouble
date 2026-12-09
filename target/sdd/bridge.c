/* Bridge: one authenticated host client over TCP (io-sock), JSON lines, plan §19.2 / docs/PROTOCOL.md.
 * Player -> bridge events travel through two SPSC byte rings of whole JSON lines:
 *   sig ring  (sig, tx):                 fixed size, droppable; drops are counted in dropped_sig_events
 *   crit ring (armed, stunt, violation, done): sized at `go` from the reel so it provably cannot fill
 *                                         (violation events are capped per property), so it never drops and
 *                                         never blocks the player.
 * Producers (player, TX resmgr threads) always hold g_take.lock, so each ring has one producer at a time.
 * SPDX-License-Identifier: Apache-2.0 */
#include "sdd.h"
#include "json.h"
#include <errno.h>
#include <poll.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/socket.h>
#include <sys/utsname.h>
#include <netinet/in.h>
#include <netinet/tcp.h>

#define SIG_RING_BYTES (256u * 1024u)
#define LINE_MAX_BYTES 8192u

typedef struct { char *b; size_t cap; atomic_size_t head, tail; } ring;
static ring sig_ring, crit_ring;
static int lfd = -1;

static int ring_put(ring *r, const char *s, size_t n) {
    size_t h = atomic_load_explicit(&r->head, memory_order_relaxed);
    size_t tl = atomic_load_explicit(&r->tail, memory_order_acquire);
    if (!r->b || r->cap - (h - tl) < n) return 0;
    for (size_t i = 0, o = h % r->cap; i < n; ) {           /* at most two contiguous chunks */
        size_t c = r->cap - o < n - i ? r->cap - o : n - i;
        memcpy(r->b + o, s + i, c); i += c; o = 0;
    }
    atomic_store_explicit(&r->head, h + n, memory_order_release);
    return 1;
}
static size_t ring_get(ring *r, char *out, size_t max) {
    size_t tl = atomic_load_explicit(&r->tail, memory_order_relaxed);
    size_t h = atomic_load_explicit(&r->head, memory_order_acquire);
    size_t n = h - tl < max ? h - tl : max;
    for (size_t i = 0, o = tl % (r->cap ? r->cap : 1); i < n; ) {
        size_t c = r->cap - o < n - i ? r->cap - o : n - i;
        memcpy(out + i, r->b + o, c); i += c; o = 0;
    }
    atomic_store_explicit(&r->tail, tl + n, memory_order_release);
    return n;
}
static void ring_clear(ring *r) { atomic_store(&r->tail, atomic_load(&r->head)); }   /* consumer side only */

void sd_emit(int critical, sd_sb *sb) {
    if (sb->oom) { g_take.dropped_sig++; sd_log(SLOG2_ERROR, "event dropped: out of memory"); }
    else if (sb->n && !ring_put(critical ? &crit_ring : &sig_ring, sb->s, sb->n)) {
        g_take.dropped_sig++;
        if (critical) sd_log(SLOG2_CRITICAL, "critical event ring full (bug: ring is sized to never fill)");
    }
    sb->n = 0; sb->oom = 0; if (sb->s) sb->s[0] = 0;
}

/* ---- socket helpers ---- */
static int send_all(int fd, const char *b, size_t n) {
    while (n) {
        ssize_t k = send(fd, b, n, 0);
        if (k < 0) { if (errno == EINTR) continue; return -1; }
        b += k; n -= (size_t)k;
    }
    return 0;
}
static int send_sb(int fd, sd_sb *sb) { int rc = sb->oom ? -1 : send_all(fd, sb->s, sb->n); sd_sb_free(sb); return rc; }
static int send_err(int fd, const char *code, const char *msg) {
    sd_sb sb; sd_sb_init(&sb);
    sd_sb_printf(&sb, "{\"ok\":false,\"error\":{\"code\":\"%s\",\"msg\":", code);
    sd_sb_json_str(&sb, msg, 512); sd_sb_puts(&sb, "}}\n");
    sd_log(SLOG2_NOTICE, "bridge error %s: %s", code, msg);
    return send_sb(fd, &sb);
}
/* Drain the rings to the client: sig first, then crit, so `done` is always the last line of a take. */
static int drain(int fd) {
    static char chunk[64 * 1024];
    size_t n;
    while ((n = ring_get(&sig_ring, chunk, sizeof chunk))) if (send_all(fd, chunk, n)) return -1;
    while ((n = ring_get(&crit_ring, chunk, sizeof chunk))) if (send_all(fd, chunk, n)) return -1;
    return 0;
}
/* Read exactly n bytes, 10 s inactivity timeout. */
static int recv_exact(int fd, uint8_t *b, size_t n) {
    while (n) {
        struct pollfd p = { fd, POLLIN, 0 };
        if (poll(&p, 1, 10000) <= 0) return -1;
        ssize_t k = recv(fd, b, n, 0);
        if (k <= 0) { if (k < 0 && errno == EINTR) continue; return -1; }
        b += k; n -= (size_t)k;
    }
    return 0;
}

static int ct_equal(const char *a, const char *b) {               /* constant-time for equal lengths */
    size_t la = strlen(a), lb = strlen(b); unsigned char d = (unsigned char)(la != lb);
    for (size_t i = 0; i < la && i < lb; i++) d |= (unsigned char)(a[i] ^ b[i]);
    return d == 0;
}
static int is_hex64(const char *s) {
    if (strlen(s) != 64) return 0;
    for (; *s; s++) if (!((*s >= '0' && *s <= '9') || (*s >= 'a' && *s <= 'f'))) return 0;
    return 1;
}
static const char *state_name(int s) { return s == SD_STATE_RUNNING ? "running" : s == SD_STATE_LOADED ? "loaded" : "idle"; }

/* ---- ops ---- */
static int op_hello(int fd, const sd_jreq *q, int *authed) {
    if (!ct_equal(q->token, g_cfg.token)) { send_err(fd, "E_AUTH", "bad token"); return -1; }   /* drop the connection */
    *authed = 1;
    struct utsname u; memset(&u, 0, sizeof u); uname(&u);
    sd_sb sb; sd_sb_init(&sb);
    sd_sb_puts(&sb, "{\"ok\":true,\"server\":\"" SDD_VERSION "\",\"qnx\":"); sd_sb_json_str(&sb, u.release, sizeof u.release);
    sd_sb_puts(&sb, ",\"arch\":"); sd_sb_json_str(&sb, u.machine, sizeof u.machine);
    sd_sb_printf(&sb, ",\"cpus\":%ld,\"devices\":[", sysconf(_SC_NPROCESSORS_ONLN));
    for (int i = 0; i < g_cfg.ndev_paths; i++) { if (i) sd_sb_puts(&sb, ","); sd_sb_json_str(&sb, g_cfg.dev_paths[i], 256); }
    sd_sb_puts(&sb, "],\"suts\":[");
    for (int i = 0; i < g_cfg.nsuts; i++) { if (i) sd_sb_puts(&sb, ","); sd_sb_json_str(&sb, g_cfg.suts[i], 256); }
    sd_sb_puts(&sb, "],\"sim\":false}\n");
    sd_log(SLOG2_INFO, "client hello: %s", q->client);
    return send_sb(fd, &sb);
}

/* `load` is followed by exactly `size` raw bytes; `pre`/`npre` are bytes already buffered after the line. */
static int op_load(int fd, const sd_jreq *q, uint8_t *pre, size_t *npre) {
    if (!q->has_size || !q->size) return send_err(fd, "E_FORMAT", "load needs size");
    if (q->size > SD_REEL_MAX_BYTES) { send_err(fd, "E_SIZE", "reel exceeds 64 MiB"); return -1; }   /* cannot resync */
    if (!is_hex64(q->sha256)) { send_err(fd, "E_FORMAT", "sha256 must be 64 lowercase hex chars"); return -1; }
    size_t n = (size_t)q->size, have = *npre < n ? *npre : n;
    uint8_t *buf = malloc(n);
    if (!buf) { send_err(fd, "E_SIZE", "out of memory for reel"); return -1; }
    memcpy(buf, pre, have);
    memmove(pre, pre + have, *npre - have); *npre -= have;
    if (recv_exact(fd, buf + have, n - have)) { free(buf); return -1; }

    sd_sha256 h; uint8_t dig[32]; char hex[65];
    sd_sha256_init(&h); sd_sha256_update(&h, buf, n); sd_sha256_final(&h, dig); sd_sha256_hex(dig, hex);
    if (strcmp(hex, q->sha256)) { free(buf); return send_err(fd, "E_HASH", "sha256 mismatch"); }
    sd_reel r; int rc = sd_reel_parse(buf, n, &r);
    if (rc) { free(buf); return send_err(fd, "E_FORMAT", sd_reel_strerror(rc)); }

    pthread_mutex_lock(&g_take.lock);
    if (g_take.state == SD_STATE_RUNNING) {
        pthread_mutex_unlock(&g_take.lock);
        sd_reel_free(&r); free(buf);
        return send_err(fd, "E_BUSY", "a take is running");
    }
    if (g_take.state == SD_STATE_LOADED) { sd_reel_free(&g_take.reel); free(g_take.buf); }
    g_take.buf = buf; g_take.len = n; g_take.reel = r; g_take.state = SD_STATE_LOADED;
    pthread_mutex_unlock(&g_take.lock);

    sd_log(SLOG2_INFO, "reel loaded: %zu bytes, %u records, sha256 %s", n, r.n_records, hex);
    sd_sb sb; sd_sb_init(&sb);
    sd_sb_printf(&sb, "{\"ok\":true,\"reel\":{\"duration_ms\":%llu,\"records\":%u,\"faults\":%u,\"props\":%u,\"sha256\":\"%s\"}}\n",
                 (unsigned long long)(r.duration_ns / 1000000ull), r.n_records, r.n_faults, r.n_props, hex);
    return send_sb(fd, &sb);
}

static int op_go(int fd, const sd_jreq *q) {
    if (q->has_sut && !sd_sut_allowed(q->sut_path)) return send_err(fd, "E_SUT_NOT_ALLOWED", q->sut_path);
    sd_take *t = &g_take;
    pthread_mutex_lock(&t->lock);
    int st = t->state;
    if (st != SD_STATE_LOADED) {
        pthread_mutex_unlock(&t->lock);
        return st == SD_STATE_RUNNING ? send_err(fd, "E_BUSY", "a take is running") : send_err(fd, "E_STATE", "no reel loaded");
    }
    /* Size the never-drop ring so it cannot fill: armed + 2 stunt edges per fault + capped violations + done. */
    size_t need = 4096 + (size_t)t->reel.n_faults * 2 * 128 + (size_t)t->reel.n_props * (SD_VIOL_EV_MAX * 256 + 512);
    if (crit_ring.cap < need) {
        char *b = malloc(need);
        if (!b) { pthread_mutex_unlock(&t->lock); return send_err(fd, "E_SIZE", "out of memory for event ring"); }
        free(crit_ring.b); crit_ring.b = b; crit_ring.cap = need;
        atomic_store(&crit_ring.head, 0); atomic_store(&crit_ring.tail, 0);
    }
    ring_clear(&crit_ring); ring_clear(&sig_ring);              /* forget lines of any earlier take */
    snprintf(t->take_id, sizeof t->take_id, "%s", q->take_id[0] ? q->take_id : "take");
    t->seed = q->has_seed ? q->seed : t->reel.seed;
    t->sig_hz = q->has_rate ? q->signal_rate_hz : 50;
    t->tail_ms = q->has_tail ? q->tail_ms : 1000;
    t->lead_in_ms = q->has_lead ? q->lead_in_ms : 300;
    t->has_sut = q->has_sut;
    snprintf(t->sut_path, sizeof t->sut_path, "%s", q->sut_path);
    t->sut_nargs = q->sut_nargs;
    for (int i = 0; i < q->sut_nargs; i++) snprintf(t->sut_args[i], sizeof t->sut_args[i], "%s", q->sut_args[i]);
    t->sut_prio = q->has_prio ? q->sut_prio : 40;
    t->state = SD_STATE_RUNNING;                                /* the player picks it up; `armed` is the reply */
    pthread_mutex_unlock(&t->lock);
    sd_log(SLOG2_INFO, "go %s seed=%llu sut=%s", q->take_id, (unsigned long long)q->seed, q->has_sut ? q->sut_path : "(none)");
    sd_player_kick(SD_PC_GO);
    return 0;
}

static int op_status(int fd) {
    sd_status s; sd_take_status(&s);
    sd_sb sb; sd_sb_init(&sb);
    sd_sb_printf(&sb, "{\"ok\":true,\"state\":\"%s\",\"take_id\":", state_name((int)s.state));
    sd_sb_json_str(&sb, s.take_id, sizeof s.take_id);
    sd_sb_printf(&sb, ",\"elapsed_ms\":%llu,\"sut_pid\":%d,\"records\":{\"released\":%llu,\"dropped\":%llu,\"injected\":%llu},"
                      "\"violations\":%llu,\"rx_overrun\":%llu,\"dropped_sig_events\":%llu,\"takes\":%llu}\n",
                 (unsigned long long)s.elapsed_ms, (int)s.sut_pid, (unsigned long long)s.records_released,
                 (unsigned long long)s.records_dropped, (unsigned long long)s.records_injected, (unsigned long long)s.violations,
                 (unsigned long long)s.rx_overrun, (unsigned long long)s.dropped_sig_events, (unsigned long long)s.takes_run);
    return send_sb(fd, &sb);
}

/* Returns <0 to drop the connection. */
static int handle_line(int fd, char *line, size_t len, int *authed, uint8_t *pre, size_t *npre) {
    sd_jreq q;
    int rc = sd_json_parse_req(line, len, &q);
    if (rc) return send_err(fd, "E_FORMAT", rc == SD_J_LONG ? "field too long" : rc == SD_J_TYPE ? "bad field type" : "malformed JSON");
    if (!strcmp(q.op, "hello")) return op_hello(fd, &q, authed);
    if (!*authed) { send_err(fd, "E_AUTH", "hello with a valid token first"); return -1; }
    if (!strcmp(q.op, "load")) return op_load(fd, &q, pre, npre);
    if (!strcmp(q.op, "go")) return op_go(fd, &q);
    if (!strcmp(q.op, "status")) return op_status(fd);
    if (!strcmp(q.op, "abort")) {
        pthread_mutex_lock(&g_take.lock); int run = g_take.state == SD_STATE_RUNNING; pthread_mutex_unlock(&g_take.lock);
        sd_take_abort("bridge");
        const char *rep = run ? "{\"ok\":true,\"aborted\":true}\n" : "{\"ok\":true,\"aborted\":false}\n";
        return send_all(fd, rep, strlen(rep));
    }
    return send_err(fd, "E_FORMAT", "unknown op");
}

static void serve(int fd) {
    static uint8_t buf[LINE_MAX_BYTES];
    size_t n = 0; int authed = 0;
    for (;;) {
        pthread_mutex_lock(&g_take.lock); int running = g_take.state == SD_STATE_RUNNING; pthread_mutex_unlock(&g_take.lock);
        struct pollfd p[2] = { { fd, POLLIN, 0 }, { lfd, POLLIN, 0 } };
        /* ponytail: 5 ms polling while a take runs bounds event latency; a pulse/eventfd wakeup would be tighter */
        int pr = poll(p, 2, running ? 5 : 100);
        if (pr < 0 && errno != EINTR) return;
        if (p[1].revents & POLLIN) {                            /* single client: refuse the second one */
            int x = accept(lfd, NULL, NULL);
            if (x >= 0) { send_err(x, "E_BUSY", "another client is connected"); close(x); }
        }
        if (authed && drain(fd)) return;
        if (!(p[0].revents & (POLLIN | POLLHUP | POLLERR))) continue;
        ssize_t k = recv(fd, buf + n, sizeof buf - n, 0);
        if (k <= 0) { if (k < 0 && errno == EINTR) continue; return; }
        n += (size_t)k;
        for (;;) {
            uint8_t *nl = memchr(buf, '\n', n);
            if (!nl) break;
            size_t ll = (size_t)(nl - buf);
            char line[LINE_MAX_BYTES];
            memcpy(line, buf, ll); line[ll] = 0;
            memmove(buf, nl + 1, n - ll - 1); n -= ll + 1;
            if (ll && handle_line(fd, line, ll, &authed, buf, &n) < 0) return;
        }
        if (n == sizeof buf) { send_err(fd, "E_FORMAT", "line too long"); return; }
    }
}

static void *bridge_main(void *arg) {
    (void)arg;
    for (;;) {
        int fd = accept(lfd, NULL, NULL);
        if (fd < 0) continue;
        int one = 1; setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
        sd_log(SLOG2_INFO, "client connected");
        serve(fd);
        close(fd);
        sd_take_abort("client disconnected");                   /* nobody is listening any more */
        sd_log(SLOG2_INFO, "client disconnected");
    }
    return NULL;
}

int sd_bridge_init(void) {
    if (!(sig_ring.b = malloc(SIG_RING_BYTES))) return -1;
    sig_ring.cap = SIG_RING_BYTES;
    if ((lfd = socket(AF_INET, SOCK_STREAM, 0)) < 0) return -1;
    int one = 1; setsockopt(lfd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
    struct sockaddr_in a; memset(&a, 0, sizeof a);
    a.sin_family = AF_INET; a.sin_port = htons((uint16_t)g_cfg.port); a.sin_addr.s_addr = htonl(INADDR_ANY);
    if (bind(lfd, (struct sockaddr *)&a, sizeof a) < 0 || listen(lfd, 2) < 0) return -1;
    return 0;
}

int sd_bridge_start(void) {
    pthread_attr_t a; struct sched_param sp = { .sched_priority = 10 };
    pthread_t tid;
    pthread_attr_init(&a);
    pthread_attr_setinheritsched(&a, PTHREAD_EXPLICIT_SCHED);
    pthread_attr_setschedpolicy(&a, SCHED_RR);
    pthread_attr_setschedparam(&a, &sp);
    pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
    int e = pthread_create(&tid, &a, bridge_main, NULL);
    pthread_attr_destroy(&a);
    if (e) { errno = e; return -1; }
    pthread_setname_np(tid, "sd-bridge");
    return 0;
}
