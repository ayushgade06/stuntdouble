import { useState } from 'react'
import { Bot, Crosshair, Dices, Plus, Search } from 'lucide-react'
import { api, useApi } from '../api'
import { go, href } from '../router'
import { when } from '../format'
import { elapsed } from '../derive'
import { useSort } from '../components/table'
import { CampaignStatus, Empty, ErrorPanel, KindBadge, PageHead, Skeleton, Term } from '../components/ui'

export function CampaignsScreen() {
  const campaigns = useApi(api.campaigns, [])
  const [q, setQ] = useState('')
  const [strategy, setStrategy] = useState<'all' | 'agent' | 'random'>('all')
  const all = campaigns.data ?? []
  const needle = q.trim().toLowerCase()
  const rows = all.filter((c) => (strategy === 'all' || c.strategy === strategy) &&
    (!needle || [c.id, c.scene_name, c.sut ?? '', c.model ?? '', c.target_name].join(' ').toLowerCase().includes(needle)))
  const { sorted, th } = useSort(rows, {
    started: (c) => c.started_at, scene: (c) => c.scene_name, takes: (c) => c.n_takes, cuts: (c) => c.n_findings,
    first: (c) => c.summary?.takes_to_first_failure ?? null,
  }, ['started', 'desc'])

  return (
    <div className="page">
      <PageHead crumbs={[['Workbench'], ['Campaigns']]} title="Campaigns"
        lede={<>A <Term k="campaign">campaign</Term> spends a budget of search takes hunting for a stunt that breaks a requirement, then minimises and verifies every failure it finds.</>}>
        <a className="btn btn-primary" href={href('campaigns', 'new')}><Plus aria-hidden />New campaign</a>
      </PageHead>

      <section className="panel panel-flush">
        <div className="toolbar">
          <div className="search"><Search aria-hidden /><input className="input" placeholder="Search by id, scene, SUT, model…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search campaigns" /></div>
          <div className="seg" role="group" aria-label="Strategy">
            <button type="button" aria-pressed={strategy === 'all'} onClick={() => setStrategy('all')}>All<span className="seg-n">{all.length}</span></button>
            <button type="button" aria-pressed={strategy === 'agent'} onClick={() => setStrategy('agent')}><Bot aria-hidden className="c-ai" />Stunt Coordinator<span className="seg-n">{all.filter((c) => c.strategy === 'agent').length}</span></button>
            <button type="button" aria-pressed={strategy === 'random'} onClick={() => setStrategy('random')}><Dices aria-hidden />Random<span className="seg-n">{all.filter((c) => c.strategy === 'random').length}</span></button>
          </div>
        </div>
        {campaigns.loading && !campaigns.data ? <div className="panel-body"><Skeleton n={4} /></div>
          : campaigns.error ? <div className="panel-body"><ErrorPanel error={campaigns.error} onRetry={campaigns.reload} /></div>
          : !all.length ? <Empty title="No campaigns yet" icon={<Crosshair />} action={<a className="btn" href={href('campaigns', 'new')}>Start a campaign</a>}>A campaign rolls take after take, hunting for the stunt that makes your application miss a requirement.</Empty>
          : !rows.length ? <Empty title="No campaigns match" action={<button className="btn" onClick={() => { setQ(''); setStrategy('all') }}>Clear filters</button>} />
          : (
            <div className="table-wrap">
              <table className="dtable">
                <thead>
                  <tr>
                    <th>Campaign</th>{th('scene', 'Scene')}<th>Strategy</th><th>Target</th>
                    {th('takes', 'Search takes', true)}{th('first', 'First CUT! at take', true)}{th('cuts', 'Cuts', true)}
                    <th>Status</th>{th('started', 'Started')}<th className="r">Elapsed</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((c) => (
                    <tr key={c.id} className="clickable" onClick={() => go('campaigns', c.id)}>
                      <td><a className="rowlink" href={href('campaigns', c.id)} onClick={(e) => e.stopPropagation()}>{c.id}</a></td>
                      <td>{c.scene_name}<div className="faint xs mono">{c.sut?.split('/').pop()}</div></td>
                      <td>{c.strategy === 'agent'
                        ? <span className="tag tag-ai"><Bot aria-hidden />AI · {c.model}</span>
                        : <span className="tag"><Dices aria-hidden />random</span>}</td>
                      <td><span className="row">{c.target_name}<KindBadge kind={c.target_kind} /></span></td>
                      <td className="r num">{c.summary?.takes ?? '—'}<span className="faint">/{c.budget}</span><div className="faint xs">{c.n_takes} takes in all</div></td>
                      <td className="r num">{c.summary?.takes_to_first_failure ?? '—'}</td>
                      <td className={`r num ${c.n_findings ? 'c-fail' : 'faint'}`}>{c.n_findings}</td>
                      <td><CampaignStatus status={c.status} /></td>
                      <td className="mono xs faint nowrap">{when(c.started_at)}</td>
                      <td className="r mono xs faint">{elapsed(c.started_at, c.finished_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>
      <p className="faint xs" style={{ marginTop: 10 }}>Only search takes count against the budget. Minimisation and verification takes are extra and listed on each campaign.</p>
    </div>
  )
}
