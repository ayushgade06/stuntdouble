// Pure derivations over real API data and the repo's own docs (no React). Exercised by src/selfcheck.ts.
import type { Finding, PropResult, Stunt, Take } from './types'

/** CLI form of a stunt, as `sd take run --stunt` parses it (host/stuntdouble/scene.py parse_stunt_cli). */
export function stuntCli(s: Stunt): string {
  const parts: string[] = [`type=${s.type}`, `channel=${s.channel}`]
  if (s.can_id != null) parts.push(`can_id=0x${s.can_id.toString(16)}`)
  if (s.signal) parts.push(`signal=${s.signal}`)
  parts.push(`start_ms=${s.start_ms}`, `duration_ms=${s.duration_ms}`)
  const opt = ['p', 'sigma', 'offset', 'drift', 'delay_ms', 'jitter_ms', 'k', 'rate_hz', 'pattern', 'skew_ms'] as const
  for (const k of opt) if (s[k] != null) parts.push(`${k}=${s[k]}`)
  if (s.axes) parts.push(`axes=${Array.isArray(s.axes) ? s.axes.join('+') : s.axes}`)
  return parts.join(',')
}

/** One command that re-runs a stored take: same scene, SUT, seed and stunts. */
export function takeCommand(t: Pick<Take, 'scene_id' | 'sut' | 'seed' | 'stunts'>, targetName = 'sim'): string {
  const bits = ['sd take run', t.scene_id, '--target', targetName]
  if (t.sut) bits.push('--sut', t.sut)
  bits.push('--seed', String(t.seed))
  for (const s of t.stunts ?? []) bits.push('--stunt', `"${stuntCli(s)}"`)
  return bits.join(' ')
}

/** The Cut's scene id: its file name without .scene.yaml (cut_path may use either slash). */
export const cutSceneId = (f: Pick<Finding, 'cut_path'>) => f.cut_path.split(/[\\/]/).pop()!.replace(/\.scene\.ya?ml$/, '')

export interface FixRun { sut: string; take: Take; prop: PropResult | undefined }
/** Manual replays of a Cut's scene (e.g. against the buggy and the fixed SUT): latest take per SUT. */
export function cutReplays(f: Finding, takes: Take[]): FixRun[] {
  const id = cutSceneId(f)
  const bySut = new Map<string, Take>()
  for (const t of takes) {
    if (t.scene_id !== id || t.purpose !== 'manual' || !t.sut || t.verdict == null) continue
    const prev = bySut.get(t.sut)
    if (!prev || prev.started_at < t.started_at) bySut.set(t.sut, t)
  }
  return [...bySut.values()].sort((a, b) => (a.sut! < b.sut! ? -1 : 1))
    .map((take) => ({ sut: take.sut!, take, prop: take.props.find((p) => p.name === f.prop) }))
}

export interface BenchRow { strategy: string; found: number; of: number; median: number | null; min: number | null; max: number | null; perSeed: (number | null)[] }
export interface Bench { title: string; meta: string; rows: BenchRow[]; notes: string[] }

/** Parses docs/demo/bench.md (written by `sd bench search`). Not-found seeds ("—") become null. */
export function parseBench(md: string): Bench {
  const lines = md.replace(/\r\n?/g, '\n').split('\n')
  const title = (lines.find((l) => l.startsWith('# ')) ?? '').replace(/^#\s+/, '')
  const meta = lines.find((l) => /^Target:/.test(l)) ?? ''
  const n = (s: string) => (/^\d+(\.\d+)?$/.test(s.trim()) ? Number(s.trim()) : null)
  const rows: BenchRow[] = []
  for (const l of lines) {
    const c = l.split('|').map((x) => x.trim())
    if (c.length < 6 || !/^\d+\/\d+$/.test(c[2])) continue
    const [found, of] = c[2].split('/').map(Number)
    const [median, min, max] = c[3].split('/').map(n)
    rows.push({ strategy: c[1], found, of, median, min, max, perSeed: c[4].split(',').map(n) })
  }
  const notes = lines.filter((l) => l && !l.startsWith('#') && !l.startsWith('|') && !/^Target:/.test(l))
  return { title, meta, rows, notes }
}

export interface Step { title: string; slug: string; duration: string | null; body: string }
export interface Codelab { meta: Record<string, string>; title: string; steps: Step[] }

export const slug = (s: string) => s.toLowerCase().replace(/[`*]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Splits a Google-Codelabs-format Markdown file into its front matter, title and `## ` steps. */
export function parseCodelab(md: string): Codelab {
  const lines = md.replace(/\r\n?/g, '\n').split('\n')
  const meta: Record<string, string> = {}
  let i = 0
  for (; i < lines.length && !lines[i].startsWith('# '); i++) {
    const m = /^(\w+):\s*(.*)$/.exec(lines[i])
    if (m) meta[m[1]] = m[2]
  }
  const title = (lines[i] ?? '').replace(/^#\s+/, '')
  const steps: Step[] = []
  let cur: { title: string; body: string[] } | null = null
  let fence = false
  for (const l of lines.slice(i + 1)) {
    if (/^```/.test(l)) fence = !fence
    if (!fence && l.startsWith('## ')) {
      if (cur) steps.push(done(cur))
      cur = { title: l.slice(3).trim(), body: [] }
    } else cur?.body.push(l)
  }
  if (cur) steps.push(done(cur))
  return { meta, title, steps }
}
function done(c: { title: string; body: string[] }): Step {
  const d = c.body.findIndex((l) => /^Duration:\s*/.test(l))
  const duration = d >= 0 ? c.body[d].replace(/^Duration:\s*/, '').trim() : null
  const body = c.body.filter((_, j) => j !== d).join('\n').trim()
  return { title: c.title, slug: slug(c.title), duration, body }
}

/** "3:00" → 180 (seconds). */
export const durationSec = (d: string | null) => {
  const m = /^(\d+):(\d{2})$/.exec(d ?? '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0
}

/** Elapsed wall time between two ISO timestamps, e.g. "55.7 s" or "3 min 12 s". */
export function elapsed(a: string | null | undefined, b: string | null | undefined): string {
  if (!a || !b) return '—'
  const ms = new Date(b).getTime() - new Date(a).getTime()
  if (!Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 60000) return `${(ms / 1000).toFixed(1)} s`
  const m = Math.floor(ms / 60000)
  return `${m} min ${Math.round((ms % 60000) / 1000)} s`
}

/** The time span a set of stunts covers, or null. */
export function stuntSpan(stunts: Stunt[]): [number, number] | null {
  if (!stunts.length) return null
  return [Math.min(...stunts.map((s) => s.start_ms)), Math.max(...stunts.map((s) => s.start_ms + s.duration_ms))]
}

/** JSON.parse that keeps 64-bit take seeds exact: JS numbers round past 2^53 (8388262126954591330 → …591000), which
 * would make every displayed seed and replay command wrong. Seeds of 16+ digits are kept as strings. */
export const parseJson = (text: string): unknown => JSON.parse(text.replace(/("seed"\s*:\s*)(-?\d{16,})/g, '$1"$2"'))
