// Pure formatting helpers (no React) — exercised by src/selfcheck.ts.
import type { Stunt, Take, PropResult } from './types'

const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, '0')

/** Timecode: 11800 → "00:11.800" (mm:ss.mmm). */
export function tc(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '--:--.---'
  const neg = ms < 0
  const a = Math.abs(Math.round(ms))
  return `${neg ? '-' : ''}${pad(a / 60000)}:${pad((a / 1000) % 60)}.${pad(a % 1000, 3)}`
}

/** Human duration: 180 → "180 ms", 30000 → "30.0 s". */
export function dur(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—'
  if (Math.abs(ms) < 1000) return `${Math.round(ms)} ms`
  if (Math.abs(ms) < 600000) return `${(ms / 1000).toFixed(1)} s`
  return `${(ms / 60000).toFixed(1)} min`
}

export function num(v: number | null | undefined, digits = 0): string {
  if (v == null || !Number.isFinite(v)) return '—'
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** Signed margin with unit: (38, "ms") → "+38 ms"; uses a true minus sign. */
export function margin(v: number | null | undefined, unit?: string | null): string {
  if (v == null || !Number.isFinite(v)) return '—'
  const r = Math.abs(v) >= 100 ? Math.round(Math.abs(v)) : +Math.abs(v).toFixed(2)
  return `${v < 0 ? '−' : '+'}${r}${unit ? ` ${unit}` : ''}`
}

export function when(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export const takeNo = (i: number | null | undefined) => (i == null ? '--' : pad(i, 2))

export const hexId = (id: number | null | undefined) => (id == null ? '' : `0x${id.toString(16).toUpperCase().padStart(3, '0')}`)

const target = (s: Stunt) => {
  const bits = [s.channel]
  if (s.can_id != null) bits.push(`frame ${hexId(s.can_id)}`)
  if (s.signal) bits.push(`signal ${s.signal}`)
  if (s.axes) bits.push(`axes ${Array.isArray(s.axes) ? s.axes.join('') : s.axes}`)
  return bits.join(' ')
}

/** A readable sentence for a stunt: "Freeze can0 frame 0x120 for 180 ms from 00:11.800." */
export function stuntSentence(s: Stunt): string {
  const on = target(s)
  const window = `for ${dur(s.duration_ms)} from ${tc(s.start_ms)}`
  let what: string
  switch (s.type) {
    case 'drop': what = s.p != null && s.p < 1 ? `Drop ${Math.round(s.p * 100)}% of ${on} records` : `Drop every ${on} record`; break
    case 'stuck': what = `Freeze ${on} at its last value`; break
    case 'noise': what = `Add Gaussian noise${s.sigma != null ? ` (σ ${s.sigma})` : ''} to ${on}`; break
    case 'bias': what = `Bias ${on}${s.offset != null ? ` by ${s.offset}` : ''}${s.drift ? `, drifting ${s.drift}/s` : ''}`; break
    case 'delay': what = `Delay ${on}${s.delay_ms != null ? ` by ${s.delay_ms} ms` : ''}${s.jitter_ms ? ` ± ${s.jitter_ms} ms jitter` : ''}`; break
    case 'bitflip': what = `Flip ${s.k ?? 1} bit${(s.k ?? 1) === 1 ? '' : 's'} in ${on}${s.p != null && s.p < 1 ? ` (p ${s.p})` : ''}`; break
    case 'flood': what = `Flood ${on}${s.rate_hz != null ? ` at ${num(s.rate_hz)} Hz` : ''}`; break
    case 'skew': what = `Skew ${on} timestamps${s.skew_ms != null ? ` by ${s.skew_ms} ms` : ''}`; break
    default: what = `${String((s as Stunt).type)} on ${on}`
  }
  return `${what} ${window}.`
}

/** Compact parameter string for a chip, e.g. "σ 0.5" / "+40 ms". */
export function stuntParam(s: Stunt): string {
  switch (s.type) {
    case 'drop': return s.p != null ? `p ${s.p}` : ''
    case 'noise': return s.sigma != null ? `σ ${s.sigma}` : ''
    case 'bias': return s.offset != null ? `${s.offset >= 0 ? '+' : ''}${s.offset}` : ''
    case 'delay': return s.delay_ms != null ? `+${s.delay_ms} ms` : ''
    case 'bitflip': return s.k != null ? `k ${s.k}` : ''
    case 'flood': return s.rate_hz != null ? `${s.rate_hz} Hz` : ''
    case 'skew': return s.skew_ms != null ? `${s.skew_ms} ms` : ''
    default: return ''
  }
}

/**
 * Worst margin of a named prop in a take, or across props when `prop` is null. Margins in different units are not
 * comparable, so across props: the most negative *failing* prop wins; otherwise the smallest ms margin.
 */
export function worstMargin(t: Pick<Take, 'props'>, prop: string | null): PropResult | null {
  const ps = (t.props ?? []).filter((p) => p.margin != null && (!prop || p.name === prop))
  const pool = prop ? ps : ps.filter((p) => p.verdict === 'fail').length ? ps.filter((p) => p.verdict === 'fail')
    : ps.filter((p) => p.margin_unit === 'ms').length ? ps.filter((p) => p.margin_unit === 'ms') : ps
  return pool.reduce<PropResult | null>((a, p) => (!a || (p.margin as number) < (a.margin as number) ? p : a), null)
}

/**
 * Group signal names into timeline lanes so truth and sensed views of the same quantity share a lane:
 * true_distance + radar_distance → "distance"; brake → "brake".
 */
export function laneGroups(signals: string[]): { key: string; signals: string[] }[] {
  const groups = new Map<string, string[]>()
  for (const s of signals) {
    const key = s.replace(/^true_/, '').split('_').pop() || s
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(s)
  }
  return [...groups].map(([key, sigs]) => ({
    key,
    signals: sigs.sort((a, b) => Number(b.startsWith('true_')) - Number(a.startsWith('true_'))),
  }))
}

/** "Nice" tick step for a time axis spanning `span` ms with roughly `target` ticks. */
export function tickStep(span: number, target = 8): number {
  const steps = [100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 15000, 30000, 60000, 120000, 300000]
  return steps.find((s) => span / s <= target) ?? 600000
}
