import { useMemo } from 'react'
import { ArrowUpRight, Bot, Dices, FlaskConical } from 'lucide-react'
import benchMd from '../../../docs/demo/bench.md?raw'
import fixMd from '../../../docs/demo/fix-check.md?raw'
import { api, useApi } from '../api'
import { href } from '../router'
import { margin } from '../format'
import { cutReplays, parseBench, type BenchRow } from '../derive'
import { Markdown } from '../components/Markdown'
import { CmdLine, PageHead, Skeleton, Verdict } from '../components/ui'

export function BenchScreen() {
  const bench = useMemo(() => parseBench(benchMd), [])
  const budget = Number(/budget (\d+)/.exec(bench.meta)?.[1] ?? 30)
  const seeds = Math.max(...bench.rows.map((r) => r.perSeed.length))
  const agent = bench.rows.find((r) => r.strategy === 'agent')
  const random = bench.rows.find((r) => r.strategy === 'random')
  const reading = fixMd.split(/\n\n/).find((p) => p.startsWith('**Reading it.**')) ?? ''

  return (
    <div className="page">
      <PageHead crumbs={[['Evidence'], ['Benchmark']]} title="Does the AI search better than random?"
        lede="Both strategies hunt the same planted bug in the same scene, with the same oracle and the same budget, over five seeds." />

      <div className="bench-warn" role="note">
        <FlaskConical aria-hidden />
        <div>
          <b>Measured on the simulated target, in virtual time. These are not QNX hardware results.</b>
          <p className="small muted">The simulator runs the same C fault engine, oracle and SUT logic as the QNX daemon, so it measures search quality (how many takes until a failure), not real-time behaviour. {bench.meta.replace(/^Target:\s*/, 'Setup: ').replace(/`/g, '')}</p>
        </div>
      </div>

      <div className="bench-head section">
        {agent && <Headline r={agent} budget={budget} ai />}
        {random && <Headline r={random} budget={budget} />}
      </div>

      <section className="panel section" aria-labelledby="ps-h">
        <div className="panel-head">
          <div>
            <h2 id="ps-h" className="t-h2">Takes to first failure, per seed</h2>
            <p className="faint xs">Fewer is better. A hollow marker at the right edge means the strategy did not find the bug within the {budget}-take budget.</p>
          </div>
          <div className="row xs" style={{ gap: 14 }}>
            <span className="row" style={{ gap: 6 }}><i className="bdot bdot-agent" />Stunt Coordinator</span>
            <span className="row" style={{ gap: 6 }}><i className="bdot bdot-random" />Random</span>
          </div>
        </div>
        <div className="panel-body"><SeedChart rows={bench.rows} seeds={seeds} budget={budget} /></div>
      </section>

      <section className="panel section" aria-labelledby="cv-h">
        <div className="panel-head"><h2 id="cv-h" className="t-h2">Caveats, as published</h2></div>
        <div className="panel-body"><Markdown src={bench.notes.join('\n\n')} /></div>
      </section>

      <FixCheck reading={reading} />

      <section className="section">
        <div className="section-head"><h2 className="t-h2">Reproduce the benchmark</h2><span className="faint xs">Writes docs/demo/bench.md. The agent rows need an Anthropic API key.</span></div>
        <CmdLine cmd="sd bench search --scene aeb-highway --sut /data/stuntdouble/bin/aebd-bug --seeds 5 --budget 30" />
      </section>
    </div>
  )
}

function Headline({ r, budget, ai }: { r: BenchRow; budget: number; ai?: boolean }) {
  return (
    <div className={`bench-card ${ai ? 'bench-ai' : ''}`}>
      <div className="row" style={{ gap: 8 }}>{ai ? <Bot aria-hidden className="c-ai" /> : <Dices aria-hidden />}<b>{ai ? 'Stunt Coordinator (AI)' : 'Seeded random'}</b></div>
      <div className="bench-figs">
        <div><span className="bench-n num">{r.found}<span className="faint">/{r.of}</span></span><span className="label">seeds found the bug</span></div>
        <div><span className="bench-n num">{r.median ?? '—'}</span><span className="label">median takes to first failure</span></div>
      </div>
      <div className="bench-meter" aria-hidden>
        {r.median != null && <span style={{ width: `${(r.median / budget) * 100}%` }} />}
      </div>
      <p className="faint xs">Min {r.min ?? '—'}, max {r.max ?? '—'} takes over found seeds; budget {budget}.</p>
    </div>
  )
}

function SeedChart({ rows, seeds, budget }: { rows: BenchRow[]; seeds: number; budget: number }) {
  const W = 100
  const x = (v: number) => `${(v / budget) * W}%`
  const ticks = [0, 5, 10, 15, 20, 25, 30].filter((t) => t <= budget)
  return (
    <div className="seedchart" role="table" aria-label="Takes to first failure per seed">
      {Array.from({ length: seeds }, (_, i) => (
        <div key={i} className="seed-row" role="row">
          <span className="seed-label mono xs" role="rowheader">seed {i + 1}</span>
          <div className="seed-track" role="cell">
            {ticks.map((t) => <i key={t} className="seed-grid" style={{ left: x(t) }} />)}
            {rows.map((r) => {
              const v = r.perSeed[i]
              const cls = r.strategy === 'agent' ? 'bdot-agent' : 'bdot-random'
              return v == null
                ? <span key={r.strategy} className={`bdot ${cls} bdot-miss`} style={{ left: '100%' }} title={`${r.strategy}: not found in ${budget} takes`} />
                : <span key={r.strategy} className={`bdot ${cls}`} style={{ left: x(v) }} title={`${r.strategy}: ${v} take${v === 1 ? '' : 's'}`}><span className="bdot-v num">{v}</span></span>
            })}
          </div>
          <span className="sr-only">{rows.map((r) => `${r.strategy}: ${r.perSeed[i] ?? 'not found'}`).join('; ')}</span>
        </div>
      ))}
      <div className="seed-row seed-axis" aria-hidden>
        <span />
        <div className="seed-track">{ticks.map((t) => <span key={t} className="seed-tick" style={{ left: x(t) }}>{t}</span>)}</div>
      </div>
    </div>
  )
}

/** The Cuts replayed against the buggy and the fixed SUT: derived from the recorded manual takes, not retyped. */
function FixCheck({ reading }: { reading: string }) {
  const cuts = useApi(api.findings, [])
  const takes = useApi(() => api.takes({ limit: 1000 }), [])
  const rows = (cuts.data ?? []).map((r) => ({ r, runs: cutReplays(r.finding, takes.data ?? []) })).filter((x) => x.runs.length)
  const suts = [...new Set(rows.flatMap((x) => x.runs.map((r) => r.sut)))].sort()
  return (
    <section className="panel panel-flush section" aria-labelledby="fx-h">
      <div className="panel-head">
        <div>
          <h2 id="fx-h" className="t-h2">Does the fix hold? Each Cut replayed against both builds</h2>
          <p className="faint xs">From the recorded replays of each Cut's scene, with its recorded seed. Simulated target.</p>
        </div>
      </div>
      {(cuts.loading || takes.loading) && !rows.length ? <div className="panel-body"><Skeleton n={4} h={34} /></div>
        : !rows.length ? <p className="panel-body faint small">No Cut has been replayed against another build in this session.</p>
        : (
          <div className="table-wrap">
            <table className="dtable">
              <thead><tr><th>Cut (minimal stunt)</th><th>Requirement</th>{suts.map((s) => <th key={s} className="mono">{s.split('/').pop()}</th>)}<th /></tr></thead>
              <tbody>
                {rows.map(({ r, runs }) => (
                  <tr key={r.finding.id}>
                    <td className="small">{r.finding.minimal_stunts.map((s) => `${s.type.toUpperCase()} ${s.channel} ${s.duration_ms} ms`).join(' + ')}</td>
                    <td className="mono small">{r.finding.prop}</td>
                    {suts.map((s) => {
                      const run = runs.find((x) => x.sut === s)
                      return <td key={s}>{run ? <span className="row"><Verdict v={run.prop?.verdict ?? run.take.verdict} /><span className="num xs faint">{margin(run.prop?.margin, run.prop?.margin_unit)}</span></span> : <span className="faint">—</span>}</td>
                    })}
                    <td className="r"><a className="btn btn-sm btn-ghost" href={href('cuts', r.campaign.id, r.finding.id)}>Open<ArrowUpRight aria-hidden /></a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      {reading && <div className="panel-body" style={{ borderTop: '1px solid var(--line)' }}><Markdown src={reading} /></div>}
    </section>
  )
}
