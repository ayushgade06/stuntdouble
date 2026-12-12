import { useLayoutEffect, useRef, useState } from 'react'
import { margin, takeNo } from '../format'
import { go } from '../router'

export interface MarginPoint { index: number; margin: number; failed: boolean; takeId: string }

/** Worst requirement margin per search take: the search closing in on the requirement edge (0). Points open their take. */
export function MarginChart({ points, unit, height = 150 }: { points: MarginPoint[]; unit: string | null; height?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const H = height, padL = 46, padR = 12, padT = 12, padB = 22
  const vals = points.map((p) => p.margin)
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals)
  const spanV = hi - lo || 1
  const y = (v: number) => padT + (1 - (v - lo) / spanV) * (H - padT - padB)
  const n = points.length
  const x = (i: number) => padL + (n <= 1 ? 0.5 : i / (n - 1)) * Math.max(w - padL - padR, 1)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.margin).toFixed(1)}`).join('')
  const worst = points.reduce<MarginPoint | null>((a, p) => (!a || p.margin < a.margin ? p : a), null)
  const y0 = y(0)

  return (
    <div className="mchart" ref={ref}>
      {w > 0 && (
        <svg width={w} height={H} role="img"
          aria-label={n ? `Worst margin per take across ${n} takes; lowest ${margin(worst?.margin, unit)} at take ${worst?.index}` : 'No finished takes yet'}>
          <rect x={padL} y={y0} width={Math.max(w - padL - padR, 0)} height={Math.max(H - padB - y0, 0)} className="mchart-zone" />
          <line x1={padL} x2={w - padR} y1={y(hi)} y2={y(hi)} className="mchart-grid" />
          <line x1={padL} x2={w - padR} y1={y0} y2={y0} className="mchart-zero" />
          <text x={padL - 6} y={y(hi) + 4} textAnchor="end" className="mchart-axis">{margin(hi, unit)}</text>
          <text x={padL - 6} y={y0 + 4} textAnchor="end" className="mchart-axis" style={{ fill: 'var(--fail)' }}>0</text>
          {lo < 0 && <text x={padL - 6} y={H - padB + 4} textAnchor="end" className="mchart-axis">{margin(lo, unit)}</text>}
          <text x={w - padR} y={y0 - 5} textAnchor="end" className="mchart-axis" style={{ fill: 'var(--fail)' }}>requirement limit</text>
          {n > 1 && <path d={d} className="mchart-line" />}
          {points.map((p, i) => (
            <g key={p.takeId} role="link" tabIndex={0} style={{ cursor: 'pointer' }} aria-label={`Take ${takeNo(p.index)}, margin ${margin(p.margin, unit)}`}
              onClick={() => go('takes', p.takeId)} onKeyDown={(e) => { if (e.key === 'Enter') go('takes', p.takeId) }}>
              <circle cx={x(i)} cy={y(p.margin)} r={10} fill="transparent" />
              <circle cx={x(i)} cy={y(p.margin)} r={p.failed ? 4.5 : 3.5} className={p.failed ? 'mchart-pt-fail' : 'mchart-pt'}>
                <title>Take {takeNo(p.index)}: {margin(p.margin, unit)}</title>
              </circle>
              <text x={x(i)} y={H - 6} textAnchor="middle" className="mchart-axis">{takeNo(p.index)}</text>
            </g>
          ))}
        </svg>
      )}
    </div>
  )
}
