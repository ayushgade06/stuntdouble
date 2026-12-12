import { useState } from 'react'
import { Scissors, Search } from 'lucide-react'
import { api, useApi, type FindingRef } from '../api'
import type { Take } from '../types'
import { href } from '../router'
import { dur, margin, stuntSentence } from '../format'
import { cutReplays, cutSceneId, stuntSpan } from '../derive'
import { CmdLine, Empty, ErrorPanel, KindBadge, PageHead, ReproCells, Skeleton, StuntChips, Term, Verdict } from '../components/ui'

export function CutsScreen() {
  const cuts = useApi(api.findings, [])
  const takes = useApi(() => api.takes({ limit: 1000 }), [])
  const [q, setQ] = useState('')
  const [type, setType] = useState('all')
  const all = cuts.data ?? []
  const types = [...new Set(all.flatMap((r) => r.finding.minimal_stunts.map((s) => s.type)))]
  const needle = q.trim().toLowerCase()
  const rows = all.filter((r) => (type === 'all' || r.finding.minimal_stunts.some((s) => s.type === type)) &&
    (!needle || [cutSceneId(r.finding), r.finding.prop, r.campaign.scene_name, r.finding.mechanism ?? ''].join(' ').toLowerCase().includes(needle)))

  return (
    <div className="page">
      <PageHead crumbs={[['Workbench'], ['The Cuts']]} title="The Cuts"
        lede={<>Each <Term k="cut">Cut</Term> is a failure turned into a regression test: the smallest set of stunts that still breaks a requirement, verified with the same seed, as a scene file and one command.</>} />

      <div className="toolbar panel" style={{ marginBottom: 16 }}>
        <div className="search"><Search aria-hidden /><input className="input" placeholder="Search by requirement, scene, mechanism…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search Cuts" /></div>
        {types.length > 1 && (
          <div className="seg" role="group" aria-label="Stunt type">
            <button type="button" aria-pressed={type === 'all'} onClick={() => setType('all')}>All<span className="seg-n">{all.length}</span></button>
            {types.map((t) => <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}><span className="c-amber mono">{t}</span></button>)}
          </div>
        )}
      </div>

      {cuts.loading && !cuts.data ? <div className="cut-grid"><Skeleton n={1} h={300} /><Skeleton n={1} h={300} /></div>
        : cuts.error ? <ErrorPanel error={cuts.error} onRetry={cuts.reload} />
        : !all.length ? <div className="panel"><Empty title="No Cuts yet" icon={<Scissors />} action={<a className="btn" href={href('campaigns', 'new')}>Start a campaign</a>}>Run a campaign. When a take breaks a requirement, ddmin shrinks it and the result lands here.</Empty></div>
        : !rows.length ? <div className="panel"><Empty title="No Cuts match" action={<button className="btn" onClick={() => { setQ(''); setType('all') }}>Clear filters</button>} /></div>
        : <div className="cut-grid">{rows.map((r) => <CutCard key={r.finding.id} r={r} takes={takes.data ?? []} />)}</div>}
    </div>
  )
}

function CutCard({ r, takes }: { r: FindingRef; takes: Take[] }) {
  const f = r.finding
  const a = stuntSpan(f.original_stunts), b = stuntSpan(f.minimal_stunts)
  const lo = Math.min(a?.[0] ?? 0, b?.[0] ?? 0), hi = Math.max(a?.[1] ?? 1, b?.[1] ?? 1)
  const pct = (ms: number) => `${((ms - lo) / Math.max(hi - lo, 1)) * 100}%`
  const runs = cutReplays(f, takes)
  return (
    <article className="cut-card">
      <div className="spread">
        <span className="row" style={{ gap: 8 }}><span className="cut-stamp sm">CUT!</span><span className="mono small">{f.prop}</span></span>
        <KindBadge kind={r.campaign.target_kind} />
      </div>
      <a className="cut-card-title" href={href('cuts', r.campaign.id, f.id)}>{f.minimal_stunts.map(stuntSentence).join(' ')}</a>
      <StuntChips stunts={f.minimal_stunts} />
      <div className="shrink" aria-label={`Stunt time ${dur(f.original_stunts.reduce((x, s) => x + s.duration_ms, 0))} reduced to ${dur(f.minimal_stunts.reduce((x, s) => x + s.duration_ms, 0))}`}>
        {a && <div className="shrink-row"><span className="faint xs">found</span><span className="shrink-track"><i className="shrink-bar dim" style={{ left: pct(a[0]), width: `calc(${pct(a[1])} - ${pct(a[0])})` }} /></span><span className="mono xs faint">{dur(a[1] - a[0])}</span></div>}
        {b && <div className="shrink-row"><span className="xs">Cut</span><span className="shrink-track"><i className="shrink-bar" style={{ left: pct(b[0]), width: `calc(${pct(b[1])} - ${pct(b[0])})` }} /></span><span className="mono xs">{dur(b[1] - b[0])}</span></div>}
      </div>
      <div className="row wrap" style={{ gap: 14 }}>
        <span className="row xs"><ReproCells k={f.repro_k} n={f.repro_n} small /><span className="num">{f.repro_k}/{f.repro_n}</span><span className="faint">reproduced</span></span>
        {runs.map((x) => (
          <span key={x.sut} className="row xs" title={`Replayed on ${x.sut}`}>
            <span className="mono faint">{x.sut.split('/').pop()}</span><Verdict v={x.prop?.verdict ?? x.take.verdict} />
            <span className="num faint">{margin(x.prop?.margin, x.prop?.margin_unit)}</span>
          </span>
        ))}
      </div>
      <CmdLine cmd={f.cut_cli} label="Copy replay command" />
      <div className="spread xs faint">
        <span>{r.campaign.scene_name} · <a href={href('campaigns', r.campaign.id)} className="mono">{r.campaign.id}</a></span>
        <a className="btn btn-sm" href={href('cuts', r.campaign.id, f.id)}>Open The Cut</a>
      </div>
    </article>
  )
}
