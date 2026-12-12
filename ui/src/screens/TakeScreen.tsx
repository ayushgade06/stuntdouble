import { useEffect, useMemo, useRef, useState } from 'react'
import { Tabs } from 'radix-ui'
import { Activity, Crosshair, Gavel, ListChecks, RefreshCw, Terminal, Zap } from 'lucide-react'
import { api, ApiError, subscribe, takeEventsUrl, useApi } from '../api'
import type { Lateness, PropResult, SceneProp, Series, SeriesStunt, Take } from '../types'
import { href } from '../router'
import { dur, margin, num, stuntSentence, takeNo, tc, when } from '../format'
import { takeCommand } from '../derive'
import { Timeline } from '../components/Timeline'
import { CmdLine, CopyButton, ErrorPanel, KindBadge, PageHead, Purpose, SimNote, Skeleton, Stat, StuntChip, Term, Verdict } from '../components/ui'

type Live = { t_ms: number[]; signals: Record<string, (number | null)[]>; stunts: SeriesStunt[]; violations: { prop: string; t_ms: number }[] }

export function TakeScreen({ id }: { id: string }) {
  const take = useApi(() => api.take(id), [id])
  const targets = useApi(api.targets, [])
  const sceneId = take.data?.scene_id
  const scene = useApi(() => (sceneId ? api.scene(sceneId) : Promise.resolve(null)), [sceneId])
  const running = take.data != null && take.data.verdict === null
  const finished = take.data != null && take.data.verdict !== null

  const [series, setSeries] = useState<Series | null>(null)
  const [seriesErr, setSeriesErr] = useState<ApiError | null>(null)
  const [live, setLive] = useState<Live | null>(null)
  const [dropped, setDropped] = useState(false)
  const [nonce, setNonce] = useState(0)
  const [view, setView] = useState<[number, number] | null>(null)
  const [tab, setTab] = useState('telemetry')

  // Finished take → downsampled series from the host.
  useEffect(() => {
    if (!finished || scene.loading) return
    let ok = true
    const sigs = scene.data?.signals
    api.series(id, sigs?.length ? sigs : undefined).then((s) => ok && setSeries(s), (e) => ok && setSeriesErr(e))
    return () => { ok = false }
  }, [finished, id, scene.loading, scene.data?.signals])

  // Running take → stream SSE into buffers; flush to React at 4 Hz.
  const stuntsDef = take.data?.stunts
  const buf = useRef<Live>({ t_ms: [], signals: {}, stunts: [], violations: [] })
  useEffect(() => {
    if (!running) return
    const b: Live = buf.current = { t_ms: [], signals: {}, stunts: [], violations: [] }
    const open = new Map<number, SeriesStunt>()
    setDropped(false)
    const flush = () => {
      const now = b.t_ms[b.t_ms.length - 1] ?? 0
      for (const s of open.values()) s.end_ms = Math.max(s.start_ms, now)
      const signals: Live['signals'] = {}
      for (const k in b.signals) signals[k] = b.signals[k].slice()
      setLive({ t_ms: b.t_ms.slice(), signals, stunts: b.stunts.map((s) => ({ ...s })), violations: b.violations.slice() })
    }
    const timer = setInterval(flush, 250)
    const close = subscribe(takeEventsUrl(id), {
      sig: (d: { t_ms: number; v: Record<string, number | null> }) => {
        const n = b.t_ms.length
        b.t_ms.push(d.t_ms)
        for (const k of Object.keys(d.v ?? {})) if (!b.signals[k]) b.signals[k] = new Array(n).fill(null)
        for (const k in b.signals) b.signals[k].push(d.v?.[k] ?? null)
      },
      stunt: (d: { idx: number; state: 'on' | 'off'; t_ms: number }) => {
        if (d.state === 'on') {
          const def = stuntsDef?.[d.idx]
          const s: SeriesStunt = { idx: d.idx, type: def?.type ?? 'stunt', label: def ? `${def.type.toUpperCase()} ${def.channel}` : `stunt ${d.idx}`, start_ms: d.t_ms, end_ms: d.t_ms }
          open.set(d.idx, s); b.stunts.push(s)
        } else {
          const s = open.get(d.idx)
          if (s) { s.end_ms = d.t_ms; open.delete(d.idx) }
        }
      },
      violation: (d: { prop: string; t_ms: number }) => { b.violations.push({ prop: d.prop, t_ms: d.t_ms }) },
      take_done: (d: { take: Take }) => { flush(); close(); take.set(d.take) },
    }, () => setDropped(true))
    return () => { clearInterval(timer); close() }
  }, [running, id, nonce]) // eslint-disable-line react-hooks/exhaustive-deps

  const t = take.data
  const failed = useMemo(() => t?.props.filter((p) => p.verdict === 'fail' || p.verdict === 'crash') ?? [], [t])

  if (take.loading && !t) return <div className="page"><Skeleton n={1} h={90} label="Loading take" /><div style={{ height: 16 }} /><Skeleton n={3} h={96} /></div>
  if (take.error || !t) return <div className="page"><ErrorPanel error={take.error ?? new Error('Take not found')} onRetry={take.reload} /></div>
  const target = targets.data?.find((x) => x.id === t.target_id)
  const sim = target?.kind === 'sim' || t.stats?.timebase === 'virtual'
  const src = running ? live : series
  const propText = (n: string) => scene.data?.props.find((p) => p.name === n)
  const propNames = t.props?.length ? t.props.map((p) => ({ name: p.name, verdict: p.verdict }))
    : (scene.data?.props ?? []).map((p) => ({ name: p.name, verdict: null }))
  const firstV = failed.map((p) => p.first_violation_ms).filter((x): x is number => x != null).sort((a, b) => a - b)[0]

  return (
    <div className="page">
      <PageHead
        crumbs={t.campaign_id ? [['Campaigns', ['campaigns']], [t.campaign_id, ['campaigns', t.campaign_id]], [`Take ${takeNo(t.index)}`]] : [['Takes', ['takes']], [t.id]]}
        title={<span className="row wrap" style={{ gap: 12 }}>{t.index != null ? `Take ${takeNo(t.index)}` : 'Manual take'}<Verdict v={t.verdict} size="lg" /></span>}>
        {t.campaign_id && <a className="btn" href={href('campaigns', t.campaign_id)}><Crosshair aria-hidden />Open campaign</a>}
      </PageHead>

      <dl className="meta-strip">
        <div><dt>Scene</dt><dd><a href={href('scenes', t.scene_id)}>{t.scene_name}</a></dd></div>
        <div><dt>Purpose</dt><dd><Purpose p={t.purpose} /></dd></div>
        <div><dt>Target</dt><dd className="row">{target?.name ?? t.target_id}{target && <KindBadge kind={target.kind} qnx={target.qnx} arch={target.arch} />}</dd></div>
        <div><dt>SUT</dt><dd className="mono">{t.sut ?? 'scene default'}</dd></div>
        <div><dt>Seed</dt><dd className="mono">{String(t.seed)}</dd></div>
        <div><dt>Started</dt><dd className="mono">{when(t.started_at)}</dd></div>
        <div><dt>Length</dt><dd className="mono">{dur(t.duration_ms)}</dd></div>
      </dl>

      {sim && <SimNote />}
      {t.error && <ErrorPanel error={new Error(t.error)} title="The take reported an error" />}
      {t.hypothesis && <blockquote className="hypo"><span className="auth auth-ai">Stunt Coordinator hypothesis (a proposal, not evidence)</span>{t.hypothesis}</blockquote>}

      {finished && <Evidence t={t} failed={failed} propText={propText} />}

      <Tabs.Root value={tab} onValueChange={setTab} className="section">
        <Tabs.List className="tabs-list" aria-label="Take details">
          <Tabs.Trigger className="tabs-trigger" value="telemetry"><Activity aria-hidden />Telemetry</Tabs.Trigger>
          <Tabs.Trigger className="tabs-trigger" value="oracle"><Gavel aria-hidden />Oracle<span className="tab-n">{t.props.length}</span></Tabs.Trigger>
          <Tabs.Trigger className="tabs-trigger" value="stunts"><Zap aria-hidden />Stunts<span className="tab-n">{t.stunts.length}</span></Tabs.Trigger>
          <Tabs.Trigger className="tabs-trigger" value="stats"><ListChecks aria-hidden />Run stats</Tabs.Trigger>
          <Tabs.Trigger className="tabs-trigger" value="repro"><Terminal aria-hidden />Reproduce</Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content className="tabs-content" value="telemetry" forceMount hidden={tab !== 'telemetry'}>
          <section className="panel" aria-label="Telemetry">
            <div className="panel-body">
              {firstV != null && !running && (
                <div className="row wrap" style={{ marginBottom: 10 }}>
                  <button className="btn btn-sm" onClick={() => setView([Math.max(0, firstV - 1500), firstV + 1000])}>Zoom to the first violation ({tc(firstV)})</button>
                  {view && <button className="btn btn-sm btn-ghost" onClick={() => setView(null)}>Reset</button>}
                </div>
              )}
              {dropped && running && (
                <div className="note row" style={{ marginBottom: 10 }}>Live stream interrupted.
                  <button className="btn btn-sm" onClick={() => setNonce((n) => n + 1)}><RefreshCw aria-hidden />Reconnect</button></div>
              )}
              {seriesErr && !running ? <ErrorPanel error={seriesErr} title="Could not load this take's signals" />
                : !src ? <Skeleton n={3} h={96} label={running ? 'Waiting for the first records' : 'Loading signals'} />
                : (
                  <Timeline durationMs={series?.duration_ms ?? scene.data?.duration_ms ?? 0} tMs={src.t_ms} signals={src.signals}
                    stunts={src.stunts} violations={src.violations} props={propNames} view={view} live={running}
                    playheadMs={running ? live?.t_ms[live.t_ms.length - 1] ?? null : null} />
                )}
            </div>
          </section>
        </Tabs.Content>

        <Tabs.Content className="tabs-content" value="oracle">
          <section className="panel panel-flush" aria-label="Oracle verdicts">
            {!t.props?.length ? <p className="panel-body faint">{running ? 'The oracle reports when the take finishes.' : 'No property results.'}</p> : (
              <div className="table-wrap">
                <table className="dtable">
                  <thead><tr><th>Requirement</th><th>Type</th><th>Verdict</th><th className="r"><Term k="margin">Margin</Term></th><th className="r">Latency</th><th className="r">First violation</th><th className="r">Triggers</th><th className="r">Violations</th></tr></thead>
                  <tbody>
                    {t.props.map((p) => (
                      <tr key={p.name}>
                        <td><span className="mono">{p.name}</span><div className="faint xs mono">{propText(p.name)?.text}</div></td>
                        <td><span className="purpose">{p.type}</span></td>
                        <td><span className="row"><Verdict v={p.verdict} />{p.vacuous && <span className="tag" title="The trigger never fired, so the requirement was never exercised.">vacuous</span>}</span></td>
                        <td className={`r num ${p.margin != null && p.margin < 0 ? 'c-fail' : ''}`}>{margin(p.margin, p.margin_unit)}</td>
                        <td className="r num">{p.latency_ms != null ? `${num(p.latency_ms)} ms` : '—'}</td>
                        <td className="r num">{p.first_violation_ms != null ? tc(p.first_violation_ms) : '—'}</td>
                        <td className="r num">{p.triggers ?? '—'}</td>
                        <td className="r num">{p.violations ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </Tabs.Content>

        <Tabs.Content className="tabs-content" value="stunts">
          <section className="panel" aria-label="Stunts">
            <div className="panel-body">
              {!t.stunts.length ? <p className="faint">Baseline: nothing injected. The world plays exactly as recorded.</p> : (
                <ol className="stunt-list">{t.stunts.map((s, i) => <li key={i}><StuntChip s={s} idx={i} /><p>{stuntSentence(s)}</p></li>)}</ol>
              )}
            </div>
          </section>
        </Tabs.Content>

        <Tabs.Content className="tabs-content" value="stats"><StatsPanel t={t} sim={sim} /></Tabs.Content>

        <Tabs.Content className="tabs-content" value="repro">
          <section className="panel" aria-label="Reproduce">
            <div className="panel-body stack">
              <p className="small muted">Every random choice in a take is seeded, so the same scene, SUT, seed and stunts replay the same input stream. Check it against the stream hash below.</p>
              <CmdLine cmd={takeCommand(t, target?.name)} />
              {t.stats?.stream_sha256 && <div className="row wrap"><span className="label">Input stream sha256</span><code className="xs">{t.stats.stream_sha256}</code><CopyButton text={t.stats.stream_sha256} label="Copy hash" className="btn btn-sm btn-ghost" iconOnly /></div>}
            </div>
          </section>
        </Tabs.Content>
      </Tabs.Root>
    </div>
  )
}

/** Why the oracle ruled as it did, in one sentence per requirement. */
function Evidence({ t, failed, propText }: { t: Take; failed: PropResult[]; propText: (n: string) => SceneProp | undefined }) {
  if (!failed.length) {
    return (
      <div className="evidence evidence-pass">
        <span className="auth auth-oracle"><Gavel aria-hidden />Oracle evidence</span>
        <p>All {t.props.length} requirement{t.props.length === 1 ? '' : 's'} held{t.stunts.length ? ` with ${t.stunts.length} stunt${t.stunts.length === 1 ? '' : 's'} injected` : ''}.</p>
      </div>
    )
  }
  return (
    <div className="evidence evidence-fail">
      <span className="auth auth-oracle"><Gavel aria-hidden />Oracle evidence: why this take failed</span>
      {failed.map((p) => {
        const spec = propText(p.name)
        return (
          <p key={p.name}>
            <span className="mono" style={{ color: 'var(--tx)' }}>{p.name}</span>
            {spec && <span className="faint"> ({spec.text})</span>}{' '}
            {p.latency_ms != null && <>responded in <b className="num">{num(p.latency_ms)} ms</b>, </>}
            margin <b className="num c-fail">{margin(p.margin, p.margin_unit)}</b>
            {p.first_violation_ms != null && <>, first violated at <b className="num">{tc(p.first_violation_ms)}</b></>}
            {p.violations != null && <> ({p.violations} violation{p.violations === 1 ? '' : 's'})</>}.
          </p>
        )
      })}
      {t.stunts.length > 0 && <p className="faint small">Injected: {t.stunts.map(stuntSentence).join(' ')}</p>}
    </div>
  )
}

function StatsPanel({ t, sim }: { t: Take; sim: boolean }) {
  const s = t.stats
  const lat = s?.lateness_us
  const virtual = sim || s?.timebase === 'virtual'
  return (
    <section className="panel" aria-label="Run statistics">
      <div className="panel-body">
        <div className="stats-grid">
          <div className="stat stat-wide">
            <div className="label">Release lateness</div>
            {!s ? <div className="faint small">{t.verdict === null ? 'Measured when the take finishes.' : 'No stats recorded.'}</div>
              : virtual ? <div className="faint small">Virtual time: there is no real-time measurement to report. On QNX this is measured with <code>ClockCycles()</code> per release.</div>
              : !lat ? <div className="faint small">Not reported.</div>
              : (
                <div className="row lat">
                  <span><span className="faint">p50</span> {num(lat.p50)}<span className="faint">µs</span></span>
                  <span><span className="faint">p99</span> {num(lat.p99)}<span className="faint">µs</span></span>
                  <span><span className="faint">max</span> {num(lat.max)}<span className="faint">µs</span></span>
                  <Histogram l={lat} />
                </div>
              )}
          </div>
          <Stat label="Timebase">{s?.timebase ?? '—'}</Stat>
          <Stat label="Records released">{num(s?.records?.released)}</Stat>
          <Stat label="Dropped" sub={s?.rx_overrun ? `rx overrun ${s.rx_overrun}` : undefined}>{num(s?.records?.dropped)}</Stat>
          <Stat label="Injected">{num(s?.records?.injected)}</Stat>
          <Stat label="SUT exit">{s?.sut_exit ?? '—'}</Stat>
        </div>
      </div>
    </section>
  )
}

function Histogram({ l }: { l: Lateness }) {
  const max = Math.max(1, ...l.hist)
  if (!l.hist?.length) return null
  return (
    <svg className="hist" viewBox={`0 0 ${l.hist.length * 4} 24`} preserveAspectRatio="none" role="img" aria-label={`Lateness histogram over ${l.n} releases`}>
      {l.hist.map((c, i) => <rect key={i} x={i * 4} y={24 - (c / max) * 24} width={3} height={(c / max) * 24} />)}
    </svg>
  )
}
