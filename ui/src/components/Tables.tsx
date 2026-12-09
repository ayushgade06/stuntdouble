import type { CampaignSummary, Take } from '../types'
import { dur, margin, takeNo, when, worstMargin } from '../format'
import { go, href } from '../router'
import { StuntChips, Verdict } from './ui'

const STATUS: Record<string, string> = { running: 'Rolling', finished: 'Wrapped', stopped: 'Stopped', error: 'Error' }

export function CampaignStatus({ status }: { status: string }) {
  return <span className={`cstatus cstatus-${status}`}><span className="cstatus-dot" aria-hidden />{STATUS[status] ?? status}</span>
}

export function CampaignTable({ rows }: { rows: CampaignSummary[] }) {
  return (
    <table className="edl">
      <thead>
        <tr>
          <th>Campaign</th><th>Scene</th><th>Target</th><th>Strategy</th><th className="r">Takes</th>
          <th className="r">CUT!s</th><th className="r">Cuts</th><th>Status</th><th>Started</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.id} className="clickable" onClick={() => go('campaigns', c.id)}>
            <td className="mono"><a className="rowlink" href={href('campaigns', c.id)} onClick={(e) => e.stopPropagation()}>{c.id.slice(0, 12)}</a></td>
            <td>{c.scene_name}</td>
            <td>{c.target_name}{c.target_kind === 'sim' && <span className="tag-sim" title="Simulated target · virtual time">SIM</span>}</td>
            <td className="mono">{c.strategy}</td>
            <td className="num r">{c.n_takes}<span className="faint">/{c.budget}</span></td>
            <td className={`num r ${c.n_failures ? 't-cut' : 'faint'}`}>{c.n_failures}</td>
            <td className="num r">{c.n_findings || <span className="faint">0</span>}</td>
            <td><CampaignStatus status={c.status} /></td>
            <td className="mono faint">{when(c.started_at)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function TakeTable({ rows, showScene = true }: { rows: Take[]; showScene?: boolean }) {
  return (
    <table className="edl">
      <thead>
        <tr>
          <th>Take</th>{showScene && <th>Scene</th>}<th>Purpose</th><th>Stunts</th><th>Verdict</th>
          <th className="r">Worst margin</th><th>Started</th><th className="r">Length</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((t) => {
          const w = worstMargin(t, null)
          return (
            <tr key={t.id} className="clickable" onClick={() => go('takes', t.id)}>
              <td className="mono"><a className="rowlink" href={href('takes', t.id)} onClick={(e) => e.stopPropagation()}>{t.campaign_id ? `T${takeNo(t.index)}` : t.id.slice(0, 10)}</a></td>
              {showScene && <td>{t.scene_name}</td>}
              <td><span className="purpose">{t.purpose}</span></td>
              <td><StuntChips stunts={t.stunts} empty="—" /></td>
              <td><Verdict v={t.verdict} /></td>
              <td className={`num r ${w && w.margin! < 0 ? 't-cut' : ''}`}>{w ? margin(w.margin, w.margin_unit) : '—'}</td>
              <td className="mono faint">{when(t.started_at)}</td>
              <td className="num r faint">{dur(t.duration_ms)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
