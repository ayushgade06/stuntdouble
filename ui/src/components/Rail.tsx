import { Crosshair, Film, Projector, ScrollText } from 'lucide-react'
import { useHealth } from '../api'
import { href } from '../router'

const NAV = [
  { key: '', label: 'Set', sub: 'targets · call sheet', Icon: Projector },
  { key: 'scenes', label: 'Scenes', sub: 'scenarios', Icon: ScrollText },
  { key: 'campaigns', label: 'Campaigns', sub: 'fault search', Icon: Crosshair },
  { key: 'takes', label: 'Takes', sub: 'every run', Icon: Film },
]

export function Rail({ section }: { section: string }) {
  const health = useHealth()
  return (
    <nav className="rail" aria-label="Primary">
      <a className="brand" href={href()} aria-label="StuntDouble — Stunt Board home">
        <span className="brand-stick" aria-hidden />
        <span className="brand-word">Stunt<b>Double</b></span>
        <span className="brand-sub">Stunt Board</span>
      </a>
      <ul className="nav">
        {NAV.map(({ key, label, sub, Icon }) => (
          <li key={label}>
            <a href={href(...(key ? [key] : []))} className="nav-item" aria-current={section === key ? 'page' : undefined}>
              <Icon aria-hidden />
              <span>
                <span className="nav-label">{label}</span>
                <span className="nav-sub">{sub}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      <div className="rail-foot" aria-live="polite">
        {health === undefined && <span className="faint">Contacting host…</span>}
        {health === null && (
          <>
            <div className="row"><span className="dot dot-offline" aria-hidden /><span>Host unreachable</span></div>
            <div className="faint">Run <code>sd serve</code></div>
          </>
        )}
        {health && (
          <>
            <div className="row"><span className="dot dot-online" aria-hidden /><span>Host v{health.version}</span></div>
            <div className="faint" title={health.anthropic_key ? `Model ${health.default_model}` : 'ANTHROPIC_API_KEY not set on the host'}>
              Coordinator: {health.anthropic_key ? health.default_model : 'no API key'}
            </div>
            <div className="faint">Simulator: {health.sim_lib ? 'available' : 'not built'}</div>
          </>
        )}
      </div>
    </nav>
  )
}
