import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import uPlot from 'uplot'
import { Check, Scissors, ZoomOut } from 'lucide-react'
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
  /** Initial visible window [from, to] in ms; defaults to the whole take. Drag on a plot to zoom, double-click to reset. */
  view?: [number, number] | null
  live?: boolean
}

const LANE_H = 96
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888'

/** Greedy row packing so neither bands nor their labels hide each other. */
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
 * Synchronised telemetry: timecode ruler, stunt lane, one uPlot lane per quantity (truth dashed vs sensed solid),
 * and a property lane with PASS / CUT! markers. HTML lanes align to uPlot's plotting box via --pl/--pw.
 */
export function Timeline({ durationMs, tMs, signals, stunts, violations, props, playheadMs, view, live }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ left: number; width: number } | null>(null)
  const [width, setWidth] = useState(0)
  const syncKey = useId()
  const dur = Math.max(durationMs || 0, tMs[tMs.length - 1] ?? 0, 1)
  const full: [number, number] = [0, dur]
  const [range, setRange] = useState<[number, number]>(view ?? full)
  useEffect(() => { setRange(view ?? [0, dur]) }, [view?.[0], view?.[1], dur]) // eslint-disable-line react-hooks/exhaustive-deps
  const [x0, x1] = range
  const span = Math.max(x1 - x0, 1)
  const zoomed = x0 > 0 || x1 < dur
  const step = tickStep(span)
  const ticks = useMemo(() => {
    const first = Math.ceil(x0 / step) * step
    return Array.from({ length: Math.floor((x1 - first) / step) + 1 }, (_, i) => first + i * step)
  }, [x0, x1, step])
  const keys = Object.keys(signals).join('|')
  const groups = useMemo(() => laneGroups(Object.keys(signals)), [keys]) // eslint-disable-line react-hooks/exhaustive-deps
  const plotW = box?.width ?? Math.max(width - 76, 1)
  const visible = stunts.filter((s) => s.end_ms >= x0 && s.start_ms <= x1)
  const rows = useMemo(() => packRows(visible, span / Math.max(plotW, 1)), [visible.length, span, plotW]) // eslint-disable-line react-hooks/exhaustive-deps
  const nRows = Math.max(1, ...rows.map((r) => r + 1))

  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const pct = (ms: number) => Math.min(1, Math.max(0, (ms - x0) / span))
  const at = (ms: number) => `calc(var(--pl) + var(--pw) * ${pct(ms)})`
  const wspan = (a: number, b: number) => `calc(var(--pw) * ${Math.max(pct(b) - pct(a), 0)})`
  const vars = { '--pl': `${box?.left ?? 64}px`, '--pw': `${box?.width ?? Math.max(width - 76, 0)}px` } as CSSProperties
  const inView = (ms: number) => ms >= x0 && ms <= x1

  return (
    <div>
      <div className="tl-tools">
        <div className="tl-key">
          <span><i className="key-truth" />truth (hidden from the SUT)</span>
          <span><i className="key-sensed" />what the SUT reads or sends</span>
          <span><i className="key-stunt" />stunt window</span>
          <span><i className="key-cut" />violation</span>
        </div>
        <div className="row">
          {live && <span className="tag" style={{ color: 'var(--cyan)' }}><span className="pulse" aria-hidden />LIVE {tc(playheadMs ?? 0)}</span>}
          <span className="faint xs mono">{tc(x0)} to {tc(x1)}</span>
          {zoomed
            ? <button className="btn btn-sm" onClick={() => setRange(full)}><ZoomOut aria-hidden />Show whole take</button>
            : <span className="faint xs">Drag across a plot to zoom</span>}
        </div>
      </div>
      <div className="tl" ref={root} style={vars}>
        <div className="tl-ruler" aria-hidden>
          {ticks.map((t) => <span key={t} className="tl-tick" style={{ left: at(t) }}>{span < 2000 ? tc(t).slice(3) : tc(t).slice(0, 5)}</span>)}
        </div>

        <div className="tl-lane tl-stunts" style={{ height: 12 + nRows * 24 }}>
          <span className="tl-gutter-label">stunts</span>
          {stunts.length === 0 && <span className="tl-empty" style={{ left: at(x0) }}>&nbsp;No stunts: baseline</span>}
          {visible.map((s, i) => (
            <div key={`${s.idx}-${i}`} className="tl-band" style={{ left: at(s.start_ms), width: wspan(s.start_ms, s.end_ms), top: 6 + rows[i] * 24 }}
              title={`${s.label}: ${tc(s.start_ms)} to ${tc(s.end_ms)}`}>
              <span className="tl-band-label">#{s.idx} {s.label}</span>
            </div>
          ))}
        </div>

        {groups.length === 0 && <div className="tl-lane" style={{ padding: '12px 0 12px var(--pl)' }}><span className="faint small">No signal samples yet.</span></div>}
        {groups.map((g, gi) => (
          <SigLane key={g.key + g.signals.join()} name={g.key} sigs={g.signals} tMs={tMs} signals={signals} range={range}
            ticks={ticks} width={width} syncKey={syncKey} onBox={gi === 0 ? setBox : undefined}
            onZoom={(a, b) => setRange([Math.max(0, a), Math.min(dur, b)])} onReset={() => setRange(full)} />
        ))}

        <div className="tl-props" role="list" aria-label="Requirements over time">
          {props.map((p) => {
            const vs = violations.filter((v) => v.prop === p.name)
            const failed = p.verdict === 'fail' || vs.length > 0
            return (
              <div key={p.name} className="tl-prop" role="listitem">
                <span className={`tl-prop-v ${failed ? 'c-fail' : p.verdict === 'pass' ? 'c-pass' : 'faint'}`}>
                  {failed ? <><Scissors aria-hidden />CUT!</> : p.verdict === 'pass' ? <><Check aria-hidden />PASS</> : '…'}
                </span>
                <span className="tl-prop-name" style={{ left: at(x0) }}>{p.name}</span>
                <span className="tl-prop-track" style={{ left: at(x0), width: wspan(x0, x1) }} />
                {vs.filter((v) => inView(v.t_ms)).map((v, i) => (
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
          {visible.map((s, i) => <span key={i} className="tl-shade" style={{ left: at(s.start_ms), width: wspan(s.start_ms, s.end_ms) }} />)}
          {violations.filter((v) => inView(v.t_ms)).map((v, i) => <span key={i} className="tl-vline" style={{ left: at(v.t_ms) }} />)}
          {playheadMs != null && inView(playheadMs) && <span className="tl-playhead" style={{ left: at(playheadMs) }} />}
        </div>
      </div>
    </div>
  )
}

function SigLane({ name, sigs, tMs, signals, range, ticks, width, syncKey, onBox, onZoom, onReset }: {
  name: string; sigs: string[]; tMs: number[]; signals: Record<string, (number | null)[]>; range: [number, number]; ticks: number[]
  width: number; syncKey: string; onBox?: (b: { left: number; width: number }) => void
  onZoom: (a: number, b: number) => void; onReset: () => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const legend = useRef<HTMLDivElement>(null)
  const plot = useRef<uPlot | null>(null)
  const data = (): uPlot.AlignedData => [tMs, ...sigs.map((s) => signals[s] ?? [])]
  const live = useRef({ ticks, range, onZoom, onReset })
  live.current = { ticks, range, onZoom, onReset }

  useEffect(() => {
    if (!host.current || width <= 0) return
    const grid = { stroke: css('--grid'), width: 1 }
    const font = '11px "IBM Plex Mono", monospace'
    const palette = [css('--sig-1'), css('--sig-2'), css('--sig-3')]
    let sensedN = 0
    const report = (u: uPlot) => onBox?.({ left: u.bbox.left / devicePixelRatio, width: u.bbox.width / devicePixelRatio })
    const u = new uPlot({
      width, height: LANE_H,
      padding: [8, 12, 4, 0],
      scales: { x: { time: false, range: () => live.current.range } },
      cursor: { sync: { key: syncKey }, drag: { x: true, y: false, setScale: false }, points: { size: 6 } },
      select: { show: true, left: 0, top: 0, width: 0, height: 0 },
      legend: { show: true, live: true, mount: (_u, el) => legend.current?.appendChild(el) },
      axes: [
        { show: true, size: 0, stroke: 'transparent', grid, ticks: { show: false }, splits: () => live.current.ticks, values: (_u, v) => v.map(() => '') },
        { size: 64, stroke: css('--tx-3'), font, grid, ticks: { show: false }, gap: 6,
          values: (_u, v) => v.map((x) => (Math.abs(x) >= 1000 ? `${(x / 1000).toFixed(1)}k` : String(+x.toFixed(2)))) },
      ],
      series: [
        { label: 't', value: (_u, v) => (v == null ? '--' : tc(v)) },
        ...sigs.map((s) => {
          const truth = s.startsWith('true_')
          const stroke = truth ? css('--sig-truth') : palette[sensedN++ % palette.length]
          return {
            label: s, stroke, width: truth ? 1.25 : 1.6, dash: truth ? [5, 4] : undefined, spanGaps: false,
            points: { show: false },
            value: (_u: uPlot, v: number | null) => (v == null ? '—' : String(+v.toFixed(3))),
          }
        }),
      ],
      hooks: {
        ready: [report, (uu) => uu.over.addEventListener('dblclick', () => live.current.onReset())],
        setSize: [report],
        setSelect: [(uu) => {
          const { left, width: w } = uu.select
          if (w > 4) live.current.onZoom(uu.posToVal(left, 'x'), uu.posToVal(left + w, 'x'))
          uu.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false)
        }],
      },
    }, data(), host.current)
    plot.current = u
    return () => { u.destroy(); plot.current = null; if (legend.current) legend.current.innerHTML = '' }
    // Rebuild only when structure changes; data and range flow through the effects below.
  }, [sigs.join(), syncKey, width > 0]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { plot.current?.setSize({ width, height: LANE_H }) }, [width])
  useEffect(() => { plot.current?.setData(data()) }, [tMs, signals]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { plot.current?.setScale('x', { min: range[0], max: range[1] }) }, [range[0], range[1]]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="tl-lane tl-sig">
      <div className="tl-sig-head">
        <span className="tl-sig-name">{name}</span>
        <div className="tl-legend" ref={legend} />
      </div>
      <div ref={host} role="img" aria-label={`Plot of ${sigs.join(', ')} over time. Drag to zoom, double-click to reset.`} />
    </div>
  )
}
