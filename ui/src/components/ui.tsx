import { useState, type ReactNode } from 'react'
import { Check, CircleSlash, Copy, OctagonX, Scissors, TriangleExclamationPoint, RefreshCw } from 'lucide-react'
import type { Stunt, TargetKind, Verdict as V } from '../types'
import { hexId, stuntParam, stuntSentence, tc, dur } from '../format'
import type { ApiError } from '../api'

/* ---------------- Verdict: colour + icon + word, always together ---------------- */
const VERDICT: Record<V | 'running', { word: string; cls: string; Icon: typeof Check | null }> = {
  pass: { word: 'PASS', cls: 'v-pass', Icon: Check },
  fail: { word: 'CUT!', cls: 'v-fail', Icon: Scissors },
  crash: { word: 'CRASH', cls: 'v-crash', Icon: OctagonX },
  invalid: { word: 'INVALID', cls: 'v-invalid', Icon: CircleSlash },
  error: { word: 'ERROR', cls: 'v-error', Icon: TriangleExclamationPoint },
  running: { word: 'ROLLING', cls: 'v-running', Icon: null },
}

export function Verdict({ v, size = 'sm' }: { v: V | string | null; size?: 'sm' | 'lg' }) {
  const m = VERDICT[(v ?? 'running') as V] ?? { word: String(v).toUpperCase(), cls: 'v-invalid', Icon: CircleSlash }
  return (
    <span className={`verdict verdict-${size} ${m.cls}`}>
      {m.Icon ? <m.Icon aria-hidden /> : <span className="rec-dot" aria-hidden />}
      <span>{m.word}</span>
    </span>
  )
}

/* ---------------- Stunt chip: hazard swatch + type + where/when ---------------- */
export function StuntChip({ s, idx }: { s: Stunt; idx?: number }) {
  const param = stuntParam(s)
  return (
    <span className="chip" title={stuntSentence(s)}>
      <span className="chip-swatch" aria-hidden />
      {idx != null && <span className="chip-idx">#{idx}</span>}
      <span className="chip-type">{s.type}</span>
      <span className="chip-meta">
        {s.channel}{s.can_id != null ? `·${hexId(s.can_id)}` : ''}{s.signal ? `·${s.signal}` : ''}
        {param ? ` ${param}` : ''}
      </span>
      <span className="chip-time">{tc(s.start_ms)}<span className="faint">+{dur(s.duration_ms)}</span></span>
    </span>
  )
}

export function StuntChips({ stunts, empty = 'no stunts · baseline' }: { stunts: Stunt[]; empty?: string }) {
  if (!stunts?.length) return <span className="chip chip-empty">{empty}</span>
  return <span className="chips">{stunts.map((s, i) => <StuntChip key={i} s={s} />)}</span>
}

/* ---------------- Target kind label: sim is never passed off as QNX ---------------- */
export function KindBadge({ kind, qnx, arch }: { kind: TargetKind; qnx?: string | null; arch?: string | null }) {
  if (kind === 'sim') return <span className="kind kind-sim" title="Host simulator. Not QNX. Times are virtual.">SIMULATED TARGET · VIRTUAL TIME</span>
  if (kind === 'qnx') return <span className="kind kind-qnx">QNX {qnx ?? '?'}{arch ? ` · ${arch}` : ''}</span>
  return <span className="kind">KIND UNKNOWN · PING TO IDENTIFY</span>
}

export function StatusDot({ status }: { status: string }) {
  const label = status === 'online' ? 'Online' : status === 'offline' ? 'Offline' : 'Not checked'
  return <span className={`dot dot-${status}`} role="img" aria-label={label} title={label} />
}

/* ---------------- Copy button with announced feedback ---------------- */
export function CopyButton({ text, label, className = 'btn', icon = true }: { text: string; label: string; className?: string; icon?: boolean }) {
  const [state, setState] = useState<'idle' | 'ok' | 'err'>('idle')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setState('ok')
    } catch {
      setState('err')
    }
    setTimeout(() => setState('idle'), 1600)
  }
  return (
    <button type="button" className={className} onClick={copy}>
      {icon && (state === 'ok' ? <Check aria-hidden /> : <Copy aria-hidden />)}
      <span>{state === 'ok' ? 'Copied' : state === 'err' ? 'Copy blocked' : label}</span>
      <span className="sr-only" aria-live="polite">{state === 'ok' ? `${label}: copied to clipboard` : ''}</span>
    </button>
  )
}

/* ---------------- States ---------------- */
export function ErrorPanel({ error, onRetry, title }: { error: ApiError | Error; onRetry?: () => void; title?: string }) {
  const e = error as ApiError
  return (
    <div className="state state-error" role="alert">
      <TriangleExclamationPoint aria-hidden className="state-icon" />
      <div className="grow">
        <div className="state-title">{title ?? (e.status === 404 ? 'Not found' : 'Something went wrong')}</div>
        <p>{e.message}{e.code && e.code !== 'E_NET' && e.code !== 'E_UNKNOWN' ? <span className="faint mono xs"> · {e.code}</span> : null}</p>
        {e.hint && <p className="hint"><Hinted text={e.hint} /></p>}
      </div>
      {onRetry && <button className="btn btn-sm" onClick={onRetry}><RefreshCw aria-hidden />Retry</button>}
    </div>
  )
}

/** Renders `backticked` spans in API hints as inline code. */
export function Hinted({ text }: { text: string }) {
  return <>{text.split(/(`[^`]+`)/).map((p, i) => p.startsWith('`') && p.endsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : p)}</>
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="state state-empty">
      <div className="empty-frame" aria-hidden><span /><span /><span /></div>
      <div className="state-title">{title}</div>
      {children && <p className="muted">{children}</p>}
      {action && <div className="row" style={{ marginTop: 12 }}>{action}</div>}
    </div>
  )
}

/** Skeleton "film frames" — loading placeholder. */
export function Frames({ n = 3, h = 64, label = 'Loading' }: { n?: number; h?: number; label?: string }) {
  return (
    <div className="frames" role="status" aria-label={label}>
      {Array.from({ length: n }, (_, i) => <div key={i} className="frame-skel" style={{ height: h, animationDelay: `${i * 120}ms` }} />)}
    </div>
  )
}

export function Stat({ label, children, sub }: { label: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className="stat-v num">{children}</div>
      {sub != null && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

export function PageHead({ eyebrow, title, children }: { eyebrow: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1 className="display">{title}</h1>
      </div>
      {children && <div className="row wrap">{children}</div>}
    </header>
  )
}
