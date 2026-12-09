import type { ReactNode } from 'react'

/** Clapperboard header: striped clapstick, a big SCENE · TAKE line, labelled cells, and a verdict box. */
export function Slate({ eyebrow, scene, take, cells, verdict }: {
  eyebrow: ReactNode
  scene: string
  take: { label: string; value: string }
  cells: { label: string; value: ReactNode }[]
  verdict: ReactNode
}) {
  return (
    <header className="slate">
      <div className="slate-stick" aria-hidden />
      <div className="slate-body">
        <div className="slate-main">
          <div className="eyebrow">{eyebrow}</div>
          <h1 className="slate-title">
            <span className="slate-k">SCENE</span> <span className="ident">{scene}</span> <span className="slate-sep" aria-hidden>·</span>{' '}
            <span className="slate-k">{take.label}</span> <span className="num">{take.value}</span>
          </h1>
          <dl className="slate-cells">
            {cells.map((c) => <div key={c.label}><dt>{c.label}</dt><dd>{c.value}</dd></div>)}
          </dl>
        </div>
        <div className="slate-verdict">{verdict}</div>
      </div>
    </header>
  )
}

export function SimBanner({ what = 'take' }: { what?: string }) {
  return (
    <div className="sim-banner" role="note">
      <b>SIMULATED TARGET · VIRTUAL TIME</b>
      <span>This {what} ran in the host simulator, not on QNX. Timing figures are virtual, not real-time measurements.</span>
    </div>
  )
}
