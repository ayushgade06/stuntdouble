# Screenshot checklist (Devpost gallery, 3:2, ≥ 1600 px wide)

Automated screenshots could not be captured in this environment (the browser automation could read the page but
not render screenshots), so these need a human. Start `cd host && uv run sd serve --pace 4`, open
http://127.0.0.1:8357.

1. [ ] **Campaign screen mid-run**: slate, "Closing in" margin chart dipping below zero, film strip, Coordinator drawer with hypotheses.
2. [ ] **CUT! banner** at the moment of the first failure.
3. [ ] **The Cut card**: 10/10, the minimal stunt sentence, Copy CLI.
4. [ ] **Take timeline**: hazard-striped stunt band over the radar lane, truth (dashed) vs sensed (solid), violation flag.
5. [ ] **Report screen** (or `docs/demo/agent-report.md` rendered on GitHub).
6. [ ] **Terminal**: `sd campaign run … --strategy agent` output (`docs/demo/agent-campaign.txt`).
7. [ ] **QNX target terminal** (`pidin`, `ls /dev/stuntdouble`) and **System Profiler / traceprinter** with STUNTDOUBLE events — only once run on a real target.
8. [ ] **Evidence map** table from `docs/QNX_EVIDENCE.md`.

Tip: every screen except "start a campaign" can also be captured from the web replay at https://stuntdouble-one.vercel.app (it shows a RECORDED REPLAY banner; crop it or use the local UI for clean shots).
