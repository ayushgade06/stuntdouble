// Mirrors docs/API.md. Keep in lockstep with the host.

export interface ApiErrorBody {
  error: { code: string; msg: string; hint?: string; errors?: ValidationError[] }
}

export interface Health {
  version: string
  anthropic_key: boolean
  default_model: string
  sim_lib: boolean
}

export type TargetKind = 'qnx' | 'sim' | null
export type TargetStatus = 'online' | 'offline' | 'unknown'

export interface Target {
  id: string
  name: string
  host: string
  port: number
  kind: TargetKind
  status: TargetStatus
  qnx: string | null
  arch: string | null
  cpus: number | null
  rtt_ms: number | null
  last_seen: string | null
  devices: string[]
  suts: string[]
}

export interface PingResult {
  ok: true
  rtt_ms: number
  hello: Record<string, unknown>
}

export type StuntType = 'drop' | 'stuck' | 'noise' | 'bias' | 'delay' | 'bitflip' | 'flood' | 'skew'

export interface Stunt {
  type: StuntType
  channel: string
  can_id?: number | null
  start_ms: number
  duration_ms: number
  p?: number | null
  sigma?: number | null
  offset?: number | null
  drift?: number | null
  delay_ms?: number | null
  jitter_ms?: number | null
  k?: number | null
  rate_hz?: number | null
  pattern?: string | null
  skew_ms?: number | null
  axes?: string[] | string | null
  signal?: string | null
}

export interface ValidationError {
  path: string
  msg: string
}

export interface SceneProp {
  name: string
  type: string
  text: string
}

export interface SceneSummary {
  id: string
  name: string
  path: string
  duration_ms: number
  description: string | null
  source: 'physics-generated' | 'recorded'
  channels: { name: string; kind: string }[]
  signals: string[]
  props: SceneProp[]
  sut: { path: string; prio: number } | null
  stunts: Stunt[]
  search_space: unknown
}

export interface Scene extends SceneSummary {
  yaml: string
}

export interface ValidateResult {
  ok: boolean
  errors: ValidationError[]
  summary: Partial<SceneSummary> | null
}

export type Verdict = 'pass' | 'fail' | 'crash' | 'invalid' | 'error'
export type Purpose = 'baseline' | 'search' | 'minimize' | 'verify' | 'manual'

export interface PropResult {
  name: string
  type: string
  verdict: Verdict | string
  margin: number | null
  margin_unit: string | null
  first_violation_ms: number | null
  latency_ms: number | null
  vacuous: boolean
  triggers: number | null
  violations: number | null
}

export interface Lateness {
  p50: number
  p99: number
  max: number
  n: number
  hist: number[]
}

export interface TakeStats {
  timebase: 'virtual' | 'monotonic'
  lateness_us: Lateness | null
  stream_sha256: string | null
  sut_exit: string | number | null
  records: { released: number; dropped: number; injected: number } | null
  rx_overrun: number | null
  dropped_sig_events: number | null
}

export interface Take {
  id: string
  campaign_id: string | null
  scene_id: string
  scene_name: string
  target_id: string
  purpose: Purpose
  index: number
  stunts: Stunt[]
  /** 64-bit: arrives as a string when it exceeds JS integer precision (see parseJson). */
  seed: number | string
  sut: string | null
  hypothesis: string | null
  verdict: Verdict | null
  props: PropResult[]
  stats: TakeStats | null
  started_at: string
  duration_ms: number | null
  error: string | null
}

export interface SeriesStunt {
  idx: number
  type: string
  label: string
  start_ms: number
  end_ms: number
}

export interface Series {
  t_ms: number[]
  signals: Record<string, (number | null)[]>
  stunts: SeriesStunt[]
  violations: { prop: string; t_ms: number }[]
  duration_ms: number
}

export type CampaignStatus = 'running' | 'finished' | 'stopped' | 'error'

export interface CampaignSummary {
  id: string
  scene_id: string
  scene_name: string
  target_id: string
  target_name: string
  target_kind: TargetKind
  strategy: 'agent' | 'random'
  budget: number
  seed: number
  model: string | null
  sut: string | null
  status: CampaignStatus
  started_at: string
  finished_at: string | null
  n_takes: number
  n_failures: number
  n_findings: number
  summary: { takes: number; failures: number; findings: number; takes_to_first_failure: number | null } | null
}

export interface MinimizeStep {
  phase: 'found' | 'ddmin' | 'shrink' | 'verify'
  n_stunts: number
  stunts: Stunt[]
  take_id: string | null
  verdict: Verdict | null
  k?: number
  n?: number
}

export interface Finding {
  id: string
  campaign_id: string
  prop: string
  original_take: string
  original_stunts: Stunt[]
  minimal_stunts: Stunt[]
  repro_k: number
  repro_n: number
  cut_path: string
  cut_yaml: string
  cut_cli: string
  mechanism: string | null
  minimize_steps: MinimizeStep[]
}

export interface Campaign extends CampaignSummary {
  takes: Take[]
  findings: Finding[]
  error: string | null
}
