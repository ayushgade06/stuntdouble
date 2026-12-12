import { useEffect, useState } from 'react'

// Hash router: "#/campaigns/c_01/report" → ["campaigns", "c_01", "report"]. Hash routing keeps the
// FastAPI static mount and the static replay trivial (no SPA fallback needed).
const parse = () => location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean).map(decodeURIComponent)

export function useRoute(): string[] {
  const [route, setRoute] = useState(parse)
  useEffect(() => {
    const on = () => setRoute(parse())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

export const href = (...parts: (string | number)[]) => `#/${parts.map((p) => encodeURIComponent(String(p))).join('/')}`
export const go = (...parts: (string | number)[]) => { location.hash = href(...parts).slice(1) }
