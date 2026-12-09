import { Download } from 'lucide-react'
import { api, reportUrl, useApi } from '../api'
import { href } from '../router'
import { margin, takeNo, worstMargin } from '../format'
import { Markdown } from '../components/Markdown'
import { SimBanner } from '../components/Slate'
import { CopyButton, ErrorPanel, Frames, PageHead, StuntChips, Verdict } from '../components/ui'

export function ReportScreen({ id }: { id: string }) {
  const md = useApi(() => api.reportMd(id), [id])
  const camp = useApi(() => api.campaign(id), [id])
  const c = camp.data
  const takes = c ? [...c.takes].sort((a, b) => a.index - b.index) : []

  return (
    <div className="page">
      <PageHead eyebrow={<><a href={href('campaigns')}>Campaigns</a> / <a href={href('campaigns', id)}>{id}</a> / report</>}
        title={c ? <>Report · <span className="ident">{c.scene_name}</span></> : 'Report'}>
        <a className="btn" href={reportUrl(id, 'md')} download={`stuntdouble-${id}.md`}><Download aria-hidden />Markdown</a>
        <a className="btn" href={reportUrl(id, 'json')} download={`stuntdouble-${id}.json`}><Download aria-hidden />JSON</a>
        <a className="btn" href={reportUrl(id, 'junit')} download={`stuntdouble-${id}.junit.xml`}><Download aria-hidden />JUnit XML</a>
      </PageHead>
      {c?.target_kind === 'sim' && <SimBanner what="campaign" />}

      <div className="report-grid">
        <article className="panel report-doc" aria-label="Campaign report">
          <div className="panel-body">
            {md.loading && !md.data ? <Frames n={6} h={22} label="Loading report" />
              : md.error ? <ErrorPanel error={md.error} onRetry={md.reload} title={md.error.status === 404 ? 'No report yet' : 'Could not load the report'} />
              : <Markdown src={md.data!} />}
          </div>
        </article>

        <section className="panel" aria-labelledby="ev-h">
          <div className="panel-head">
            <h2 id="ev-h" className="h3">Evidence</h2>
            <span className="faint xs">Every row is a stored take. Same sha256 → byte-identical input stream.</span>
          </div>
          {camp.loading && !c ? <div className="panel-body"><Frames n={5} h={32} /></div>
            : camp.error ? <div className="panel-body"><ErrorPanel error={camp.error} onRetry={camp.reload} /></div>
            : (
              <table className="edl">
                <thead><tr><th>Take</th><th>Purpose</th><th>Stunts</th><th>Verdict</th><th className="r">Worst margin</th><th>Stream sha256</th></tr></thead>
                <tbody>
                  {takes.map((t) => {
                    const w = worstMargin(t, null)
                    const sha = t.stats?.stream_sha256
                    return (
                      <tr key={t.id}>
                        <td className="mono"><a className="rowlink" href={href('takes', t.id)}>T{takeNo(t.index)}</a></td>
                        <td><span className="purpose">{t.purpose}</span></td>
                        <td><StuntChips stunts={t.stunts} empty="—" /></td>
                        <td><Verdict v={t.verdict} /></td>
                        <td className={`num r ${w && w.margin! < 0 ? 't-cut' : ''}`}>{w ? margin(w.margin, w.margin_unit) : '—'}</td>
                        <td>{sha ? <span className="row"><code className="sha" title={sha}>{sha.slice(0, 10)}…</code><CopyButton text={sha} label="Copy" className="btn btn-sm btn-ghost" icon={false} /></span> : <span className="faint">—</span>}</td>
                      </tr>
                    )
                  })}
                  {!takes.length && <tr><td colSpan={6} className="faint">No takes recorded.</td></tr>}
                </tbody>
              </table>
            )}
        </section>
      </div>
    </div>
  )
}
