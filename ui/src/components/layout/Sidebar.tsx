import { Blocks, BookOpen, ChartColumn, Crosshair, Film, LayoutDashboard, Scissors, Server, ScrollText } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useHealth } from '../../api'
import { href } from '../../router'

export const NAV: { group: string; items: { key: string; label: string; Icon: LucideIcon }[] }[] = [
  { group: 'Workbench', items: [
    { key: '', label: 'Overview', Icon: LayoutDashboard },
    { key: 'scenes', label: 'Scenes', Icon: ScrollText },
    { key: 'campaigns', label: 'Campaigns', Icon: Crosshair },
    { key: 'takes', label: 'Takes', Icon: Film },
    { key: 'cuts', label: 'The Cuts', Icon: Scissors },
  ] },
  { group: 'Evidence', items: [{ key: 'bench', label: 'Benchmark', Icon: ChartColumn }] },
  { group: 'Learn', items: [
    { key: 'architecture', label: 'Architecture', Icon: Blocks },
    { key: 'codelab', label: 'Codelab: Fake a sensor', Icon: BookOpen },
  ] },
  { group: 'System', items: [{ key: 'targets', label: 'Targets', Icon: Server }] },
]

export function BrandMark() {
  // Two figures, offset: the actor (solid) and the stunt double (hatched amber) who takes the hit.
  return (
    <svg className="brand-mark" viewBox="0 0 26 26" aria-hidden>
      <defs>
        <pattern id="bm-hatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="1.4" height="3" fill="var(--amber)" />
        </pattern>
      </defs>
      <rect x="1" y="1" width="16" height="16" rx="3.5" fill="var(--tx)" />
      <rect x="9" y="9" width="16" height="16" rx="3.5" fill="var(--bg-sunk)" stroke="var(--amber)" strokeWidth="1.5" />
      <rect x="11" y="11" width="12" height="12" rx="2" fill="url(#bm-hatch)" />
    </svg>
  )
}

export function Sidebar({ section, counts, open, onNavigate }: {
  section: string; counts: Record<string, { n: number; cut?: boolean } | undefined>; open: boolean; onNavigate: () => void
}) {
  const health = useHealth()
  return (
    <nav className={`side ${open ? 'open' : ''}`} aria-label="Primary" onClick={(e) => { if ((e.target as HTMLElement).closest('a')) onNavigate() }}>
      <a className="brand" href={href()} aria-label="StuntDouble overview">
        <BrandMark />
        <span className="brand-name">StuntDouble<span className="brand-sub">Real-time testing workbench</span></span>
      </a>
      {NAV.map((g) => (
        <div key={g.group} className="nav-group">
          <div className="nav-head">{g.group}</div>
          {g.items.map(({ key, label, Icon }) => {
            const c = counts[key]
            return (
              <a key={key} href={href(...(key ? [key] : []))} className="nav-item" aria-current={section === key ? 'page' : undefined}>
                <Icon aria-hidden />
                <span>{label}</span>
                {c && <span className={`nav-count ${c.cut ? 'cut' : ''}`}>{c.n}</span>}
              </a>
            )
          })}
        </div>
      ))}
      <div className="side-foot" aria-live="polite">
        {health === undefined && <span className="faint">Contacting host…</span>}
        {health === null && (
          <>
            <div className="row"><span className="dot dot-offline" aria-hidden />Host unreachable</div>
            <div className="faint">Start it with <code>sd serve</code></div>
          </>
        )}
        {health && (
          <>
            <div className="row"><span className="dot dot-online" aria-hidden />Host <span className="mono">v{health.version}</span></div>
            <div className="row faint" title={health.anthropic_key ? `Model ${health.default_model}` : 'ANTHROPIC_API_KEY is not set on the host'}>
              <span className="dot" style={{ background: health.anthropic_key ? 'var(--ai)' : 'var(--line-3)' }} aria-hidden />
              Coordinator: {health.anthropic_key ? <span className="mono">{health.default_model}</span> : 'no API key'}
            </div>
            <div className="row faint">
              <span className="dot" style={{ background: health.sim_lib ? 'var(--amber)' : 'var(--line-3)' }} aria-hidden />
              Simulator: {health.sim_lib ? 'built' : 'not built'}
            </div>
          </>
        )}
      </div>
    </nav>
  )
}
