/* Host unit test for the sdd bridge request parser (sdd/json.c). SPDX-License-Identifier: Apache-2.0 */
#include "tb.h"
#include "../sdd/json.h"

static int parse(const char *s, sd_jreq *r) { return sd_json_parse_req(s, strlen(s), r); }

int main(void) {
    sd_jreq r;
    CHECK(parse("{\"op\":\"hello\",\"token\":\"abc\\u00e9\",\"client\":\"sd/0.1\"}", &r) == SD_J_OK);
    CHECK(!strcmp(r.op, "hello") && !strcmp(r.client, "sd/0.1"));
    CHECK(!strcmp(r.token, "abc\xc3\xa9"));

    CHECK(parse(" {\"op\":\"load\",\"size\":123456,\"sha256\":\"ab\"} \r\n", &r) == SD_J_OK);
    CHECK(r.has_size && r.size == 123456 && !strcmp(r.sha256, "ab"));

    const char *go = "{\"op\":\"go\",\"take_id\":\"t_01H\",\"seed\":18446744073709551615,"
                     "\"sut\":{\"path\":\"/usr/bin/aebd\",\"args\":[\"-v\",\"x\\\"y\"],\"prio\":40,\"extra\":{\"a\":[1,2]}},"
                     "\"signal_rate_hz\":50,\"tail_ms\":1000,\"unknown\":[true,false,null,-1.5e3,{}]}";
    CHECK(parse(go, &r) == SD_J_OK);
    CHECK(r.has_seed && r.seed == UINT64_MAX);
    CHECK(r.has_sut && !strcmp(r.sut_path, "/usr/bin/aebd") && r.sut_nargs == 2 && !strcmp(r.sut_args[1], "x\"y"));
    CHECK(r.has_prio && r.sut_prio == 40 && r.has_rate && r.signal_rate_hz == 50 && r.has_tail && r.tail_ms == 1000 && !r.has_lead);
    CHECK(!strcmp(r.take_id, "t_01H"));

    CHECK(parse("{\"op\":\"go\",\"sut\":null}", &r) == SD_J_OK && !r.has_sut);
    /* type / syntax / length errors */
    CHECK(parse("{\"op\":1}", &r) == SD_J_TYPE);
    CHECK(parse("{\"seed\":-1}", &r) == SD_J_TYPE);
    CHECK(parse("{\"seed\":1.5}", &r) == SD_J_TYPE);
    CHECK(parse("{\"seed\":18446744073709551616}", &r) == SD_J_TYPE); /* u64 overflow */
    CHECK(parse("{\"op\":\"go\"", &r) == SD_J_SYNTAX);
    CHECK(parse("{\"op\":\"go\"} x", &r) == SD_J_SYNTAX);
    CHECK(parse("[1]", &r) == SD_J_SYNTAX);
    CHECK(parse("{\"a\":01}", &r) == SD_J_SYNTAX);
    CHECK(parse("{\"a\":\"\x01\"}", &r) == SD_J_SYNTAX);
    CHECK(parse("{\"op\":\"0123456789abcdefXYZ\"}", &r) == SD_J_LONG);
    CHECK(parse("{\"token\":\"a\\u0000b\"}", &r) == SD_J_TYPE);
    char deep[64]; memset(deep, '[', 40); strcpy(deep + 40, "]");
    char doc[128]; snprintf(doc, sizeof doc, "{\"x\":%s}", deep);
    CHECK(parse(doc, &r) == SD_J_SYNTAX);
    TB_DONE();
}
