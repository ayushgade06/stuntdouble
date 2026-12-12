# Stunt Board UI: design notes

The UI is a dark engineering workbench for one job: show what was broken, how,
by whom it was decided, and how to reproduce it. It stays honest about where
every number came from.

## Direction

- **Graphite base, signal colours with fixed meanings.**
  - Amber `#f5a524` is a stunt (an injected fault), always hatched.
  - Cyan `#5cc8e8` is what the SUT reads or sends.
  - Dashed grey is ground truth, which the SUT never sees.
  - Green is PASS. Red is CUT! (a violated requirement). Magenta is a crash.
  - Violet `#a78bfa` is reserved for the AI Stunt Coordinator.
- **Three authorities, always labelled.** The AI only *proposes* (violet). The
  oracle *decides* verdicts. ddmin *minimises*. The campaign workbench, the
  turn cards, the event stream and the architecture diagram all carry those
  labels, so a reader can never confuse an AI sentence with a verdict.
- **One loud element.** The rubber-stamp "CUT!" (Barlow Condensed, the only
  use of that face). Everything else is set in IBM Plex Sans and Plex Mono.
- **Simulation is never hidden.** Every sim take, campaign, Cut and the
  benchmark carries "SIM · virtual time" and a note saying it is not QNX
  hardware. The replay build adds a read-only notice. In replay, every
  mutating action is a disabled `ActionButton` that explains why.

## Data honesty

- Every figure comes from the API, or from repo documents imported at build
  time:
  - the benchmark from `docs/demo/bench.md`
  - the codelab from `docs/codelab/fake-a-sensor.md`
  - the QNX map and status from `README.md`

  Nothing is retyped.
- "Replayed against each build" is derived from the recorded manual takes of
  each Cut's scene.
- 64-bit take seeds are parsed as strings (`parseJson` in `derive.ts`), so the
  copied `sd take run … --seed` command reproduces the exact take.
- The architecture diagram marks the QNX daemon, its resource managers and the
  SUT mains as written but not yet compiled on QNX, mirroring the README.

## Libraries

| Adopted | Why |
|---|---|
| `radix-ui` | Accessible Dialog, Tooltip and Tabs primitives (the layer shadcn/ui builds on) without adopting Tailwind |
| `cmdk` | Ctrl/Cmd+K command menu over scenes, campaigns, Cuts and takes |
| CodeMirror 6 (`@codemirror/*`) | YAML scene editor with line jumps; about a tenth the size of Monaco |
| uPlot (kept) | Synchronised telemetry lanes; added drag-to-zoom, double-click reset and a fault overlay |

Considered and not used:

- **Tailwind/shadcn styling:** the existing CSS-token system already covered it.
- **React Flow:** the architecture diagram is one static SVG.
- **ECharts:** uPlot and small SVGs are enough.
- **Monaco:** too heavy.
- **Motion:** CSS covers the one ladder reveal and the page entrance.
- **TanStack Table:** `useSort` and `usePage` take about 40 lines.

## Map

| Screen | Route |
|---|---|
| Overview | `#/` |
| Scenes, scene editor | `#/scenes[/id]` |
| Campaigns, call sheet, live workbench, report | `#/campaigns[/new\|/id\|/id/report]` |
| Takes explorer, take detail | `#/takes[/id]` |
| The Cuts, one Cut | `#/cuts[/campaign/finding]` |
| Benchmark | `#/bench` |
| Architecture | `#/architecture` |
| Codelab | `#/codelab[/step]` |
| Targets | `#/targets` |

## Checks

- `npm test`: pure-logic self-check (stunt CLI, take command, benchmark and
  codelab parsers, seed precision).
- `npm run build` and `npm run build:replay`: type-check and bundle.
- Visual QA used Playwright against both the replay build and a live host
  (`sd serve` on a copy of a recorded `SD_HOME`):
  - every route at 1440, 1280, 1024, 768 and 390 px
  - console errors and horizontal overflow
  - interactions: command menu, take filters, sorting, pagination, the take
    sheet, drag-zoom, tabs, copy, codelab progress, the event-stream filter,
    mobile navigation, live validation and a live baseline take
