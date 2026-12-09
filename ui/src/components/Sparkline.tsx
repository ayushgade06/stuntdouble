import { useLayoutEffect, useRef, useState } from 'react'
import { margin, takeNo } from '../format'

export interface SparkPoint { index: number; margin: number; failed: boolean }

/** Worst margin per take: the search "closing in" on the requirement edge (0). */
export function Sparkline({ points, unit }: { points: SparkPoint[]; unit: string | null }) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const H = 112, padL = 8, padR = 64, padY = 14
  const vals = points.map((p) => p.margin)
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals)
  const span = hi - lo || 1
  const y = (v: number) => padY + (1 - (v - lo) / span) * (H - 2 * padY)
  const n = points.length
  const x = (i: number) => padL + (n <= 1 ? 0.5 : i / (n - 1)) * Math.max(w - padL - padR, 1)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.margin).toFixed(1)}`).join('')
  const worst = points.reduce<SparkPoint | null>((a, p) => (!a || p.margin < a.margin ? p : a), null)
  const y0 = y(0)

  return (
    <div className="spark" ref={ref}>
      {w > 0 && (
        <svg width={w} height={H} role="img"
          aria-label={n ? `Worst margin per take across ${n} takes; lowest ${margin(worst?.margin, unit)} at take ${worst?.index}` : 'No finished takes yet'}>
          <rect x={padL} y={y0} width={Math.max(w - padL - padR, 0)} height={Math.max(H - padY - y0, 0)} className="spark-fail-zone" />
          <line x1={padL} x2={w - padR} y1={y0} y2={y0} className="spark-zero" />
          <text x={w - padR + 6} y={y0 + 4} className="spark-axis">0 · limit</text>
          <text x={w - padR + 6} y={padY + 4} className="spark-axis">{margin(hi, unit)}</text>
          {lo < 0 && <text x={w - padR + 6} y={H - padY + 4} className="spark-axis t-cut-fill">{margin(lo, unit)}</text>}
          {n > 1 && <path d={d} className="spark-line" />}
          {points.map((p, i) => (
            <circle key={p.index} cx={x(i)} cy={y(p.margin)} r={p.failed ? 4 : 3} className={p.failed ? 'spark-pt-fail' : 'spark-pt'}>
              <title>Take {takeNo(p.index)}: {margin(p.margin, unit)}</title>
            </circle>
          ))}
        </svg>
      )}
    </div>
  )
}
