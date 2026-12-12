import { useMemo, useState, type KeyboardEvent } from 'react'
import { Check, CircleDashed } from 'lucide-react'
import readme from '../../../README.md?raw'
import { href } from '../router'
import { Markdown } from '../components/Markdown'
import { Authority, PageHead, Term } from '../components/ui'

type Status = 'tested' | 'written'
interface Node { id: string; x: number; y: number; w?: number; title: string; sub: string; zone: 'host' | 'target' | 'sim'; status: Status; who?: 'ai' | 'oracle' | 'ddmin'; files: string; body: string }

// Positions are in the SVG's own units (viewBox 1120×560). Status mirrors the README's Status table.
const NODES: Node[] = [
  { id: 'data', x: 30, y: 60, title: 'Recorded data', sub: 'physics, candump, CSV', zone: 'host', status: 'tested', files: 'host/stuntdouble/gen/, importers.py', body: 'Physics generators produce a drive or a tilt with hidden ground truth; importers turn candump logs and IMU CSVs into records.' },
  { id: 'scene', x: 220, y: 60, title: 'Scene', sub: 'YAML, validated', zone: 'host', status: 'tested', files: 'host/stuntdouble/scene.py', body: 'Channels, signal codecs, the SUT, requirement properties and the fault search space. Validation errors carry a field path.' },
  { id: 'reel', x: 410, y: 60, title: 'Reel', sub: 'compiled binary', zone: 'host', status: 'tested', files: 'host/stuntdouble/reel.py, docs/REEL_FORMAT.md', body: 'Time-ordered records plus stunts and properties. Truth records ride along but never reach the SUT. A golden reel is shared between the Python and C tests.' },
  { id: 'coord', x: 30, y: 210, title: 'Stunt Coordinator', sub: 'Claude, bounded', zone: 'host', status: 'tested', who: 'ai', files: 'host/stuntdouble/agent.py, agent_prompt.md', body: 'Reads the scene summary and the SUT specification (never its source), states a hypothesis per take and proposes stunts through four tools: run_take, get_window, list_stunt_types, finish. Capped by budget, 40 turns and a token ceiling. It never decides a verdict.' },
  { id: 'engine', x: 220, y: 210, title: 'Campaign engine', sub: 'baseline, search', zone: 'host', status: 'tested', files: 'host/stuntdouble/campaign.py, core.py', body: 'Runs the baseline, spends the search budget (agent or seeded random), deduplicates failures, and hands each new one to the minimiser. Every take is stored in SQLite with its event log.' },
  { id: 'bridge', x: 410, y: 210, title: 'Bridge client', sub: 'JSON lines, TCP', zone: 'host', status: 'tested', files: 'host/stuntdouble/bridge.py, docs/PROTOCOL.md', body: 'Uploads the reel (size + SHA-256), sends go, and streams events back. Token-authenticated. The simulator speaks the same protocol.' },
  { id: 'ddmin', x: 220, y: 360, title: 'ddmin + verify ×10', sub: 'deterministic', zone: 'host', status: 'tested', who: 'ddmin', files: 'host/stuntdouble/ddmin.py', body: "Zeller's ddmin over the stunt set, then per-stunt binary search on start, end and magnitude (≤ 8 takes per parameter). Every step is a real take. The minimal scenario then runs 10× with the same seed." },
  { id: 'cut', x: 30, y: 360, title: 'The Cut', sub: 'scene YAML + cmd', zone: 'host', status: 'tested', files: 'host/stuntdouble/report.py, ~/cuts/', body: 'The smallest failing scenario, written as a scene file you can commit as a regression test, with the exact replay command and its repro count.' },
  { id: 'sdd', x: 640, y: 60, title: 'sdd daemon', sub: 'player + faults', zone: 'target', status: 'written', files: 'target/sdd/, target/common/faults.c', body: 'Releases records on absolute timer pulses from a SCHED_FIFO thread, runs the fault engine on each record, and measures release lateness with ClockCycles(). The shared C core is tested; the QNX daemon is written against the 8.0 docs but not yet compiled on QNX.' },
  { id: 'dev', x: 640, y: 210, title: 'Resource managers', sub: '/dev/stuntdouble/*', zone: 'target', status: 'written', files: 'target/sdd/dev_ring.c, dev_can.c, dev_imu.c, dev_ctl.c', body: 'Ordinary device paths. Deferred replies block readers until data is due; io_notify supports select(); devctl is the control surface. The server threads inherit the SUT’s priority through message passing.' },
  { id: 'sut', x: 880, y: 210, title: 'Unmodified SUT', sub: 'aebd, SCHED_FIFO 40', zone: 'target', status: 'written', files: 'target/examples/aebd/, tiltalarm/', body: 'Your application binary, spawned from an allowlist. It opens the same paths and blocks in the same read()/select() as in the vehicle. The shared *_logic.c runs in the simulator today; the QNX mains are written, not yet built.' },
  { id: 'oracle', x: 880, y: 360, title: 'Oracle', sub: 'reqs vs ground truth', zone: 'target', status: 'tested', who: 'oracle', files: 'target/common/props.c', body: 'Evaluates response, max_gap, bound and never properties over truth signals and SUT outputs, with margin and latency. C unit tests cover it, and the simulator runs this exact code.' },
  { id: 'verdict', x: 640, y: 360, title: 'Verdict events', sub: 'PASS / CUT! per prop', zone: 'target', status: 'tested', who: 'oracle', files: 'target/common/events.c', body: 'armed, stunt on/off, sig samples, tx, violation and done (with per-property verdicts, stream hash and stats) as JSON lines back to the host.' },
  { id: 'sim', x: 640, y: 470, w: 400, title: 'Simulated target (host, virtual time)', sub: 'same protocol, same C core: every published result so far', zone: 'sim', status: 'tested', files: 'host/stuntdouble/simtarget.py, target/common/sim.c', body: 'Runs the same fault engine, oracle and SUT logic as the daemon through the same bridge protocol, in virtual time. It demonstrates the search; it makes no real-time claims.' },
]

const EDGES: { d: string; label?: string; lx?: number; ly?: number; dashed?: boolean; ai?: boolean; both?: boolean }[] = [
  { d: 'M190 91 H220' }, { d: 'M380 91 H410' },
  { d: 'M490 122 V210', label: 'reel', lx: 498, ly: 170 },
  { d: 'M380 241 H410', both: true },
  { d: 'M190 241 H220', both: true, ai: true, label: 'proposes · reads results', lx: 120, ly: 296 },
  { d: 'M570 230 H605 V91 H640', label: 'reel + go · TCP 7357', lx: 612, ly: 160 },
  { d: 'M720 122 V210' },
  { d: 'M800 241 H880', both: true, label: 'read() / select()', lx: 806, ly: 232 },
  { d: 'M960 272 V360', label: 'TX frames', lx: 968, ly: 320 },
  { d: 'M800 80 H1080 V391 H1040', label: 'truth records', lx: 990, ly: 72 },
  { d: 'M880 391 H800' },
  { d: 'M640 391 H590 V255 H570', label: 'events', lx: 548, ly: 330 },
  { d: 'M300 272 V360', label: 'new failure', lx: 308, ly: 320 },
  { d: 'M220 391 H190' },
  { d: 'M490 272 V501 H640', dashed: true, label: 'same protocol', lx: 500, ly: 492 },
]

const LIFECYCLE = [
  { t: 'Scene', d: 'Describe the world in YAML.', to: ['scenes'] },
  { t: 'Reel', d: 'Compile it; upload to the target.', to: ['scenes'] },
  { t: 'Campaign', d: 'Spend a budget searching.', to: ['campaigns'] },
  { t: 'Stunts', d: 'Inject faults below the SUT.', to: ['takes'] },
  { t: 'Takes', d: 'Replay; the oracle judges.', to: ['takes'] },
  { t: 'Failure', d: 'A requirement breaks: CUT!', to: ['takes'] },
  { t: 'Minimisation', d: 'ddmin shrinks it, verifies ×10.', to: ['cuts'] },
  { t: 'The Cut', d: 'A regression test you can commit.', to: ['cuts'] },
] as const

const section = (md: string, heading: string) => {
  const start = md.indexOf(`## ${heading}`)
  if (start < 0) return ''
  const rest = md.slice(start).split('\n').slice(1).join('\n')
  const end = rest.search(/\n## /)
  return end < 0 ? rest : rest.slice(0, end)
}

export function ArchitectureScreen() {
  const [sel, setSel] = useState('engine')
  const node = NODES.find((n) => n.id === sel)!
  const qnx = useMemo(() => section(readme, 'How it uses QNX'), [])
  const status = useMemo(() => section(readme, 'Status (read this)'), [])
  const key = (id: string) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(id) } }

  return (
    <div className="page page-wide">
      <PageHead crumbs={[['Learn'], ['Architecture']]} title="How StuntDouble works"
        lede={<>The application and the OS stay real; only the world is faked. Faults are injected in the resource manager, below the application, so the <Term k="sut">SUT</Term> needs no test hooks. Select a component to see what it does and where it lives.</>} />

      <div className="arch-grid">
        <section className="panel arch-canvas" aria-label="Architecture diagram">
          <svg viewBox="0 0 1120 560" role="group" aria-label="Data flow from recorded data to The Cut">
            <defs>
              <marker id="ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 z" fill="var(--line-3)" /></marker>
              <marker id="ah-ai" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L8 4 L0 8 z" fill="var(--ai)" /></marker>
            </defs>
            <rect x="10" y="20" width="575" height="420" rx="14" className="zone" />
            <text x="26" y="44" className="zone-label">Host · Linux, Windows or macOS · Python</text>
            <rect x="615" y="20" width="495" height="420" rx="14" className="zone zone-target" />
            <text x="631" y="44" className="zone-label">QNX 8.0 target · QEMU x86_64 or Raspberry Pi 5</text>
            {EDGES.map((e, i) => (
              <g key={i}>
                <path d={e.d} className={`edge ${e.dashed ? 'edge-dashed' : ''} ${e.ai ? 'edge-ai' : ''}`} markerEnd={`url(#${e.ai ? 'ah-ai' : 'ah'})`} markerStart={e.both ? `url(#${e.ai ? 'ah-ai' : 'ah'})` : undefined} />
                {e.label && <text x={e.lx} y={e.ly} className={`edge-label ${e.ai ? 'edge-label-ai' : ''}`}>{e.label}</text>}
              </g>
            ))}
            {NODES.map((n) => (
              <g key={n.id} className={`node node-${n.zone} ${n.status === 'written' ? 'node-written' : ''} ${n.who ? `node-${n.who}` : ''} ${sel === n.id ? 'node-sel' : ''}`}
                transform={`translate(${n.x} ${n.y})`} role="button" tabIndex={0} aria-pressed={sel === n.id} aria-label={`${n.title}: ${n.sub}`}
                onClick={() => setSel(n.id)} onKeyDown={key(n.id)}>
                <rect width={n.w ?? 160} height="62" rx="8" />
                <text x="12" y="26" className="node-title">{n.title}</text>
                <text x="12" y="45" className="node-sub">{n.sub}</text>
                {n.status === 'written' && <text x={n.w ?? 160} y="-5" textAnchor="end" className="node-flag">not yet on QNX</text>}
              </g>
            ))}
          </svg>
          <div className="arch-key xs">
            <span><i className="k-solid" />implemented and tested</span>
            <span><i className="k-dashed" />builds with QNX SDP 8.0 qcc, not yet run on QNX</span>
            <span><i className="k-ai" />AI: proposes only</span>
          </div>
        </section>

        <aside className="panel arch-detail" aria-live="polite">
          <div className="panel-body stack" style={{ gap: 12 }}>
            <div className="row wrap" style={{ gap: 8 }}>
              {node.status === 'tested'
                ? <span className="tag tag-pass"><Check aria-hidden />Implemented and tested</span>
                : <span className="tag tag-sim"><CircleDashed aria-hidden />Written, not yet run on QNX</span>}
              {node.who && <Authority who={node.who} />}
            </div>
            <h2 className="t-h2">{node.title}</h2>
            <p className="muted small" style={{ lineHeight: 1.6 }}>{node.body}</p>
            <div><div className="label">Where it lives</div><code className="xs">{node.files}</code></div>
            <div className="arch-list">
              {NODES.map((n) => (
                <button key={n.id} className={sel === n.id ? 'on' : ''} onClick={() => setSel(n.id)}>
                  {n.status === 'tested' ? <Check aria-hidden className="c-pass" /> : <CircleDashed aria-hidden className="c-amber" />}{n.title}
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>

      <section className="section" aria-labelledby="lc-h">
        <div className="section-head"><h2 id="lc-h" className="t-h2">The lifecycle of a finding</h2><span className="faint xs">Each step links to where you can see it in this workbench.</span></div>
        <ol className="lifecycle">
          {LIFECYCLE.map((s, i) => (
            <li key={s.t}><a href={href(...s.to)}><span className="lc-n mono">{i + 1}</span><b>{s.t}</b><span className="faint xs">{s.d}</span></a></li>
          ))}
        </ol>
      </section>

      <div className="grid-2 section">
        <section className="panel" aria-labelledby="qnx-h">
          <div className="panel-head"><h2 id="qnx-h" className="t-h2">How it uses QNX</h2><span className="faint xs">From the README</span></div>
          <div className="panel-body"><Markdown src={qnx} /></div>
        </section>
        <section className="panel" aria-labelledby="sta-h">
          <div className="panel-head"><h2 id="sta-h" className="t-h2">Status</h2><span className="faint xs">From the README</span></div>
          <div className="panel-body"><Markdown src={status} /></div>
        </section>
      </div>
    </div>
  )
}
