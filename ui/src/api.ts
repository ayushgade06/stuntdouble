import { parseJson } from './derive'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type {
  ApiErrorBody, Campaign, CampaignSummary, Finding, Health, PingResult, Scene, SceneSummary, Series, Stunt, Take,
  Target, ValidateResult, ValidationError,
} from './types'

export class ApiError extends Error {
  status: number
  code: string
  hint?: string
  errors?: ValidationError[]
  constructor(status: number, code: string, msg: string, hint?: string, errors?: ValidationError[]) {
    super(msg)
    this.status = status
    this.code = code
    this.hint = hint
    this.errors = errors
  }
}

/** Read-only web replay build (VITE_REPLAY=1): GETs read static snapshots of real host responses
 * (scripts/export-replay.py); anything that would change state is refused. */
export const REPLAY = import.meta.env.VITE_REPLAY === '1'
const REPLAY_ERR = () => new ApiError(0, 'E_REPLAY', 'This is a read-only replay of a recorded campaign.', 'Clone the repo and run `sd serve` to shoot your own takes.')
const replayPath = (path: string) => {
  const [p, qs] = path.split('?')
  const fmt = new URLSearchParams(qs).get('format')
  if (fmt) return `replay${p.replace(/^\/api/, '')}.${fmt === 'junit' ? 'xml' : fmt}`
  return `replay${p.replace(/^\/api/, '')}.json`
}

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (REPLAY) {
    if (method !== 'GET') throw REPLAY_ERR()
    path = replayPath(path)
  }
  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'E_NET', 'Cannot reach the StuntDouble host.', 'Start it with `sd serve` (default http://127.0.0.1:8357), then retry.')
  }
  if (res.status === 204) return undefined as T
  const text = await res.text()
  let data: unknown = undefined
  try { data = text ? parseJson(text) : undefined } catch { /* non-JSON body */ }
  if (!res.ok) {
    const d = data as Partial<ApiErrorBody> & { errors?: ValidationError[]; detail?: unknown } | undefined
    const e = d?.error
    const errors = e?.errors ?? d?.errors
    throw new ApiError(
      res.status,
      e?.code ?? `HTTP_${res.status}`,
      e?.msg ?? (typeof d?.detail === 'string' ? d.detail : `${method} ${path} failed with HTTP ${res.status}.`),
      e?.hint,
      errors,
    )
  }
  return data as T
}

async function text(path: string): Promise<string> {
  if (REPLAY) path = replayPath(path)
  let res: Response
  try { res = await fetch(path) } catch {
    throw new ApiError(0, 'E_NET', 'Cannot reach the StuntDouble host.', 'Start it with `sd serve`, then retry.')
  }
  if (!res.ok) throw new ApiError(res.status, `HTTP_${res.status}`, `GET ${path} failed with HTTP ${res.status}.`)
  return res.text()
}

const q = (o: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}
const enc = encodeURIComponent

export const api = {
  health: () => req<Health>('GET', '/api/health'),

  targets: () => req<Target[]>('GET', '/api/targets'),
  addTarget: (b: { name: string; host: string; port: number; token: string }) => req<Target>('POST', '/api/targets', b),
  pingTarget: (id: string) => req<PingResult>('POST', `/api/targets/${enc(id)}/ping`),
  deleteTarget: (id: string) => req<void>('DELETE', `/api/targets/${enc(id)}`),

  scenes: () => req<SceneSummary[]>('GET', '/api/scenes'),
  scene: (id: string) => req<Scene>('GET', `/api/scenes/${enc(id)}`),
  saveScene: (id: string, yaml: string) => req<SceneSummary>('PUT', `/api/scenes/${enc(id)}`, { yaml }),
  validateScene: (yaml: string) => req<ValidateResult>('POST', '/api/scenes/validate', { yaml }),

  takes: (o: { campaign_id?: string; scene_id?: string; limit?: number } = {}) => req<Take[]>('GET', `/api/takes${q(o)}`),
  take: (id: string) => req<Take>('GET', `/api/takes/${enc(id)}`),
  startTake: (b: { scene_id: string; target_id: string; stunts?: Stunt[]; seed?: number; sut?: string }) =>
    req<{ take_id: string }>('POST', '/api/takes', b),
  series: (id: string, signals?: string[]) =>
    req<Series>('GET', `/api/takes/${enc(id)}/series${q({ signals: signals?.join(',') })}`),

  campaigns: () => req<CampaignSummary[]>('GET', '/api/campaigns'),
  campaign: (id: string) => req<Campaign>('GET', `/api/campaigns/${enc(id)}`),
  startCampaign: (b: { scene_id: string; target_id: string; strategy: 'agent' | 'random'; budget: number; seed: number; model?: string; sut?: string }) =>
    req<{ campaign_id: string }>('POST', '/api/campaigns', b),
  stopCampaign: (id: string) => req<unknown>('POST', `/api/campaigns/${enc(id)}/stop`),
  reportMd: (id: string) => text(`/api/campaigns/${enc(id)}/report?format=md`),

  /** Every Cut across campaigns. Only campaigns that report findings are fetched in full. */
  findings: async (): Promise<FindingRef[]> => {
    const list = await req<CampaignSummary[]>('GET', '/api/campaigns')
    const full = await Promise.all(list.filter((c) => c.n_findings > 0).map((c) => req<Campaign>('GET', `/api/campaigns/${enc(c.id)}`)))
    return full.flatMap((campaign) => campaign.findings.map((finding) => ({ campaign, finding })))
  },
}

export interface FindingRef { campaign: Campaign; finding: Finding }

/** The Cut's scene file as served by a live host. The replay has no such route: callers download cut_yaml. */
export const cutYamlUrl = (findingId: string) => (REPLAY ? null : `/api/findings/${enc(findingId)}/scene.yaml`)

export const reportUrl = (id: string, format: 'md' | 'json' | 'junit') => {
  const u = `/api/campaigns/${enc(id)}/report?format=${format}`
  return REPLAY ? replayPath(u) : u
}
export const takeEventsUrl = (id: string) => `/api/takes/${enc(id)}/events`
export const campaignEventsUrl = (id: string) => `/api/campaigns/${enc(id)}/events`

/**
 * Subscribe to an SSE stream. Named events are dispatched to `handlers` with parsed JSON data.
 * The campaign stream has its own `error` event (with data); a data-less `error` is a dropped connection.
 * We never let EventSource auto-reconnect: the server replays history to new subscribers, so a silent
 * reconnect would duplicate events. Instead `onDrop` fires and the caller offers an explicit reconnect.
 */
export function subscribe(
  url: string,
  handlers: Record<string, (data: any) => void>, // eslint-disable-line @typescript-eslint/no-explicit-any
  onDrop: () => void,
): () => void {
  if (REPLAY) {
    // The recorded event log, dispatched in order — same as the host replaying history to a late subscriber.
    let closed = false
    fetch(replayPath(url)).then((r) => (r.ok ? r.text().then(parseJson) : Promise.reject()))
      .then((evs: unknown) => { for (const e of evs as { event: string; data: unknown }[]) if (!closed) handlers[e.event]?.(e.data) })
      .catch(() => { if (!closed) onDrop() })
    return () => { closed = true }
  }
  const es = new EventSource(url)
  let closed = false
  const close = () => { closed = true; es.close() }
  for (const [name, fn] of Object.entries(handlers)) {
    if (name === 'error') continue
    es.addEventListener(name, (ev) => {
      let data: unknown = null
      try { data = parseJson((ev as MessageEvent).data) } catch { data = (ev as MessageEvent).data }
      fn(data)
    })
  }
  es.addEventListener('error', (ev) => {
    const me = ev as MessageEvent
    if (typeof me.data === 'string' && me.data) {
      let data: unknown = me.data
      try { data = parseJson(me.data) } catch { /* keep raw */ }
      handlers.error?.(data)
      return
    }
    if (closed) return
    close()
    onDrop()
  })
  return close
}

/** Minimal fetch-state hook. `reload()` refetches; `set` lets callers patch local state. */
export function useApi<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<ApiError | null>(null)
  const [loading, setLoading] = useState(true)
  const seq = useRef(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps)
  const reload = useCallback(() => {
    const my = ++seq.current
    setLoading(true)
    run().then(
      (d) => { if (my === seq.current) { setData(d); setError(null); setLoading(false) } },
      (e: unknown) => {
        if (my !== seq.current) return
        setError(e instanceof ApiError ? e : new ApiError(0, 'E_UNKNOWN', String(e)))
        setLoading(false)
      },
    )
  }, [run])
  useEffect(() => { reload() }, [reload])
  return { data, error, loading, reload, set: setData }
}

/** Host health, loaded once by the shell. `undefined` = loading, `null` = host unreachable. */
export const HealthCtx = createContext<Health | null | undefined>(undefined)
export const useHealth = () => useContext(HealthCtx)
