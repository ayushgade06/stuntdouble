# Host REST + SSE API (localhost)

Served by `sd serve` (FastAPI, default `http://127.0.0.1:8357`). All bodies are JSON. Errors are
`{"error": {"code": "...", "msg": "...", "hint": "..."}}` with HTTP 400 (bad request / `E_NO_API_KEY`),
404, 409 (`E_BUSY`), 422 (validation), 502 (target unreachable).

## Health
`GET /api/health` → `{version, anthropic_key: bool, default_model, sim_lib: bool}`

## Targets
- `GET /api/targets` → `[Target]`
- `POST /api/targets` `{name, host, port, token}` → 201 `Target`
- `POST /api/targets/{id}/ping` → `{ok: true, rtt_ms, hello}` or 502 error
- `DELETE /api/targets/{id}` → 204

`Target = {id, name, host, port, kind: "qnx"|"sim"|null, status: "online"|"offline"|"unknown", qnx, arch, cpus, rtt_ms, last_seen, devices: [str], suts: [str]}`

`kind: "sim"` is the host simulator (virtual time, not QNX). The UI must label it clearly.

## Scenes
- `GET /api/scenes` → `[SceneSummary]`
- `GET /api/scenes/{id}` → `SceneSummary & {yaml}`
- `PUT /api/scenes/{id}` `{yaml}` → 200 `SceneSummary` or 422 `{errors}`
- `POST /api/scenes/validate` `{yaml}` → `{ok, errors: [{path, msg}], summary}`

`SceneSummary = {id, name, path, duration_ms, description, source: "physics-generated"|"recorded", channels: [{name, kind}], signals: [str], props: [{name, type, text}], sut: {path, prio}, stunts: [Stunt], search_space}`

## Takes
- `GET /api/takes?campaign_id=&scene_id=&limit=` → `[Take]` (newest first)
- `POST /api/takes` `{scene_id, target_id, stunts?, seed?, sut?}` → 202 `{take_id}`
- `GET /api/takes/{id}` → `Take`
- `GET /api/takes/{id}/events` → SSE (`armed`, `stunt`, `sig`, `tx`, `violation`, `done`, then `take_done {take}`; replayed from the log if finished)
- `GET /api/takes/{id}/series?signals=a,b` → `{t_ms: [num], signals: {name: [num|null]}, stunts: [{idx, type, label, start_ms, end_ms}], violations: [{prop, t_ms}], duration_ms}`

```
Take = {id, campaign_id, scene_id, scene_name, target_id, purpose: "baseline"|"search"|"minimize"|"verify"|"manual",
        index, stunts: [Stunt], seed, sut, hypothesis,
        verdict: "pass"|"fail"|"crash"|"invalid"|"error"|null (running),
        props: [{name, type, verdict, margin, margin_unit, first_violation_ms, latency_ms, vacuous, triggers, violations}],
        stats: {timebase: "virtual"|"monotonic", lateness_us: {p50, p99, max, n, hist}|null, stream_sha256, sut_exit,
                records: {released, dropped, injected}, rx_overrun, dropped_sig_events},
        started_at, duration_ms, error}
Stunt = {type: "drop"|"stuck"|"noise"|"bias"|"delay"|"bitflip"|"flood"|"skew", channel, can_id?, start_ms, duration_ms,
         p?, sigma?, offset?, drift?, delay_ms?, jitter_ms?, k?, rate_hz?, pattern?, skew_ms?, axes?, signal?}
```

## Campaigns
- `GET /api/campaigns` → `[CampaignSummary]`
- `POST /api/campaigns` `{scene_id, target_id, strategy: "agent"|"random", budget, seed, model?, sut?}` → 202 `{campaign_id}`
  (400 `E_NO_API_KEY` with hint to use `random`; 409 `E_BUSY`; 502 unreachable)
- `GET /api/campaigns/{id}` → `CampaignSummary & {takes: [Take], findings: [Finding], error}`
- `GET /api/campaigns/{id}/events` → SSE; late subscribers get past events replayed first
- `POST /api/campaigns/{id}/stop` → 202
- `GET /api/campaigns/{id}/report?format=md|json|junit` → file
- `GET /api/findings/{id}/scene.yaml` → text (The Cut)

```
CampaignSummary = {id, scene_id, scene_name, target_id, target_name, target_kind, strategy, budget, seed, model, sut,
                   status: "running"|"finished"|"stopped"|"error", started_at, finished_at, n_takes, n_failures, n_findings,
                   summary: {takes, failures, findings, takes_to_first_failure}|null}
Finding = {id, campaign_id, prop, original_take, original_stunts: [Stunt], minimal_stunts: [Stunt], repro_k, repro_n,
           cut_path, cut_yaml, cut_cli, mechanism, minimize_steps: [{phase, n_stunts, stunts, take_id, verdict}]}
```

Campaign SSE events (`event:` name, `data:` JSON):
| event | data |
|---|---|
| `take_started` | `{take_id, index, purpose, stunts, hypothesis}` |
| `take_done` | `{take}` |
| `hypothesis` | `{index, text}` (agent states its hypothesis before a take) |
| `agent_note` | `{text}` (agent reasoning between takes) |
| `minimize_step` | `{phase: "ddmin"|"shrink"|"verify", n_stunts, stunts, take_id, verdict, k?, n?}` |
| `cut_ready` | `{finding}` |
| `finished` | `{status, summary}` |
| `error` | `{message}` |
