import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Bot, FileCode2, FileText, Gavel, Scissors, ShieldCheck, Wrench } from 'lucide-react'
import { api, ApiError, cutYamlUrl, reportUrl, useApi } from '../api'
import type { Finding, MinimizeStep, Series, Stunt } from '../types'
import { href } from '../router'
import { dur, hexId, margin, stuntSentence, tc } from '../format'
import { cutReplays, cutSceneId, stuntSpan } from '../derive'
import { Timeline } from '../components/Timeline'
import {
  Authority, CmdLine, CodeBlock, DownloadText, ErrorPanel, KindBadge, PageHead, ReproCells, SimNote, Skeleton, StuntChip, Term, Verdict,
} from '../components/ui'

const headline = (s: Stunt) => `${s.type.toUpperCase()} ${s.channel}${s.can_id != null ? ` ${hexId(s.can_id)}` : ''}${s.signal ? ` ${s.signal}` : ''} for ${dur(s.duration_ms)}`

export function CutScreen({ campaignId, findingId }: { campaignId: string; findingId: string }) {
  const camp = useApi(() => api.campaign(campaignId), [campaignId])
  const takes = useApi(() => api.takes({ limit: 1000 }), [])
  const sceneId = camp.data?.scene_id
  const scene = useApi(() => (sceneId ? api.scene(sceneId) : Promise.resolve(null)), [sceneId])

  if (camp.loading && !camp.data) return <div className="page"><Skeleton n={1} h={220} label="Loading The Cut" /><div style={{ height: 16 }} /><Skeleton n={2} h={160} /></div>
  if (camp.error) return <div className="page"><ErrorPanel error={camp.error} onRetry={camp.reload} /></div>
  const c = camp.data!
  const i = c.findings.findIndex((x) => x.id === findingId)
  const f = c.findings[i]
  if (!f) return <div className="page"><ErrorPanel error={new ApiError(404, 'E_NOT_FOUND', `No Cut ${findingId} in campaign ${campaignId}.`)} /></div>
  const prev = c.findings[i - 1], next = c.findings[i + 1]
  const spec = scene.data?.props.find((p) => p.name === f.prop)
  const kept = f.minimize_steps.filter((s) => s.phase !== 'verify')
  const cutTake = [...kept].reverse().find((s) => s.take_id && s.verdict === 'fail')?.take_id ?? null
  const before = f.original_stunts.reduce((a, s) => a + s.duration_ms, 0)
  const after = f.minimal_stunts.reduce((a, s) => a + s.duration_ms, 0)
  const solid = f.repro_k === f.repro_n

  return (
    <div className="page page-wide">
      <PageHead crumbs={[['The Cuts', ['cuts']], [cutSceneId(f)]]} />

      <section className="cut-hero" aria-labelledby="cut-title">
        <div className="cut-hero-main">
          <div className="row wrap" style={{ gap: 12 }}>
            <span className="cut-stamp">CUT!</span>
            <span className="tag tag-fail"><Gavel aria-hidden />Requirement violated: {f.prop}</span>
            <KindBadge kind={c.target_kind} />
          </div>
          <h1 id="cut-title" className="cut-title">{f.minimal_stunts.map(headline).join(' + ')} breaks <span className="mono">{f.prop}</span>.</h1>
          {spec && <p className="cut-spec"><span className="faint">Requirement</span> <span className="mono">{spec.text}</span></p>}
          <p className="cut-sentence">{f.minimal_stunts.map(stuntSentence).join(' ')}</p>
          <div className="cut-cmd">
            <span className="label">Replay it: one command, exact seed</span>
            <CmdLine cmd={f.cut_cli} label="Copy replay command" />
          </div>
          <div className="row wrap">
            <DownloadText text={f.cut_yaml} filename={`${cutSceneId(f)}.scene.yaml`} label="Download regression scene" className="btn btn-primary" />
            {cutYamlUrl(f.id) && <a className="btn" href={cutYamlUrl(f.id)!} target="_blank" rel="noreferrer"><FileCode2 aria-hidden />Scene file on host</a>}
            <a className="btn" href={reportUrl(campaignId, 'junit')} download={`stuntdouble-${campaignId}.junit.xml`}><FileText aria-hidden />Campaign JUnit</a>
            <a className="btn btn-ghost" href={href('takes', f.original_take)}>Original failing take<ArrowUpRight aria-hidden /></a>
          </div>
        </div>

        <dl className="cut-facts">
          <div className="cut-fact-repro">
            <dt>Reproduced, same seed</dt>
            <dd><span className={`cut-big num ${solid ? '' : 'c-amber'}`}>{f.repro_k}<span className="faint">/{f.repro_n}</span></span><ReproCells k={f.repro_k} n={f.repro_n} /></dd>
            <dd className="xs faint">{solid ? 'Every verification run failed the same way.' : 'Not every run reproduced: treat as flaky.'}</dd>
          </div>
          <div><dt>Stunts</dt><dd className="num">{f.original_stunts.length} → <b>{f.minimal_stunts.length}</b></dd></div>
          <div><dt>Stunt time</dt><dd className="num">{dur(before)} → <b>{dur(after)}</b>{before > 0 && <span className="faint"> ({Math.round((1 - after / before) * 100)}% shorter)</span>}</dd></div>
          <div><dt>Accepted reductions</dt><dd className="num">{Math.max(kept.length - 1, 0)} <span className="faint xs">each a real take that still failed</span></dd></div>
          <div><dt>Campaign</dt><dd><a className="mono" href={href('campaigns', campaignId)}>{campaignId}</a></dd></div>
        </dl>
      </section>

      {c.target_kind === 'sim' && <SimNote what="Cut" />}

      <section className="panel section" aria-labelledby="ladder-h">
        <div className="panel-head">
          <div>
            <h2 id="ladder-h" className="t-h2">From a failing take to the smallest one that still fails</h2>
            <p className="faint xs"><Term k="ddmin">ddmin</Term> removes stunts, then binary-searches start, end and magnitude. Every row is a stored take; the oracle judged each.</p>
          </div>
          <Authority who="ddmin" />
        </div>
        <div className="panel-body"><Ladder steps={kept} original={f.original_stunts} finding={f} /></div>
      </section>

      <Compare f={f} cutTake={cutTake} signals={scene.data?.signals} sceneDur={scene.data?.duration_ms} props={scene.data?.props.map((p) => p.name) ?? []} />

      <div className="grid-2 section">
        <section className="panel" aria-labelledby="mech-h">
          <div className="panel-head">
            <h2 id="mech-h" className="t-h2">Likely mechanism</h2>
            <span className="tag tag-ai"><Bot aria-hidden />Written by the Stunt Coordinator</span>
          </div>
          <div className="panel-body stack" style={{ gap: 10 }}>
            {f.mechanism ? <p className="mech">{f.mechanism}</p> : <p className="faint">No mechanism was written for this Cut.</p>}
            <p className="note"><ShieldCheck aria-hidden /><span>An explanation, not evidence. Before publication, a grounding validator replaces any paragraph whose numbers are not in the stored take results. The verdict above comes from the oracle alone.</span></p>
          </div>
        </section>
        <FixCheck f={f} takes={takes.data ?? []} loading={takes.loading} />
      </div>

      <section className="section" aria-labelledby="yaml-h">
        <div className="section-head"><h2 id="yaml-h" className="t-h2">The regression scene</h2><span className="faint xs">Commit this file; <span className="mono">sd take run</span> fails until the bug is fixed.</span></div>
        <CodeBlock code={f.cut_yaml} lang="yaml" title={`${cutSceneId(f)}.scene.yaml`} download={`${cutSceneId(f)}.scene.yaml`} />
      </section>

      {(prev || next) && (
        <nav className="pager-nav section" aria-label="Other Cuts from this campaign">
          {prev ? <a className="btn" href={href('cuts', campaignId, prev.id)}><ArrowLeft aria-hidden />{prev.minimal_stunts.map((s) => s.type).join(' + ')}</a> : <span />}
          <span className="faint xs">Cut {i + 1} of {c.findings.length} in this campaign</span>
          {next ? <a className="btn" href={href('cuts', campaignId, next.id)}>{next.minimal_stunts.map((s) => s.type).join(' + ')}<ArrowRight aria-hidden /></a> : <span />}
        </nav>
      )}
    </div>
  )
}

/** Each accepted step drawn on one shared time axis, so the fault window visibly closes in on the violation. */
function Ladder({ steps, original, finding }: { steps: MinimizeStep[]; original: Stunt[]; finding: Finding }) {
  const rows = steps.length ? steps : [{ phase: 'found' as const, n_stunts: original.length, stunts: original, take_id: finding.original_take, verdict: 'fail' as const }]
  const spans = rows.map((r) => stuntSpan(r.stunts)).filter((x): x is [number, number] => !!x)
  if (!spans.length) return <p className="faint">No steps recorded.</p>
  const lo = Math.min(...spans.map((s) => s[0])), hi = Math.max(...spans.map((s) => s[1]))
  const pad = (hi - lo) * 0.08 || 100
  const x0 = lo - pad, x1 = hi + pad
  const pct = (ms: number) => `${((ms - x0) / (x1 - x0)) * 100}%`
  const ticks = [lo, ...rows.flatMap((r) => r.stunts.map((s) => s.start_ms)), hi].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b)
  return (
    <div className="ladder" role="table" aria-label="Minimisation steps">
      {rows.map((r, i) => {
        const last = i === rows.length - 1
        return (
          <div key={i} className={`ladder-row ${last ? 'ladder-final' : ''}`} role="row" style={{ animationDelay: `${i * 70}ms` }}>
            <div className="ladder-label" role="cell">
              <span className="mono xs faint">{String(i).padStart(2, '0')}</span>
              <span>{r.phase === 'found' ? 'Found by search' : last ? 'The Cut' : r.phase === 'ddmin' ? 'Removed stunts' : 'Shrunk window'}</span>
            </div>
            <div className="ladder-track" role="cell">
              {r.stunts.map((s, j) => (
                <span key={j} className="ladder-bar" style={{ left: pct(s.start_ms), width: `calc(${pct(s.start_ms + s.duration_ms)} - ${pct(s.start_ms)})` }}
                  title={stuntSentence(s)}>
                  <span className="ladder-bar-label">{s.type} {dur(s.duration_ms)}</span>
                </span>
              ))}
            </div>
            <div className="ladder-res" role="cell">
              <span className="mono xs faint nowrap">{r.stunts.map((s) => `${tc(s.start_ms)}+${s.duration_ms}`).join(', ')}</span>
              <Verdict v={r.verdict} />
              {r.take_id ? <a className="btn btn-sm btn-ghost" href={href('takes', r.take_id)} aria-label={`Open take for step ${i}`}><ArrowUpRight aria-hidden /></a> : <span style={{ width: 26 }} />}
            </div>
          </div>
        )
      })}
      <div className="ladder-axis" aria-hidden>
        <span />
        <div className="ladder-track">{ticks.filter((_, i) => i === 0 || i === ticks.length - 1).map((t) => <span key={t} className="ladder-tick" style={{ left: pct(t) }}>{tc(t)}</span>)}</div>
        <span />
      </div>
      <div className="ladder-verify">
        <span className="label">Then: 10× verification of the final row with the same seed</span>
        <ReproCells k={finding.repro_k} n={finding.repro_n} small /><span className="num small">{finding.repro_k}/{finding.repro_n} reproduced</span>
      </div>
    </div>
  )
}

function Compare({ f, cutTake, signals, sceneDur, props }: { f: Finding; cutTake: string | null; signals?: string[]; sceneDur?: number; props: string[] }) {
  const [which, setWhich] = useState<'cut' | 'original'>('cut')
  const takeId = which === 'cut' ? cutTake : f.original_take
  const [series, setSeries] = useState<Series | null>(null)
  const [err, setErr] = useState<ApiError | null>(null)
  const take = useApi(() => (takeId ? api.take(takeId) : Promise.resolve(null)), [takeId])
  useEffect(() => {
    setSeries(null); setErr(null)
    if (!takeId || !signals) return
    let ok = true
    api.series(takeId, signals).then((s) => ok && setSeries(s), (e) => ok && setErr(e))
    return () => { ok = false }
  }, [takeId, signals])
  // One shared window for both views, so the shrink is visible when toggling.
  const view = useMemo<[number, number] | null>(() => {
    const a = stuntSpan(f.original_stunts), b = stuntSpan(f.minimal_stunts)
    if (!a || !b) return null
    return [Math.max(0, Math.min(a[0], b[0]) - 1500), Math.max(a[1], b[1]) + 1500]
  }, [f])
  const p = take.data?.props.find((x) => x.name === f.prop)

  return (
    <section className="panel section" aria-labelledby="cmp-h">
      <div className="panel-head">
        <div>
          <h2 id="cmp-h" className="t-h2">Telemetry around the violation</h2>
          <p className="faint xs">Same scene, same window. Toggle between the take the search found and the minimal take.</p>
        </div>
        <div className="seg" role="group" aria-label="Which take">
          <button type="button" aria-pressed={which === 'original'} onClick={() => setWhich('original')}>Original failure</button>
          <button type="button" aria-pressed={which === 'cut'} onClick={() => setWhich('cut')} disabled={!cutTake}><Scissors aria-hidden />The Cut</button>
        </div>
      </div>
      <div className="panel-body">
        <div className="row wrap" style={{ marginBottom: 10, gap: 8 }}>
          {(which === 'cut' ? f.minimal_stunts : f.original_stunts).map((s, i) => <StuntChip key={i} s={s} />)}
          {p && <span className="small">→ <span className="mono">{f.prop}</span> margin <b className="num c-fail">{margin(p.margin, p.margin_unit)}</b>{p.first_violation_ms != null && <> at <b className="num">{tc(p.first_violation_ms)}</b></>}</span>}
          {takeId && <a className="btn btn-sm btn-ghost" href={href('takes', takeId)}>Open take<ArrowUpRight aria-hidden /></a>}
        </div>
        {err ? <ErrorPanel error={err} title="Could not load signals" />
          : !series ? <Skeleton n={3} h={96} label="Loading signals" />
          : <Timeline durationMs={series.duration_ms ?? sceneDur ?? 0} tMs={series.t_ms} signals={series.signals} stunts={series.stunts}
              violations={series.violations} props={(take.data?.props ?? props.map((n) => ({ name: n, verdict: null }))).map((x) => ({ name: x.name, verdict: x.verdict }))} view={view} />}
      </div>
    </section>
  )
}

function FixCheck({ f, takes, loading }: { f: Finding; takes: import('../types').Take[]; loading: boolean }) {
  const runs = cutReplays(f, takes)
  return (
    <section className="panel" aria-labelledby="fix-h">
      <div className="panel-head">
        <h2 id="fix-h" className="t-h2">Replayed against each build</h2>
        <Wrench aria-hidden className="faint" width={16} />
      </div>
      <div className="panel-body">
        {loading ? <Skeleton n={2} h={36} />
          : !runs.length ? (
            <div className="stack-sm">
              <p className="faint small">This Cut has not been replayed against another build yet. After a fix, run:</p>
              <CmdLine cmd={f.cut_cli.replace(/--sut \S+/, '--sut <fixed build>')} />
            </div>
          ) : (
            <>
              <ul className="fix-list">
                {runs.map((r) => (
                  <li key={r.sut}>
                    <span className="mono grow ellipsis">{r.sut}</span>
                    <span className={`num small ${r.prop && r.prop.margin != null && r.prop.margin < 0 ? 'c-fail' : 'c-pass'}`}>{margin(r.prop?.margin, r.prop?.margin_unit)}</span>
                    <Verdict v={r.prop?.verdict ?? r.take.verdict} />
                    <a className="btn btn-sm btn-ghost" href={href('takes', r.take.id)} aria-label={`Open take for ${r.sut}`}><ArrowUpRight aria-hidden /></a>
                  </li>
                ))}
              </ul>
              <p className="faint xs" style={{ marginTop: 10 }}>Latest manual replay of this Cut's scene per SUT, with the recorded seed. Verdicts from the oracle.</p>
            </>
          )}
      </div>
    </section>
  )
}
