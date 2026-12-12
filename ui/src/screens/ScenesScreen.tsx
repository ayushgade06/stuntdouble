import { useMemo, useState } from 'react'
import { Cpu, Radio, Scissors, Search, ScrollText } from 'lucide-react'
import { api, useApi } from '../api'
import type { SceneSummary, Take } from '../types'
import { href } from '../router'
import { dur, tc, when } from '../format'
import { cutSceneId } from '../derive'
import { Empty, ErrorPanel, PageHead, Skeleton, Term, Verdict } from '../components/ui'

type Kind = 'all' | 'authored' | 'cut'
interface SearchSpace { types?: string[]; window_ms?: [number, number]; duration_ms?: [number, number]; max_stunts?: number }

export function ScenesScreen() {
  const scenes = useApi(api.scenes, [])
  const takes = useApi(() => api.takes({ limit: 1000 }), [])
  const cuts = useApi(api.findings, [])
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<Kind>('all')

  const cutIds = useMemo(() => new Map((cuts.data ?? []).map((r) => [cutSceneId(r.finding), r])), [cuts.data])
  const byScene = useMemo(() => {
    const m = new Map<string, Take[]>()
    for (const t of takes.data ?? []) m.set(t.scene_id, [...(m.get(t.scene_id) ?? []), t])
    return m
  }, [takes.data])

  const all = scenes.data ?? []
  const counts = { all: all.length, authored: all.filter((s) => !cutIds.has(s.id)).length, cut: all.filter((s) => cutIds.has(s.id)).length }
  const needle = q.trim().toLowerCase()
  const rows = all.filter((s) => (kind === 'all' || (kind === 'cut') === cutIds.has(s.id)) &&
    (!needle || [s.name, s.description ?? '', s.sut?.path ?? '', ...s.props.map((p) => p.name), ...s.signals].join(' ').toLowerCase().includes(needle)))

  return (
    <div className="page">
      <PageHead crumbs={[['Workbench'], ['Scenes']]} title="Scenes"
        lede={<>A <Term k="scene">scene</Term> is the world your application lives in for one take: where the data comes from, which device channels carry it, the requirements to check, and where stunts may strike.</>} />

      <div className="toolbar panel" style={{ marginBottom: 16 }}>
        <div className="search"><Search aria-hidden /><input className="input" placeholder="Search scenes, signals, requirements…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search scenes" /></div>
        <div className="seg" role="group" aria-label="Scene kind">
          {(['all', 'authored', 'cut'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
              {k === 'all' ? 'All' : k === 'authored' ? 'Authored' : <><Scissors aria-hidden />Cut regressions</>}<span className="seg-n">{counts[k]}</span>
            </button>
          ))}
        </div>
      </div>

      {scenes.loading && !scenes.data ? <div className="scene-grid"><Skeleton n={1} h={260} /><Skeleton n={1} h={260} /><Skeleton n={1} h={260} /></div>
        : scenes.error ? <ErrorPanel error={scenes.error} onRetry={scenes.reload} />
        : !all.length ? <div className="panel"><Empty title="No scenes yet" icon={<ScrollText />}>Create one from a template with <code>sd scene new aeb-highway</code>, or import a candump or IMU CSV recording.</Empty></div>
        : !rows.length ? <div className="panel"><Empty title="No scenes match" action={<button className="btn" onClick={() => { setQ(''); setKind('all') }}>Clear filters</button>}>Nothing matches “{q}”.</Empty></div>
        : (
          <div className="scene-grid">
            {rows.map((s) => <SceneCard key={s.id} s={s} takes={byScene.get(s.id) ?? []} cut={cutIds.get(s.id)} />)}
          </div>
        )}
    </div>
  )
}

function SceneCard({ s, takes, cut }: { s: SceneSummary; takes: Take[]; cut?: { campaign: { id: string }; finding: { id: string; prop: string } } }) {
  const last = takes[0]
  const ss = (s.search_space ?? {}) as SearchSpace
  const truth = s.signals.filter((x) => x.startsWith('true_')).length
  return (
    <article className="scene-card">
      <div className="spread top">
        <div className="grow">
          <a className="scene-card-name" href={href('scenes', s.id)}>{s.name}</a>
          <div className="row wrap xs faint" style={{ marginTop: 4, gap: 10 }}>
            <span>{s.source}</span><span className="mono">{dur(s.duration_ms)}</span><span className="mono ellipsis">{s.path}</span>
          </div>
        </div>
        {cut && <a className="tag tag-fail" href={href('cuts', cut.campaign.id, cut.finding.id)}><Scissors aria-hidden />Cut regression</a>}
      </div>
      {s.description && <p className="small muted scene-desc">{s.description}</p>}

      <dl className="scene-facts">
        <div><dt><Radio aria-hidden />Channels</dt><dd>{s.channels.map((c) => <span key={c.name} className="tag">{c.name} <span className="faint">{c.kind}</span></span>)}</dd></div>
        <div><dt>Signals</dt><dd className="mono small">{s.signals.length} <span className="faint">({truth} truth, hidden from the SUT)</span></dd></div>
        <div><dt><Cpu aria-hidden />SUT</dt><dd className="mono small ellipsis">{s.sut?.path ?? '—'}{s.sut && <span className="faint"> prio {s.sut.prio}</span>}</dd></div>
      </dl>

      <div>
        <div className="label" style={{ marginBottom: 6 }}>Requirements ({s.props.length})</div>
        <ul className="req-list">
          {s.props.map((p) => <li key={p.name}><span className="mono">{p.name}</span><span className="faint ellipsis">{p.text}</span></li>)}
          {!s.props.length && <li className="faint">None: nothing can fail.</li>}
        </ul>
      </div>

      {ss.types && (
        <div className="xs faint">
          Stunt search space: <span className="c-amber mono">{ss.types.join(' ')}</span>
          {ss.window_ms && <> in <span className="mono">{tc(ss.window_ms[0])} to {tc(ss.window_ms[1])}</span></>}
          {ss.max_stunts && <>, up to {ss.max_stunts} at once</>}
        </div>
      )}

      <div className="scene-card-foot">
        {last ? <span className="row xs"><Verdict v={last.verdict} /><span className="faint">last take {when(last.started_at)}</span><span className="faint">· {takes.length} take{takes.length === 1 ? '' : 's'}</span></span>
          : <span className="xs faint">Never run</span>}
        <a className="btn btn-sm" href={href('scenes', s.id)}>Open scene</a>
      </div>
    </article>
  )
}
