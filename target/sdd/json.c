/* SPDX-License-Identifier: Apache-2.0 */
#include "json.h"
#include <stdlib.h>
#include <string.h>

/* Where a parsed value goes. K_SKIP values are validated and discarded. */
enum { K_SKIP, K_OP, K_TOKEN, K_CLIENT, K_SHA, K_TAKE, K_SIZE, K_SEED, K_SUT, K_RATE, K_TAIL, K_LEAD,
       K_SUTPATH, K_SUTARGS, K_SUTPRIO, K_ARG };

typedef struct { const char *s, *e; int depth; sd_jreq *r; } P;

static void ws(P *p) { while (p->s < p->e && (*p->s == ' ' || *p->s == '\t' || *p->s == '\n' || *p->s == '\r')) p->s++; }
static int lit(P *p, const char *w) {
    size_t n = strlen(w);
    if ((size_t)(p->e - p->s) < n || memcmp(p->s, w, n)) return SD_J_SYNTAX;
    p->s += n; return SD_J_OK;
}
static int hexv(char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1; }

/* Parse a string; out == NULL skips it. Strings longer than cap-1 bytes give SD_J_LONG (never truncated). */
static int str(P *p, char *out, size_t cap) {
    size_t n = 0; int rc = SD_J_OK;
    if (p->s >= p->e || *p->s != '"') return SD_J_SYNTAX;
    p->s++;
    while (p->s < p->e && *p->s != '"') {
        unsigned char c = (unsigned char)*p->s++;
        char buf[4]; size_t bl = 1; buf[0] = (char)c;
        if (c < 0x20) return SD_J_SYNTAX;
        if (c == '\\') {
            if (p->s >= p->e) return SD_J_SYNTAX;
            char x = *p->s++;
            switch (x) {
            case '"': case '\\': case '/': buf[0] = x; break;
            case 'b': buf[0] = '\b'; break; case 'f': buf[0] = '\f'; break; case 'n': buf[0] = '\n'; break;
            case 'r': buf[0] = '\r'; break; case 't': buf[0] = '\t'; break;
            case 'u': {
                if (p->e - p->s < 4) return SD_J_SYNTAX;
                unsigned u = 0;
                for (int i = 0; i < 4; i++) { int h = hexv(p->s[i]); if (h < 0) return SD_J_SYNTAX; u = u << 4 | (unsigned)h; }
                p->s += 4;
                if (u == 0) return SD_J_TYPE; /* embedded NUL would silently truncate a C string */
                /* BMP code point to UTF-8 (surrogate pairs are passed through as two 3-byte sequences) */
                if (u < 0x80) buf[0] = (char)u;
                else if (u < 0x800) { buf[0] = (char)(0xC0 | u >> 6); buf[1] = (char)(0x80 | (u & 0x3F)); bl = 2; }
                else { buf[0] = (char)(0xE0 | u >> 12); buf[1] = (char)(0x80 | (u >> 6 & 0x3F)); buf[2] = (char)(0x80 | (u & 0x3F)); bl = 3; }
                break;
            }
            default: return SD_J_SYNTAX;
            }
        }
        if (out) {
            if (n + bl >= cap) rc = SD_J_LONG;
            else { memcpy(out + n, buf, bl); n += bl; }
        }
    }
    if (p->s >= p->e) return SD_J_SYNTAX;
    p->s++;
    if (out && cap) out[rc ? 0 : n] = 0;
    return rc;
}

/* JSON number. *is_uint is set when it is a plain non-negative integer that fits in u64. */
static int num(P *p, uint64_t *u, int *is_uint) {
    const char *b = p->s; int integral = 1;
    if (p->s < p->e && *p->s == '-') { p->s++; integral = 0; }
    if (p->s >= p->e || *p->s < '0' || *p->s > '9') return SD_J_SYNTAX;
    if (*p->s == '0') p->s++; else while (p->s < p->e && *p->s >= '0' && *p->s <= '9') p->s++;
    if (p->s < p->e && *p->s == '.') {
        integral = 0; p->s++;
        if (p->s >= p->e || *p->s < '0' || *p->s > '9') return SD_J_SYNTAX;
        while (p->s < p->e && *p->s >= '0' && *p->s <= '9') p->s++;
    }
    if (p->s < p->e && (*p->s == 'e' || *p->s == 'E')) {
        integral = 0; p->s++;
        if (p->s < p->e && (*p->s == '+' || *p->s == '-')) p->s++;
        if (p->s >= p->e || *p->s < '0' || *p->s > '9') return SD_J_SYNTAX;
        while (p->s < p->e && *p->s >= '0' && *p->s <= '9') p->s++;
    }
    *u = 0; *is_uint = integral;
    for (const char *q = b; integral && q < p->s; q++) {
        uint64_t d = (uint64_t)(*q - '0');
        if (*u > (UINT64_MAX - d) / 10) { *is_uint = 0; break; }
        *u = *u * 10 + d;
    }
    return SD_J_OK;
}

static int value(P *p, int key);

static int key_of(const char *k, int level) {
    static const struct { const char *n; int k; } top[] = {
        { "op", K_OP }, { "token", K_TOKEN }, { "client", K_CLIENT }, { "sha256", K_SHA }, { "take_id", K_TAKE },
        { "size", K_SIZE }, { "seed", K_SEED }, { "sut", K_SUT }, { "signal_rate_hz", K_RATE },
        { "tail_ms", K_TAIL }, { "lead_in_ms", K_LEAD } };
    static const struct { const char *n; int k; } sut[] = { { "path", K_SUTPATH }, { "args", K_SUTARGS }, { "prio", K_SUTPRIO } };
    if (level == 0) { for (size_t i = 0; i < sizeof top / sizeof top[0]; i++) if (!strcmp(k, top[i].n)) return top[i].k; }
    else if (level == 1) { for (size_t i = 0; i < sizeof sut / sizeof sut[0]; i++) if (!strcmp(k, sut[i].n)) return sut[i].k; }
    return K_SKIP;
}

static int object(P *p, int level) {
    int rc;
    p->s++; ws(p);
    if (p->s < p->e && *p->s == '}') { p->s++; return SD_J_OK; }
    for (;;) {
        char k[32];
        ws(p);
        rc = str(p, k, sizeof k);
        if (rc == SD_J_LONG) k[0] = 0; /* unknown long key: skip its value */
        else if (rc) return rc;
        ws(p);
        if (p->s >= p->e || *p->s != ':') return SD_J_SYNTAX;
        p->s++; ws(p);
        if ((rc = value(p, level <= 1 ? key_of(k, level) : K_SKIP))) return rc;
        ws(p);
        if (p->s < p->e && *p->s == ',') { p->s++; continue; }
        if (p->s < p->e && *p->s == '}') { p->s++; return SD_J_OK; }
        return SD_J_SYNTAX;
    }
}

static int array(P *p, int key) {
    int rc;
    p->s++; ws(p);
    if (p->s < p->e && *p->s == ']') { p->s++; return SD_J_OK; }
    for (;;) {
        ws(p);
        if ((rc = value(p, key == K_SUTARGS ? K_ARG : K_SKIP))) return rc;
        ws(p);
        if (p->s < p->e && *p->s == ',') { p->s++; continue; }
        if (p->s < p->e && *p->s == ']') { p->s++; return SD_J_OK; }
        return SD_J_SYNTAX;
    }
}

static char *str_dest(sd_jreq *r, int key, size_t *cap) {
    switch (key) {
    case K_OP: *cap = sizeof r->op; return r->op;
    case K_TOKEN: *cap = sizeof r->token; return r->token;
    case K_CLIENT: *cap = sizeof r->client; return r->client;
    case K_SHA: *cap = sizeof r->sha256; return r->sha256;
    case K_TAKE: *cap = sizeof r->take_id; return r->take_id;
    case K_SUTPATH: *cap = sizeof r->sut_path; return r->sut_path;
    case K_ARG:
        if (r->sut_nargs >= SD_J_MAXARGS) return NULL;
        *cap = sizeof r->sut_args[0]; return r->sut_args[r->sut_nargs];
    default: return NULL;
    }
}

static int value(P *p, int key) {
    sd_jreq *r = p->r; int rc;
    if (p->s >= p->e) return SD_J_SYNTAX;
    if (++p->depth > 16) return SD_J_SYNTAX;
    switch (*p->s) {
    case '{':
        if (key == K_SUT) { r->has_sut = 1; rc = object(p, 1); }
        else if (key == K_SKIP) rc = object(p, 2);
        else rc = SD_J_TYPE;
        break;
    case '[':
        rc = (key == K_SKIP || key == K_SUTARGS) ? array(p, key) : SD_J_TYPE;
        break;
    case '"': {
        size_t cap = 0; char *d = str_dest(r, key, &cap);
        if (key == K_ARG && !d) { rc = SD_J_LONG; break; }  /* too many args */
        if (!d && key != K_SKIP) { rc = SD_J_TYPE; break; }
        rc = str(p, d, cap);
        if (!rc && key == K_ARG) r->sut_nargs++;
        break;
    }
    case 't': rc = key == K_SKIP ? lit(p, "true") : SD_J_TYPE; break;
    case 'f': rc = key == K_SKIP ? lit(p, "false") : SD_J_TYPE; break;
    case 'n': /* null means "absent" for every field */
        rc = lit(p, "null");
        if (!rc && key == K_SUT) r->has_sut = 0;
        break;
    default: {
        uint64_t u; int is_u;
        if ((rc = num(p, &u, &is_u))) break;
        if (key == K_SKIP) break;
        if (!is_u) { rc = SD_J_TYPE; break; }
        switch (key) {
        case K_SIZE: r->has_size = 1; r->size = u; break;
        case K_SEED: r->has_seed = 1; r->seed = u; break;
        case K_SUTPRIO: if (u > 255) rc = SD_J_TYPE; else { r->has_prio = 1; r->sut_prio = (int)u; } break;
        case K_RATE: if (u > 100000) rc = SD_J_TYPE; else { r->has_rate = 1; r->signal_rate_hz = (unsigned)u; } break;
        case K_TAIL: if (u > 600000) rc = SD_J_TYPE; else { r->has_tail = 1; r->tail_ms = (unsigned)u; } break;
        case K_LEAD: if (u > 60000) rc = SD_J_TYPE; else { r->has_lead = 1; r->lead_in_ms = (unsigned)u; } break;
        default: rc = SD_J_TYPE;
        }
    }
    }
    p->depth--;
    return rc;
}

int sd_json_parse_req(const char *s, size_t len, sd_jreq *out) {
    P p = { s, s + len, 0, out };
    memset(out, 0, sizeof *out);
    ws(&p);
    if (p.s >= p.e || *p.s != '{') return SD_J_SYNTAX;
    int rc = object(&p, 0);
    if (rc) return rc;
    ws(&p);
    return p.s == p.e ? SD_J_OK : SD_J_SYNTAX;
}
