import { useEffect, useMemo, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { api, ApiError, subscribe, takeEventsUrl, useApi } from '../api'
import type { Lateness, Series, SeriesStunt, Take } from '../types'
import { href } from '../router'
import { dur, margin, num, stuntSentence, takeNo, tc, when } from '../format'
import { Timeline } from '../components/Timeline'
import { SimBanner, Slate } from '../components/Slate'
import { CopyButton, ErrorPanel, Frames, KindBadge, Stat, StuntChip, Verdict } from '../components/ui'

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

  if (take.loading && !take.data) return <div className="page"><Frames n={1} h={120} label="Loading take" /><Frames n={3} h={92} /></div>
  if (take.error) return <div className="page"><ErrorPanel error={take.error} onRetry={take.reload} /></div>
  const t = take.data!
  const target = targets.data?.find((x) => x.id === t.target_id)
  const sim = target?.kind === 'sim' || t.stats?.timebase === 'virtual'
  const src = running ? live : series
  const propNames = t.props?.length ? t.props.map((p) => ({ name: p.name, verdict: p.verdict }))
    : (scene.data?.props ?? []).map((p) => ({ name: p.name, verdict: null }))

  return (
    <div className="page">
      <Slate
        eyebrow={<>{t.campaign_id ? <a href={href('campaigns', t.campaign_id)}>Campaign {t.campaign_id.slice(0, 12)}</a> : <a href={href('takes')}>Takes</a>} / {t.id}</>}
        scene={t.scene_name}
        take={{ label: 'TAKE', value: takeNo(t.index) }}
        cells={[
          { label: 'Purpose', value: <span className="purpose">{t.purpose}</span> },
          { label: 'Roll', value: <span>{target?.name ?? t.target_id} {target && <KindBadge kind={target.kind} qnx={target.qnx} arch={target.arch} />}</span> },
          { label: 'Seed', value: <span className="mono">{t.seed}</span> },
          { label: 'SUT', value: <span className="mono">{t.sut ?? 'scene default'}</span> },
          { label: 'Rolled', value: <span className="mono">{when(t.started_at)}</span> },
          { label: 'Length', value: <span className="mono">{dur(t.duration_ms)}</span> },
        ]}
        verdict={<Verdict v={t.verdict} size="lg" />}
      />
      {sim && <SimBanner />}
      {t.error && <ErrorPanel error={new Error(t.error)} title="The take reported an error" />}
      {t.hypothesis && <blockquote className="hypo"><span className="label">Coordinator hypothesis</span>“{t.hypothesis}”</blockquote>}

      <section className="panel tl-panel" aria-labelledby="tl-h">
        <div className="panel-head">
          <h2 id="tl-h" className="h3">Timeline</h2>
          <div className="row tl-key xs">
            <span><i className="key-truth" />truth (hidden from SUT)</span>
            <span><i className="key-sensed" />what the SUT sees / sends</span>
            <span><i className="key-stunt" />stunt window</span>
            <span><i className="key-cut" />violation</span>
            {running && <span className="live-tag" aria-live="polite"><span className="rec-dot" />LIVE {tc(live?.t_ms[live.t_ms.length - 1] ?? 0)}</span>}
          </div>
        </div>
        <div className="panel-body">
          {dropped && running && (
            <div className="note row">Live stream interrupted.
              <button className="btn btn-sm" onClick={() => setNonce((n) => n + 1)}><RefreshCw aria-hidden />Reconnect</button></div>
          )}
          {seriesErr && !running ? <ErrorPanel error={seriesErr} title="Could not load the take’s series" />
            : !src ? <Frames n={3} h={92} label={running ? 'Waiting for the first records' : 'Loading series'} />
            : (
              <Timeline
                durationMs={series?.duration_ms ?? scene.data?.duration_ms ?? 0}
                tMs={src.t_ms} signals={src.signals} stunts={src.stunts} violations={src.violations}
                props={propNames}
                playheadMs={running ? live?.t_ms[live.t_ms.length - 1] ?? null : null}
              />
            )}
        </div>
      </section>

      <StatsStrip t={t} sim={sim} />

      <div className="take-grid">
        <section className="panel" aria-labelledby="pr-h">
          <div className="panel-head"><h2 id="pr-h" className="h3">Properties · oracle verdicts</h2></div>
          {!t.props?.length ? <p className="panel-body faint">{running ? 'The oracle reports when the take wraps.' : 'No property results.'}</p> : (
            <table className="edl">
              <thead><tr><th>Property</th><th>Type</th><th>Verdict</th><th className="r">Margin</th><th className="r">Latency</th><th className="r">First violation</th><th className="r">Triggers</th><th className="r">Violations</th></tr></thead>
              <tbody>
                {t.props.map((p) => (
                  <tr key={p.name}>
                    <td className="mono">{p.name}</td>
                    <td><span className="purpose">{p.type}</span></td>
                    <td><Verdict v={p.verdict} />{p.vacuous && <span className="faint xs" title="The trigger never fired, so the requirement was never exercised."> vacuous</span>}</td>
                    <td className={`num r ${p.margin != null && p.margin < 0 ? 't-cut' : ''}`}>{margin(p.margin, p.margin_unit)}</td>
                    <td className="num r">{p.latency_ms != null ? `${num(p.latency_ms)} ms` : '—'}</td>
                    <td className="num r">{p.first_violation_ms != null ? tc(p.first_violation_ms) : '—'}</td>
                    <td className="num r">{p.triggers ?? '—'}</td>
                    <td className="num r">{p.violations ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="panel" aria-labelledby="st-h">
          <div className="panel-head"><h2 id="st-h" className="h3">Stunts</h2><span className="faint xs mono">{t.stunts.length} injected</span></div>
          <div className="panel-body">
            {!t.stunts.length ? <p className="faint">Baseline — nothing injected. The world plays exactly as recorded.</p> : (
              <ol className="stunt-list">
                {t.stunts.map((s, i) => <li key={i}><StuntChip s={s} idx={i} /><p>{stuntSentence(s)}</p></li>)}
              </ol>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

function StatsStrip({ t, sim }: { t: Take; sim: boolean }) {
  const s = t.stats
  const sha = s?.stream_sha256
  const lat = s?.lateness_us
  const virtual = sim || s?.timebase === 'virtual'
  return (
    <section className="stats-strip panel" aria-label="Take statistics">
      <div className="stat stat-wide">
        <div className="label">Release lateness</div>
        {!s ? <div className="faint small">{t.verdict === null ? 'Measured when the take wraps.' : 'No stats recorded.'}</div>
          : virtual ? <div className="faint small">Virtual time — no real-time measurement.</div>
          : !lat ? <div className="faint small">Not reported.</div>
          : (
            <div className="row lat">
              <span className="lat-v"><span className="faint">p50</span> {num(lat.p50)}<span className="faint">µs</span></span>
              <span className="lat-v"><span className="faint">p99</span> {num(lat.p99)}<span className="faint">µs</span></span>
              <span className="lat-v"><span className="faint">max</span> {num(lat.max)}<span className="faint">µs</span></span>
              <Histogram l={lat} />
            </div>
          )}
      </div>
      <Stat label="Records released">{num(s?.records?.released)}</Stat>
      <Stat label="Dropped" sub={s?.rx_overrun ? `rx overrun ${s.rx_overrun}` : undefined}>{num(s?.records?.dropped)}</Stat>
      <Stat label="Injected">{num(s?.records?.injected)}</Stat>
      <Stat label="SUT exit">{s?.sut_exit ?? '—'}</Stat>
      <div className="stat">
        <div className="label">Input stream sha256</div>
        {sha ? (
          <div className="row"><code className="sha" title={sha}>{sha.slice(0, 12)}…</code>
            <CopyButton text={sha} label="Copy" className="btn btn-sm btn-ghost" /></div>
        ) : <div className="stat-v faint">—</div>}
      </div>
    </section>
  )
}

function Histogram({ l }: { l: Lateness }) {
  const max = Math.max(1, ...l.hist)
  const bars = useMemo(() => l.hist.map((c, i) => ({ c, i })), [l.hist])
  if (!l.hist?.length) return null
  return (
    <svg className="hist" viewBox={`0 0 ${l.hist.length * 4} 24`} preserveAspectRatio="none" role="img"
      aria-label={`Lateness histogram over ${l.n} releases, ${l.hist.length} buckets`}>
      {bars.map(({ c, i }) => <rect key={i} x={i * 4} y={24 - (c / max) * 24} width={3} height={(c / max) * 24} />)}
    </svg>
  )
}
