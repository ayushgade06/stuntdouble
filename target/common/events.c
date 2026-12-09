/* SPDX-License-Identifier: Apache-2.0 */
#include "events.h"
#include <math.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

void sd_sb_init(sd_sb *b) { memset(b, 0, sizeof *b); }
void sd_sb_free(sd_sb *b) { free(b->s); memset(b, 0, sizeof *b); }

static int grow(sd_sb *b, size_t need) {
    if (b->oom) return 0;
    if (b->n + need + 1 <= b->cap) return 1;
    size_t nc = b->cap ? b->cap : 1024;
    while (nc < b->n + need + 1) nc *= 2;
    char *s = realloc(b->s, nc);
    if (!s) { b->oom = 1; return 0; }
    b->s = s; b->cap = nc; return 1;
}
void sd_sb_puts(sd_sb *b, const char *s) {
    size_t l = strlen(s);
    if (!grow(b, l)) return;
    memcpy(b->s + b->n, s, l + 1); b->n += l;
}
void sd_sb_printf(sd_sb *b, const char *fmt, ...) {
    va_list ap; va_start(ap, fmt);
    char tmp[256]; int l = vsnprintf(tmp, sizeof tmp, fmt, ap); va_end(ap);
    if (l < 0) return;
    if ((size_t)l < sizeof tmp) { sd_sb_puts(b, tmp); return; }
    if (!grow(b, (size_t)l)) return;
    va_start(ap, fmt); vsnprintf(b->s + b->n, (size_t)l + 1, fmt, ap); va_end(ap);
    b->n += (size_t)l;
}
void sd_sb_json_str(sd_sb *b, const char *s, size_t maxlen) {
    sd_sb_puts(b, "\"");
    for (size_t i = 0; i < maxlen && s[i]; i++) {
        unsigned char c = (unsigned char)s[i];
        if (c == '"' || c == '\\') sd_sb_printf(b, "\\%c", c);
        else if (c < 0x20) sd_sb_printf(b, "\\u%04x", c);
        else { char t[2] = { (char)c, 0 }; sd_sb_puts(b, t); }
    }
    sd_sb_puts(b, "\"");
}
void sd_sb_num(sd_sb *b, double v) {
    if (isnan(v) || isinf(v)) sd_sb_puts(b, "null");
    else sd_sb_printf(b, "%.6g", v);
}

void sd_ev_armed(sd_sb *b, uint64_t t0, const char *tb) {
    sd_sb_printf(b, "{\"ev\":\"armed\",\"t0_ns\":%llu,\"timebase\":\"%s\"}\n", (unsigned long long)t0, tb);
}
void sd_ev_stunt(sd_sb *b, unsigned idx, int on, double t_ms) {
    sd_sb_printf(b, "{\"ev\":\"stunt\",\"idx\":%u,\"state\":\"%s\",\"t_ms\":", idx, on ? "on" : "off");
    sd_sb_num(b, t_ms); sd_sb_puts(b, "}\n");
}
void sd_ev_sig(sd_sb *b, double t_ms, const sd_reel *r, const sd_oracle *o) {
    sd_sb_puts(b, "{\"ev\":\"sig\",\"t_ms\":"); sd_sb_num(b, t_ms); sd_sb_puts(b, ",\"v\":{");
    int first = 1;
    for (unsigned i = 0; i < r->n_signals; i++) {
        double v;
        if (!sd_oracle_value(o, i, &v)) continue;
        if (!first) sd_sb_puts(b, ",");
        first = 0;
        sd_sb_json_str(b, r->signals[i].name, 16); sd_sb_puts(b, ":"); sd_sb_num(b, v);
    }
    sd_sb_puts(b, "}}\n");
}
void sd_ev_tx(sd_sb *b, double t_ms, uint32_t id, uint8_t dlc, const uint8_t *d) {
    sd_sb_puts(b, "{\"ev\":\"tx\",\"t_ms\":"); sd_sb_num(b, t_ms);
    sd_sb_printf(b, ",\"id\":%u,\"data\":\"", id);
    for (unsigned i = 0; i < dlc && i < 8; i++) sd_sb_printf(b, "%02x", d[i]);
    sd_sb_puts(b, "\"}\n");
}
void sd_ev_violation(sd_sb *b, const sd_reel *r, unsigned prop, double t_ms, double latency_ms) {
    const sd_prop *q = &r->props[prop];
    sd_sb_printf(b, "{\"ev\":\"violation\",\"idx\":%u,\"prop\":", prop); sd_sb_json_str(b, q->name, 16);
    sd_sb_puts(b, ",\"t_ms\":"); sd_sb_num(b, t_ms);
    sd_sb_puts(b, ",\"detail\":{\"latency_ms\":"); if (latency_ms < 0) sd_sb_puts(b, "null"); else sd_sb_num(b, latency_ms);
    sd_sb_printf(b, ",\"within_ms\":%u,\"gap_ms\":%u}}\n", q->within_ms, q->gap_ms);
}

static const char *ptype(int t) {
    switch (t) { case SD_P_RESPONSE: return "response"; case SD_P_MAX_GAP: return "max_gap"; case SD_P_BOUND: return "bound"; default: return "never"; }
}

void sd_ev_done(sd_sb *b, const sd_reel *r, const sd_oracle *o, const sd_done_info *d) {
    sd_sb_printf(b, "{\"ev\":\"done\",\"verdict\":\"%s\",\"timebase\":\"%s\",\"props\":[", d->verdict, d->timebase);
    for (unsigned i = 0; i < r->n_props; i++) {
        const sd_prop_result *res = sd_oracle_result(o, i);
        if (i) sd_sb_puts(b, ",");
        sd_sb_printf(b, "{\"idx\":%u,\"name\":", i); sd_sb_json_str(b, r->props[i].name, 16);
        sd_sb_printf(b, ",\"type\":\"%s\",\"verdict\":\"%s\",\"vacuous\":%s,\"margin\":", ptype(r->props[i].type),
                     res->failed ? "fail" : "pass", res->vacuous ? "true" : "false");
        sd_sb_num(b, res->margin);
        sd_sb_puts(b, ",\"first_violation_ms\":"); if (res->first_violation_ms < 0) sd_sb_puts(b, "null"); else sd_sb_num(b, res->first_violation_ms);
        sd_sb_puts(b, ",\"latency_ms\":"); if (res->latency_ms < 0) sd_sb_puts(b, "null"); else sd_sb_num(b, res->latency_ms);
        sd_sb_printf(b, ",\"triggers\":%u,\"violations\":%u}", res->triggers, res->violations);
    }
    sd_sb_puts(b, "],\"lateness_us\":");
    if (d->lateness && d->lateness->n) {
        sd_stats *s = d->lateness;
        sd_sb_printf(b, "{\"p50\":%.3f,\"p99\":%.3f,\"max\":%.3f,\"n\":%llu,\"hist\":[",
                     sd_stats_quantile(s, 0.5) / 1e3, sd_stats_quantile(s, 0.99) / 1e3, s->max_ns / 1e3, (unsigned long long)s->n);
        for (int k = 0; k < SD_HIST_BUCKETS; k++) sd_sb_printf(b, "%s%llu", k ? "," : "", (unsigned long long)s->hist[k]);
        sd_sb_puts(b, "]}");
    } else sd_sb_puts(b, "null");
    sd_sb_printf(b, ",\"stream_sha256\":\"%s\",\"sut\":{\"exit\":\"%s\"},\"dropped_sig_events\":%llu,\"rx_overrun\":%llu,"
                    "\"records\":{\"released\":%llu,\"dropped\":%llu,\"injected\":%llu}}\n",
                 d->stream_sha256, d->sut_exit, (unsigned long long)d->dropped_sig_events, (unsigned long long)d->rx_overrun,
                 (unsigned long long)d->records_released, (unsigned long long)d->records_dropped, (unsigned long long)d->records_injected);
}

const char *sd_verdict_from_oracle(const sd_reel *r, const sd_oracle *o) {
    for (unsigned i = 0; i < r->n_props; i++) if (sd_oracle_result(o, i)->failed) return "fail";
    return "pass";
}
