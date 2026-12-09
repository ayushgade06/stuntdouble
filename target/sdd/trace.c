/* Observability: slog2 buffer set "stuntdouble" (read with `slog2info -b stuntdouble`) and kernel trace user
 * events (TraceEvent _NTO_TRACE_INSERTUSRSTREVENT; capture with tracelogger, view with traceprinter or the
 * System Profiler). Inserting user events needs no PROCMGR_AID_TRACE ability.
 * SPDX-License-Identifier: Apache-2.0 */
#include "sdd.h"
#include <stdarg.h>
#include <stdio.h>
#include <string.h>
#include <sys/trace.h>

static slog2_buffer_t logbuf;
static int log_ok, log_stderr;

int sd_log_init(int verbose) {
    slog2_buffer_set_config_t cfg;
    memset(&cfg, 0, sizeof cfg);
    cfg.buffer_set_name = "stuntdouble";
    cfg.num_buffers = 1;
    cfg.verbosity_level = verbose ? SLOG2_DEBUG1 : SLOG2_INFO;
    cfg.buffer_config[0].buffer_name = "sdd";
    cfg.buffer_config[0].num_pages = 8;
    log_stderr = verbose;
    log_ok = slog2_register(&cfg, &logbuf, 0) == 0;
    return log_ok ? 0 : -1;
}

void sd_log(int severity, const char *fmt, ...) {
    char s[512];
    va_list ap; va_start(ap, fmt); vsnprintf(s, sizeof s, fmt, ap); va_end(ap);
    if (log_ok) slog2c(logbuf, 0, (uint8_t)severity, s);
    if (log_stderr || !log_ok) fprintf(stderr, "sdd: %s\n", s);
}

/* User string event; code is SD_TR_* (take start/end, stunt on/off, violation). The string starts with
 * "STUNTDOUBLE " so traceprinter output is easy to grep. */
void sd_trace(int code, const char *fmt, ...) {
    char s[200];
    int k = snprintf(s, sizeof s, "STUNTDOUBLE ");
    va_list ap; va_start(ap, fmt); vsnprintf(s + k, sizeof s - (size_t)k, fmt, ap); va_end(ap);
    TraceEvent(_NTO_TRACE_INSERTUSRSTREVENT, _NTO_TRACE_USERFIRST + code, s);
}
