import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import uPlot from 'uplot'
import { Check, Scissors } from 'lucide-react'
import type { SeriesStunt } from '../types'
import { laneGroups, tc, tickStep } from '../format'

export interface TimelineProp { name: string; verdict: string | null }

interface Props {
  durationMs: number
  tMs: number[]
  signals: Record<string, (number | null)[]>
  stunts: SeriesStunt[]
  violations: { prop: string; t_ms: number }[]
  props: TimelineProp[]
  playheadMs?: number | null
}

const LANE_H = 92
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888'

/** Greedy row packing so neither bands nor their labels hide each other. `msPerPx` sizes the label. */
function packRows(stunts: SeriesStunt[], msPerPx: number) {
  const ends: number[] = []
  const rows = new Array<number>(stunts.length)
  const order = stunts.map((_, i) => i).sort((a, b) => stunts[a].start_ms - stunts[b].start_ms)
  for (const i of order) {
    const s = stunts[i]
    let r = ends.findIndex((e) => e <= s.start_ms)
    if (r < 0) { r = ends.length; ends.push(0) }
    ends[r] = Math.max(s.end_ms, s.start_ms + (`#${s.idx} ${s.label}`.length * 7 + 18) * msPerPx)
    rows[i] = r
  }
  return rows
}

/**
 * NLE-style timeline: timecode ruler, hazard-striped stunt track, one uPlot lane per quantity
 * (truth dashed vs sensed solid), and a property track with ✓ / CUT! markers.
 * HTML tracks align to uPlot's plotting box via --pl/--pw read from the first plot's bbox.
 */
export function Timeline({ durationMs, tMs, signals, stunts, violations, props, playheadMs }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ left: number; width: number } | null>(null)
  const [width, setWidth] = useState(0)
  const syncKey = useId()
  const dur = Math.max(durationMs || 0, tMs[tMs.length - 1] ?? 0, 1)
  const step = tickStep(dur)
  const ticks = useMemo(() => Array.from({ length: Math.floor(dur / step) + 1 }, (_, i) => i * step), [dur, step])
  const groups = useMemo(() => laneGroups(Object.keys(signals)), [Object.keys(signals).join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  const plotW = box?.width ?? Math.max(width - 76, 1)
  const rows = useMemo(() => packRows(stunts, dur / Math.max(plotW, 1)), [stunts, dur, plotW])
  const nRows = Math.max(1, ...rows.map((r) => r + 1))

  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const pct = (ms: number) => Math.min(1, Math.max(0, ms / dur))
  const at = (ms: number) => `calc(var(--pl) + var(--pw) * ${pct(ms)})`
  const span = (a: number, b: number) => `calc(var(--pw) * ${Math.max(pct(b) - pct(a), 0)})`
  const vars = { '--pl': `${box?.left ?? 64}px`, '--pw': `${box?.width ?? Math.max(width - 76, 0)}px` } as CSSProperties

  return (
    <div className="tl" ref={root} style={vars}>
      <div className="tl-ruler" aria-hidden>
        {ticks.map((t) => <span key={t} className="tl-tick" style={{ left: at(t) }}>{tc(t).slice(0, 5)}</span>)}
      </div>

      <div className="tl-lane tl-stunts" style={{ height: 10 + nRows * 24 }}>
        <span className="tl-gutter-label">STUNTS</span>
        {stunts.length === 0 && <span className="tl-empty" style={{ left: at(0) }}>No stunts — baseline</span>}
        {stunts.map((s, i) => (
          <div key={`${s.idx}-${i}`} className="tl-band" style={{ left: at(s.start_ms), width: span(s.start_ms, s.end_ms), top: 5 + rows[i] * 24 }}
            title={`${s.label} · ${tc(s.start_ms)} → ${tc(s.end_ms)}`}>
            <span className="tl-band-label">#{s.idx} {s.label}</span>
          </div>
        ))}
      </div>

      {groups.length === 0 && <div className="tl-lane tl-nosig"><span className="faint small">No signal samples yet.</span></div>}
      {groups.map((g, gi) => (
        <SigLane key={g.key + g.signals.join()} name={g.key} sigs={g.signals} tMs={tMs} signals={signals} dur={dur} ticks={ticks}
          width={width} syncKey={syncKey} first={gi === 0} onBox={gi === 0 ? setBox : undefined} />
      ))}

      <div className="tl-props" role="list" aria-label="Properties over time">
        {props.map((p) => {
          const vs = violations.filter((v) => v.prop === p.name)
          const failed = p.verdict === 'fail' || vs.length > 0
          return (
            <div key={p.name} className="tl-prop" role="listitem">
              <span className={`tl-prop-v ${failed ? 't-cut' : p.verdict === 'pass' ? 't-pass' : 'faint'}`}>
                {failed ? <><Scissors aria-hidden />CUT!</> : p.verdict === 'pass' ? <><Check aria-hidden />PASS</> : '…'}
              </span>
              <span className="tl-prop-name mono" style={{ left: at(0) }}>{p.name}</span>
              <span className="tl-prop-track" style={{ left: at(0), width: span(0, dur) }} />
              {vs.map((v, i) => (
                <span key={i} className="tl-cut" style={{ left: at(v.t_ms) }} title={`${p.name} violated at ${tc(v.t_ms)}`}>
                  <span className="tl-cut-flag">CUT! {tc(v.t_ms)}</span>
                </span>
              ))}
              <span className="sr-only">{p.name}: {failed ? `violated at ${vs.map((v) => tc(v.t_ms)).join(', ')}` : p.verdict ?? 'pending'}</span>
            </div>
          )
        })}
      </div>

      <div className="tl-overlay" aria-hidden>
        {stunts.map((s, i) => <span key={i} className="tl-shade" style={{ left: at(s.start_ms), width: span(s.start_ms, s.end_ms) }} />)}
        {violations.map((v, i) => <span key={i} className="tl-vline" style={{ left: at(v.t_ms) }} />)}
        {playheadMs != null && <span className="tl-playhead" style={{ left: at(playheadMs) }} />}
      </div>
    </div>
  )
}

function SigLane({ name, sigs, tMs, signals, dur, ticks, width, syncKey, first, onBox }: {
  name: string; sigs: string[]; tMs: number[]; signals: Record<string, (number | null)[]>; dur: number; ticks: number[]
  width: number; syncKey: string; first: boolean; onBox?: (b: { left: number; width: number }) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const legend = useRef<HTMLDivElement>(null)
  const plot = useRef<uPlot | null>(null)
  const data = (): uPlot.AlignedData => [tMs, ...sigs.map((s) => signals[s] ?? [])]
  const ticksRef = useRef(ticks)
  ticksRef.current = ticks

  useEffect(() => {
    if (!host.current || width <= 0) return
    const grid = { stroke: '#232328', width: 1 }
    const font = '11px "IBM Plex Mono", monospace'
    let sensedN = 0
    const report = (u: uPlot) => onBox?.({ left: u.bbox.left / devicePixelRatio, width: u.bbox.width / devicePixelRatio })
    const u = new uPlot({
      width, height: LANE_H,
      padding: [8, 12, 4, 0],
      scales: { x: { time: false, range: [0, dur] } },
      cursor: { sync: { key: syncKey }, drag: { x: false, y: false }, points: { size: 6 } },
      legend: { show: true, live: true, mount: (_u, el) => legend.current?.appendChild(el) },
      axes: [
        { show: true, size: 0, stroke: 'transparent', grid, ticks: { show: false }, splits: () => ticksRef.current, values: (_u, v) => v.map(() => '') },
        { size: 64, stroke: css('--text-3'), font, grid, ticks: { show: false }, gap: 6,
          values: (_u, v) => v.map((x) => (Math.abs(x) >= 1000 ? `${(x / 1000).toFixed(1)}k` : String(+x.toFixed(2)))) },
      ],
      series: [
        { label: 't', value: (_u, v) => (v == null ? '--' : tc(v)) },
        ...sigs.map((s) => {
          const truth = s.startsWith('true_')
          const stroke = truth ? css('--sig-truth') : sensedN++ === 0 ? css('--sig-sensed') : css('--sig-alt')
          return {
            label: s, stroke, width: truth ? 1.25 : 1.5, dash: truth ? [5, 4] : undefined, spanGaps: false,
            points: { show: false },
            value: (_u: uPlot, v: number | null) => (v == null ? '—' : String(+v.toFixed(3))),
          }
        }),
      ],
      hooks: { ready: [report], setSize: [report] },
    }, data(), host.current)
    plot.current = u
    return () => { u.destroy(); plot.current = null; if (legend.current) legend.current.innerHTML = '' }
    // Rebuild only when structure changes; data flows through setData below.
  }, [sigs.join(), dur, syncKey, width > 0]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { plot.current?.setSize({ width, height: LANE_H }) }, [width])
  useEffect(() => { plot.current?.setData(data()) }, [tMs, signals]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`tl-lane tl-sig ${first ? 'first' : ''}`}>
      <div className="tl-sig-head">
        <span className="tl-sig-name">{name}</span>
        <div className="tl-legend" ref={legend} />
      </div>
      <div ref={host} role="img" aria-label={`Plot of ${sigs.join(', ')} over time`} />
    </div>
  )
}
