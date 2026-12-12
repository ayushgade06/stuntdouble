import { useState, type ReactNode, type ButtonHTMLAttributes } from 'react'
import { Tooltip } from 'radix-ui'
import {
  Bot, Check, ChevronRight, CircleSlash, Copy, Gavel, Inbox, OctagonX, RefreshCw, Scissors, TriangleAlert, FlaskConical,
} from 'lucide-react'
import type { Stunt, TargetKind, Verdict as V } from '../types'
import { dur, hexId, stuntParam, stuntSentence, tc } from '../format'
import { REPLAY, type ApiError } from '../api'
import { href } from '../router'
import { highlight } from '../highlight'

/* ---------------- Verdict: colour + icon + word, always together ---------------- */
const VERDICT: Record<V | 'running', { word: string; cls: string; Icon: typeof Check | null }> = {
  pass: { word: 'PASS', cls: 'v-pass', Icon: Check },
  fail: { word: 'CUT!', cls: 'v-fail', Icon: Scissors },
  crash: { word: 'CRASH', cls: 'v-crash', Icon: OctagonX },
  invalid: { word: 'INVALID', cls: 'v-invalid', Icon: CircleSlash },
  error: { word: 'ERROR', cls: 'v-error', Icon: TriangleAlert },
  running: { word: 'ROLLING', cls: 'v-running', Icon: null },
}

export function Verdict({ v, size = 'sm' }: { v: V | string | null; size?: 'sm' | 'lg' }) {
  const m = VERDICT[(v ?? 'running') as V] ?? { word: String(v).toUpperCase(), cls: 'v-invalid', Icon: CircleSlash }
  return (
    <span className={`verdict verdict-${size} ${m.cls}`}>
      {m.Icon ? <m.Icon aria-hidden /> : <span className="pulse" aria-hidden />}
      <span>{m.word}</span>
    </span>
  )
}

const STATUS: Record<string, string> = { running: 'Running', finished: 'Finished', stopped: 'Stopped', error: 'Error' }
export function CampaignStatus({ status }: { status: string }) {
  return <span className={`status status-${status}`}><i aria-hidden />{STATUS[status] ?? status}</span>
}

export function Purpose({ p }: { p: string }) {
  return <span className={`purpose purpose-${p}`}>{p}</span>
}

/* ---------------- Stunt chip: hatched swatch + type + where/when ---------------- */
export function StuntChip({ s, idx }: { s: Stunt; idx?: number }) {
  const param = stuntParam(s)
  return (
    <Tip content={stuntSentence(s)}>
      <span className="chip" tabIndex={0}>
        <span className="chip-swatch" aria-hidden />
        <span className="chip-type">{idx != null ? `#${idx} ` : ''}{s.type}</span>
        <span className="chip-meta">
          {s.channel}{s.can_id != null ? ` ${hexId(s.can_id)}` : ''}{s.signal ? ` ${s.signal}` : ''}{param ? ` ${param}` : ''}
        </span>
        <span className="chip-time">{tc(s.start_ms)}+{dur(s.duration_ms)}</span>
      </span>
    </Tip>
  )
}

export function StuntChips({ stunts, empty = 'baseline: no stunts' }: { stunts: Stunt[]; empty?: string }) {
  if (!stunts?.length) return <span className="chip chip-empty">{empty}</span>
  return <span className="chips">{stunts.map((s, i) => <StuntChip key={i} s={s} />)}</span>
}

/* ---------------- Target kind: the simulator is never passed off as QNX ---------------- */
export function KindBadge({ kind, qnx, arch }: { kind: TargetKind; qnx?: string | null; arch?: string | null }) {
  if (kind === 'sim') {
    return <Tip content={<><b>Host simulator.</b> Same protocol, fault engine and oracle as the QNX daemon, but virtual time. Not QNX; no real-time claims.</>}>
      <span className="tag tag-sim" tabIndex={0}>SIM · virtual time</span>
    </Tip>
  }
  if (kind === 'qnx') return <span className="tag tag-qnx">QNX {qnx ?? '?'}{arch ? ` ${arch}` : ''}</span>
  return <span className="tag">kind unknown</span>
}

export function StatusDot({ status }: { status: string }) {
  const label = status === 'online' ? 'Online' : status === 'offline' ? 'Offline' : 'Not checked'
  return <span className={`dot dot-${status}`} role="img" aria-label={label} title={label} />
}

/* ---------------- Who decides what ---------------- */
export function Authority({ who }: { who: 'ai' | 'oracle' | 'ddmin' }) {
  if (who === 'ai') return <span className="auth auth-ai"><Bot aria-hidden />Stunt Coordinator · proposes</span>
  if (who === 'oracle') return <span className="auth auth-oracle"><Gavel aria-hidden />Oracle · decides</span>
  return <span className="auth auth-ddmin"><Scissors aria-hidden />ddmin · minimises</span>
}

/* ---------------- Tooltips & glossary ---------------- */
export function Tip({ content, children, side = 'top' }: { content: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <Tooltip.Root delayDuration={250}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tip" side={side} sideOffset={6} collisionPadding={8}>
          {content}
          <Tooltip.Arrow className="tip-arrow" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

export const GLOSSARY = {
  scene: 'A YAML file describing the world: data source, channels, signals, the SUT, the requirements and the fault search space.',
  reel: 'The compiled binary form of a scene, uploaded to the target. Truth records ride along but never reach the SUT.',
  take: 'One replay of a scene with a fixed set of stunts and a seed. Bit-for-bit reproducible.',
  stunt: 'A fault injected below the application in a time window: drop, stuck, noise, bias, delay, bitflip, flood or skew.',
  campaign: 'A budgeted search for failures (AI or seeded random), followed by minimisation and 10× verification.',
  cut: 'The Cut: the smallest scenario that still breaks the requirement, reproduced N/N, as a scene file plus one command.',
  oracle: 'Deterministic C code on the target that checks requirements against hidden ground truth. It alone decides PASS or CUT!.',
  ddmin: "Zeller's delta debugging: removes stunts and shrinks windows and magnitudes while the failure persists. Every step is a real take.",
  margin: 'Slack left before a requirement breaks. Positive = time to spare; negative = how late the SUT was.',
  coordinator: 'Claude, via tool use. It reads the scene and the SUT specification (not the source), states a hypothesis, and proposes stunts. It never decides verdicts.',
  sut: 'System under test: the unmodified application binary, reading the same device paths it reads in the vehicle.',
} as const

export function Term({ k, children }: { k: keyof typeof GLOSSARY; children: ReactNode }) {
  return <Tip content={GLOSSARY[k]}><span className="term" tabIndex={0}>{children}</span></Tip>
}

/* ---------------- Mutating action: disabled, with the reason, in the read-only replay ---------------- */
export function ActionButton({ children, disabled, reason, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { reason?: string }) {
  const why = REPLAY ? 'Read-only replay of a recorded session. Run `sd serve` locally to do this.' : reason
  if (REPLAY || (disabled && why)) {
    return (
      <Tip content={<Hinted text={why ?? ''} />}>
        <span tabIndex={0} style={{ display: 'inline-flex' }}>
          <button {...rest} disabled aria-disabled="true">{children}</button>
        </span>
      </Tip>
    )
  }
  return <button {...rest} disabled={disabled}>{children}</button>
}

/* ---------------- Copy with announced feedback ---------------- */
export function CopyButton({ text, label = 'Copy', className = 'btn btn-sm', iconOnly = false }: { text: string; label?: string; className?: string; iconOnly?: boolean }) {
  const [state, setState] = useState<'idle' | 'ok' | 'err'>('idle')
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('ok') } catch { setState('err') }
    setTimeout(() => setState('idle'), 1600)
  }
  const word = state === 'ok' ? 'Copied' : state === 'err' ? 'Copy blocked' : label
  return (
    <button type="button" className={`${className}${iconOnly ? ' btn-icon' : ''}`} onClick={copy} aria-label={iconOnly ? label : undefined} title={iconOnly ? word : undefined}>
      {state === 'ok' ? <Check aria-hidden className="c-pass" /> : <Copy aria-hidden />}
      {!iconOnly && <span>{word}</span>}
      <span className="sr-only" aria-live="polite">{state === 'ok' ? `${label}: copied to clipboard` : ''}</span>
    </button>
  )
}

/** A shell command on one line, with copy. */
export function CmdLine({ cmd, label = 'Copy command' }: { cmd: string; label?: string }) {
  return (
    <div className="cmdline">
      <span className="tk-prompt" aria-hidden>$</span>
      <code>{cmd}</code>
      <CopyButton text={cmd} label={label} iconOnly className="btn btn-sm btn-ghost" />
    </div>
  )
}

/** Highlighted, copyable code. */
export function CodeBlock({ code, lang, title, maxHeight = true, download }: { code: string; lang?: string; title?: ReactNode; maxHeight?: boolean; download?: string }) {
  const toks = highlight(code, lang)
  return (
    <div className="code">
      <div className="code-head">
        <span>{title ?? lang ?? 'text'}</span>
        <span className="row" style={{ gap: 2 }}>
          {download && <DownloadText text={code} filename={download} />}
          <CopyButton text={code} label="Copy" className="btn btn-sm btn-ghost" />
        </span>
      </div>
      <div className={maxHeight ? 'code-scroll' : undefined}>
        <pre><code>{toks.map((t, i) => (t.c ? <span key={i} className={`tk-${t.c}`}>{t.v}</span> : t.v))}</code></pre>
      </div>
    </div>
  )
}

/** Download a string the page already holds (no server round-trip). */
export function DownloadText({ text, filename, label = 'Download', className = 'btn btn-sm btn-ghost' }: { text: string; filename: string; label?: string; className?: string }) {
  const save = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: filename })
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <button type="button" className={className} onClick={save}><DownloadIcon />{label}</button>
}
const DownloadIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 15V3" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" />
  </svg>
)

export function ReproCells({ k, n, small }: { k: number; n: number; small?: boolean }) {
  return (
    <span className={`repro-cells ${small ? 'repro-cells-sm' : ''}`} role="img" aria-label={`Reproduced ${k} of ${n} runs`}>
      {Array.from({ length: n }, (_, j) => <i key={j} className={j < k ? 'on' : ''} />)}
    </span>
  )
}

/* ---------------- States ---------------- */
export function ErrorPanel({ error, onRetry, title }: { error: ApiError | Error; onRetry?: () => void; title?: string }) {
  const e = error as ApiError
  return (
    <div className="state state-error" role="alert">
      <TriangleAlert aria-hidden className="state-icon" />
      <div className="grow">
        <div className="state-title">{title ?? (e.status === 404 ? 'Not found' : 'Something went wrong')}</div>
        <p className="small">{e.message}{e.code && e.code !== 'E_NET' && e.code !== 'E_UNKNOWN' ? <span className="faint mono xs"> ({e.code})</span> : null}</p>
        {e.hint && <p className="hint"><Hinted text={e.hint} /></p>}
      </div>
      {onRetry && <button className="btn btn-sm" onClick={onRetry}><RefreshCw aria-hidden />Retry</button>}
    </div>
  )
}

/** Renders `backticked` spans as inline code. */
export function Hinted({ text }: { text: string }) {
  return <>{text.split(/(`[^`]+`)/).map((p, i) => p.startsWith('`') && p.endsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : p)}</>
}

export function Empty({ title, children, action, icon }: { title: string; children?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon" aria-hidden>{icon ?? <Inbox />}</div>
      <div className="state-title">{title}</div>
      {children && <p className="muted small">{children}</p>}
      {action && <div className="row" style={{ marginTop: 10 }}>{action}</div>}
    </div>
  )
}

export function Skeleton({ n = 3, h = 40, label = 'Loading' }: { n?: number; h?: number; label?: string }) {
  return (
    <div className="skel-stack" role="status" aria-label={label}>
      {Array.from({ length: n }, (_, i) => <div key={i} className="skel" style={{ height: h, animationDelay: `${i * 90}ms` }} />)}
    </div>
  )
}

export function Stat({ label, children, sub }: { label: ReactNode; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className="stat-v num">{children}</div>
      {sub != null && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

export type Crumb = [label: ReactNode, to?: (string | number)[]]
export function PageHead({ crumbs, title, lede, children }: { crumbs?: Crumb[]; title?: ReactNode; lede?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div className="grow">
        {crumbs && (
          <nav className="crumbs" aria-label="Breadcrumb">
            {crumbs.map(([label, to], i) => (
              <span key={i} className="row" style={{ gap: 6 }}>
                {i > 0 && <ChevronRight aria-hidden />}
                {to ? <a href={href(...to)}>{label}</a> : <span aria-current="page">{label}</span>}
              </span>
            ))}
          </nav>
        )}
        {title && <h1 className="t-title">{title}</h1>}
        {lede && <p className="t-lede">{lede}</p>}
      </div>
      {children && <div className="row wrap">{children}</div>}
    </header>
  )
}

export function SimNote({ what = 'take' }: { what?: string }) {
  return (
    <div className="note note-sim" role="note">
      <FlaskConical aria-hidden />
      <span><b>Simulated target, virtual time.</b> This {what} ran in the host simulator: same protocol, fault engine, oracle and SUT logic as the QNX daemon, but not on QNX. Timing figures are virtual, not real-time measurements.</span>
    </div>
  )
}
