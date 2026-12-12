import { useEffect, useState } from 'react'
import { Dialog } from 'radix-ui'
import { ArrowUpRight, Film, Search, X } from 'lucide-react'
import { api, useApi } from '../api'
import type { Take } from '../types'
import { href } from '../router'
import { dur, margin, takeNo, tc, when, worstMargin } from '../format'
import { takeCommand } from '../derive'
import { Pager, usePage, useSort } from '../components/table'
import { CmdLine, Empty, ErrorPanel, PageHead, Purpose, Skeleton, StuntChip, StuntChips, Term, Verdict } from '../components/ui'

const VERDICTS = ['pass', 'fail', 'crash', 'invalid', 'error'] as const
const VLABEL: Record<string, string> = { pass: 'PASS', fail: 'CUT!', crash: 'CRASH', invalid: 'INVALID', error: 'ERROR' }

export function TakesScreen() {
  const takes = useApi(() => api.takes({ limit: 1000 }), [])
  const targets = useApi(api.targets, [])
  const [q, setQ] = useState('')
  const [verdict, setVerdict] = useState<string>('all')
  const [purpose, setPurpose] = useState('all')
  const [campaign, setCampaign] = useState('all')
  const [sel, setSel] = useState<Take | null>(null)

  const all = takes.data ?? []
  const campaigns = [...new Set(all.map((t) => t.campaign_id ?? ''))]
  const needle = q.trim().toLowerCase()
  const rows = all.filter((t) => (verdict === 'all' || t.verdict === verdict) && (purpose === 'all' || t.purpose === purpose) &&
    (campaign === 'all' || (t.campaign_id ?? '') === campaign) &&
    (!needle || [t.id, t.scene_name, t.sut ?? '', String(t.seed), ...t.stunts.map((s) => `${s.type} ${s.channel}`)].join(' ').toLowerCase().includes(needle)))
  const { sorted, th } = useSort(rows, {
    started: (t) => t.started_at, scene: (t) => t.scene_name, verdict: (t) => t.verdict, stunts: (t) => t.stunts.length,
    margin: (t) => worstMargin(t, null)?.margin ?? null, length: (t) => t.duration_ms, index: (t) => t.index,
  }, ['started', 'desc'])
  const pg = usePage(sorted, 25)
  useEffect(() => pg.setPage(0), [q, verdict, purpose, campaign]) // eslint-disable-line react-hooks/exhaustive-deps

  // "/" focuses search, like most engineering tools.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea, [contenteditable]')) { e.preventDefault(); document.getElementById('take-q')?.focus() }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  const target = (id: string) => targets.data?.find((t) => t.id === id)

  return (
    <div className="page">
      <PageHead crumbs={[['Workbench'], ['Takes']]} title="Takes"
        lede={<>Every <Term k="take">take</Term> is one seeded replay with its stunts, judged by the oracle. Same seed and stunts, same input stream: bit for bit.</>} />

      <section className="panel panel-flush">
        <div className="toolbar">
          <div className="search"><Search aria-hidden /><input id="take-q" className="input" placeholder="Search id, scene, SUT, seed, stunt…  ( / )" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search takes" /></div>
          <div className="seg" role="group" aria-label="Verdict">
            <button type="button" aria-pressed={verdict === 'all'} onClick={() => setVerdict('all')}>All<span className="seg-n">{all.length}</span></button>
            {VERDICTS.map((v) => {
              const n = all.filter((t) => t.verdict === v).length
              return n ? <button key={v} type="button" aria-pressed={verdict === v} onClick={() => setVerdict(v)}><span className={`vdot vdot-${v}`} aria-hidden />{VLABEL[v]}<span className="seg-n">{n}</span></button> : null
            })}
          </div>
          <select className="select select-sm" value={purpose} onChange={(e) => setPurpose(e.target.value)} aria-label="Purpose">
            <option value="all">Any purpose</option>
            {['baseline', 'search', 'minimize', 'verify', 'manual'].map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          {campaigns.length > 1 && (
            <select className="select select-sm" value={campaign} onChange={(e) => setCampaign(e.target.value)} aria-label="Campaign">
              <option value="all">Any campaign</option>
              {campaigns.map((c) => <option key={c} value={c}>{c || 'No campaign (manual)'}</option>)}
            </select>
          )}
        </div>

        {takes.loading && !takes.data ? <div className="panel-body"><Skeleton n={8} h={34} /></div>
          : takes.error ? <div className="panel-body"><ErrorPanel error={takes.error} onRetry={takes.reload} /></div>
          : !all.length ? <Empty title="No takes yet" icon={<Film />}>Open a scene and run its baseline take.</Empty>
          : !rows.length ? <Empty title="No takes match these filters" action={<button className="btn" onClick={() => { setQ(''); setVerdict('all'); setPurpose('all'); setCampaign('all') }}>Clear filters</button>} />
          : (
            <>
              <div className="table-wrap">
                <table className="dtable">
                  <thead>
                    <tr>
                      {th('index', 'Take')}{th('scene', 'Scene')}<th>Purpose</th>{th('verdict', 'Verdict')}{th('stunts', 'Stunts')}
                      {th('margin', 'Worst margin', true)}<th>Seed</th>{th('length', 'Length', true)}{th('started', 'Started')}
                    </tr>
                  </thead>
                  <tbody>
                    {pg.slice.map((t) => {
                      const w = worstMargin(t, null)
                      return (
                        <tr key={t.id} className="clickable" aria-selected={sel?.id === t.id} onClick={() => setSel(t)}>
                          <td><a className="rowlink" href={href('takes', t.id)} onClick={(e) => e.stopPropagation()}>{t.campaign_id && t.index != null ? `T${takeNo(t.index)}` : t.id}</a>
                            {t.campaign_id && <div className="faint xs mono">{t.campaign_id}</div>}</td>
                          <td className="ellipsis" style={{ maxWidth: 260 }}>{t.scene_name}<div className="faint xs mono">{t.sut?.split('/').pop()}</div></td>
                          <td><Purpose p={t.purpose} /></td>
                          <td><Verdict v={t.verdict} /></td>
                          <td><StuntChips stunts={t.stunts} empty="none" /></td>
                          <td className={`r num nowrap ${w && w.margin! < 0 ? 'c-fail' : ''}`}>{w ? margin(w.margin, w.margin_unit) : '—'}</td>
                          <td className="mono xs faint ellipsis" style={{ maxWidth: 120 }} title={String(t.seed)}>{String(t.seed)}</td>
                          <td className="r num faint">{dur(t.duration_ms)}</td>
                          <td className="mono xs faint nowrap">{when(t.started_at)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <Pager {...pg} noun="takes" />
            </>
          )}
      </section>

      <Dialog.Root open={!!sel} onOpenChange={(o) => !o && setSel(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="overlay" />
          <Dialog.Content className="sheet" aria-describedby={undefined}>
            {sel && <TakeSheet t={sel} targetName={target(sel.target_id)?.name} />}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}

function TakeSheet({ t, targetName }: { t: Take; targetName?: string }) {
  return (
    <>
      <div className="sheet-head">
        <div>
          <div className="row" style={{ gap: 10 }}><Verdict v={t.verdict} size="lg" /><Purpose p={t.purpose} /></div>
          <Dialog.Title className="t-h2" style={{ marginTop: 8 }}>{t.index != null ? `Take ${takeNo(t.index)}` : 'Manual take'} <span className="mono faint small">{t.id}</span></Dialog.Title>
          <p className="faint small">{t.scene_name}</p>
        </div>
        <Dialog.Close className="btn btn-ghost btn-icon" aria-label="Close"><X aria-hidden /></Dialog.Close>
      </div>
      <div className="sheet-body">
        {t.hypothesis && <blockquote className="hypo"><span className="auth auth-ai">Coordinator hypothesis</span>{t.hypothesis}</blockquote>}
        <dl className="meta">
          <dt>SUT</dt><dd className="mono">{t.sut ?? 'scene default'}</dd>
          <dt>Seed</dt><dd className="mono">{String(t.seed)}</dd>
          <dt>Started</dt><dd className="mono">{when(t.started_at)}</dd>
          <dt>Length</dt><dd className="mono">{dur(t.duration_ms)}</dd>
          {t.campaign_id && <><dt>Campaign</dt><dd><a href={href('campaigns', t.campaign_id)} className="mono">{t.campaign_id}</a></dd></>}
        </dl>
        <div>
          <div className="label" style={{ marginBottom: 6 }}>Stunts</div>
          {t.stunts.length ? <div className="stack-sm">{t.stunts.map((s, i) => <StuntChip key={i} s={s} idx={i} />)}</div> : <p className="faint small">None: baseline.</p>}
        </div>
        <div>
          <div className="label" style={{ marginBottom: 6 }}>Oracle verdicts</div>
          <ul className="prop-mini">
            {t.props.map((p) => (
              <li key={p.name}><Verdict v={p.verdict} /><span className="mono grow">{p.name}</span>
                <span className={`num ${p.margin != null && p.margin < 0 ? 'c-fail' : 'faint'}`}>{margin(p.margin, p.margin_unit)}</span>
                {p.first_violation_ms != null && <span className="faint mono xs">at {tc(p.first_violation_ms)}</span>}</li>
            ))}
            {!t.props.length && <li className="faint small">No results yet.</li>}
          </ul>
        </div>
        <div>
          <div className="label" style={{ marginBottom: 6 }}>Re-run this take</div>
          <CmdLine cmd={takeCommand(t, targetName)} />
        </div>
      </div>
      <div className="sheet-foot"><a className="btn btn-primary" href={href('takes', t.id)}>Open take<ArrowUpRight aria-hidden /></a></div>
    </>
  )
}
