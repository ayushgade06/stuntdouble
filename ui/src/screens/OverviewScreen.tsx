import { useMemo } from 'react'
import { ArrowRight, Blocks, Bot, Check, CircleDashed, Crosshair, Dices, Gavel, Scissors } from 'lucide-react'
import { api, REPLAY, useApi } from '../api'
import type { Take } from '../types'
import { href } from '../router'
import { dur, stuntSentence, takeNo, when } from '../format'
import { cutSceneId } from '../derive'
import {
  CampaignStatus, CmdLine, Empty, ErrorPanel, KindBadge, Purpose, ReproCells, Skeleton, StuntChips, Term, Verdict,
} from '../components/ui'

const PURPOSES = ['baseline', 'search', 'minimize', 'verify', 'manual'] as const
const VERDICTS = ['pass', 'fail', 'crash', 'invalid', 'error'] as const

export function OverviewScreen() {
  const scenes = useApi(api.scenes, [])
  const campaigns = useApi(api.campaigns, [])
  const takes = useApi(() => api.takes({ limit: 1000 }), [])
  const cuts = useApi(api.findings, [])
  const targets = useApi(api.targets, [])

  const latest = cuts.data?.[cuts.data.length - 1]
  const t = takes.data ?? []
  const failing = t.filter((x) => x.verdict === 'fail').length
  const reproK = cuts.data?.reduce((a, c) => a + c.finding.repro_k, 0) ?? 0
  const reproN = cuts.data?.reduce((a, c) => a + c.finding.repro_n, 0) ?? 0
  const err = scenes.error ?? campaigns.error ?? takes.error

  return (
    <div className="page">
      <section className="hero">
        <div className="hero-copy">
          <h1 className="hero-title">Break the scenario.<br />Find the failure.<br />Ship the fix.</h1>
          <p className="t-lede">
            StuntDouble replays recorded or generated sensor and CAN data into an <Term k="sut">unmodified</Term> QNX 8.0 application
            through the device paths it already reads, injects <Term k="stunt">stunts</Term> below it, and lets a
            deterministic <Term k="oracle">oracle</Term> judge every <Term k="take">take</Term>. An AI Stunt Coordinator
            hunts for failures; <Term k="ddmin">delta debugging</Term> shrinks each one into <Term k="cut">The Cut</Term>.
          </p>
          <div className="row wrap" style={{ marginTop: 20 }}>
            {latest
              ? <a className="btn btn-primary btn-lg" href={href('cuts', latest.campaign.id, latest.finding.id)}><Scissors aria-hidden />Open the latest Cut</a>
              : <a className="btn btn-primary btn-lg" href={href('campaigns', 'new')}><Crosshair aria-hidden />Start a campaign</a>}
            <a className="btn btn-lg" href={href('architecture')}><Blocks aria-hidden />How it works</a>
          </div>
        </div>
        <div className="hero-cut">
          {cuts.loading && !cuts.data ? <Skeleton n={1} h={260} label="Loading the latest Cut" />
            : latest ? <LatestCut r={latest} />
            : <div className="panel"><Empty title="No Cuts yet" icon={<Scissors />}>When a campaign finds a failure, the minimised, verified scenario appears here.</Empty></div>}
        </div>
      </section>

      {err && <ErrorPanel error={err} onRetry={() => { scenes.reload(); campaigns.reload(); takes.reload() }} />}

      <nav className="pipeline" aria-label="From scene to Cut, with live counts">
        <Stage to={['scenes']} n={scenes.data?.length} label="Scenes" sub="YAML worlds" />
        <Stage to={['campaigns']} n={campaigns.data?.length} label="Campaigns" sub="budgeted searches" />
        <Stage to={['takes']} n={takes.data?.length} label="Takes" sub="replays, all purposes" />
        <Stage to={['takes']} n={takes.data ? failing : undefined} label="CUT! takes" sub="requirement violated" tone="fail" />
        <Stage to={['cuts']} n={cuts.data?.length} label="The Cuts" sub="minimised failures" tone="fail" />
        <Stage to={['cuts']} n={cuts.data ? (reproN ? `${reproK}/${reproN}` : '0') : undefined} label="Verification runs" sub="reproduced the failure" />
      </nav>

      <div className="ov-grid">
        <section className="panel panel-flush" aria-labelledby="rc-h">
          <div className="panel-head">
            <h2 id="rc-h" className="t-h2">Recent campaigns</h2>
            <a className="btn btn-sm btn-ghost" href={href('campaigns')}>All campaigns<ArrowRight aria-hidden /></a>
          </div>
          {campaigns.loading && !campaigns.data ? <div className="panel-body"><Skeleton n={3} /></div>
            : !campaigns.data?.length ? <Empty title="No campaigns yet" action={<a className="btn" href={href('campaigns', 'new')}>Start a campaign</a>}>A campaign rolls take after take, hunting for the stunt that makes the SUT miss a requirement.</Empty>
            : (
              <ul className="clist">
                {campaigns.data.slice(0, 5).map((c) => (
                  <li key={c.id}>
                    <a href={href('campaigns', c.id)} className="clist-row">
                      <span className={`strategy-ico ${c.strategy}`} aria-hidden>{c.strategy === 'agent' ? <Bot /> : <Dices />}</span>
                      <span className="grow">
                        <span className="row" style={{ gap: 10 }}><b>{c.scene_name}</b><span className="mono xs faint">{c.id}</span></span>
                        <span className="row xs faint wrap" style={{ gap: 10 }}>
                          <span>{c.strategy === 'agent' ? `Stunt Coordinator · ${c.model}` : 'Seeded random'}</span>
                          <span>{when(c.started_at)}</span>
                          <KindBadge kind={c.target_kind} />
                        </span>
                      </span>
                      <span className="clist-nums">
                        <span><b className="num">{c.summary?.takes ?? c.n_takes}</b><span className="faint">/{c.budget}</span> <span className="faint xs">search takes</span></span>
                        <span><b className={`num ${c.n_findings ? 'c-fail' : ''}`}>{c.n_findings}</b> <span className="faint xs">Cuts</span></span>
                      </span>
                      <CampaignStatus status={c.status} />
                    </a>
                  </li>
                ))}
              </ul>
            )}
        </section>

        <section className="panel" aria-labelledby="vd-h">
          <div className="panel-head">
            <div>
              <h2 id="vd-h" className="t-h2">Oracle verdicts by take purpose</h2>
              <p className="faint xs">Minimise and verify takes are meant to fail: they confirm a Cut still breaks the requirement.</p>
            </div>
          </div>
          <div className="panel-body">
            {takes.loading && !takes.data ? <Skeleton n={5} h={22} /> : <VerdictBars takes={t} />}
          </div>
        </section>

        <section className="panel panel-flush" aria-labelledby="ac-h">
          <div className="panel-head">
            <h2 id="ac-h" className="t-h2">Latest takes</h2>
            <a className="btn btn-sm btn-ghost" href={href('takes')}>All takes<ArrowRight aria-hidden /></a>
          </div>
          {takes.loading && !takes.data ? <div className="panel-body"><Skeleton n={5} h={32} /></div>
            : !t.length ? <Empty title="No takes yet">Open a scene and run its baseline take.</Empty>
            : (
              <ol className="feed">
                {t.slice(0, 7).map((x) => (
                  <li key={x.id}>
                    <a href={href('takes', x.id)} className="feed-row">
                      <Verdict v={x.verdict} />
                      <span className="grow ellipsis">
                        <span className="mono">{x.index != null ? `T${takeNo(x.index)}` : x.id}</span>{' '}
                        <span className="faint">{x.scene_name}</span>
                      </span>
                      <Purpose p={x.purpose} />
                      <span className="faint xs mono nowrap">{when(x.started_at)}</span>
                    </a>
                  </li>
                ))}
              </ol>
            )}
        </section>

        <section className="panel" aria-labelledby="st-h">
          <div className="panel-head"><h2 id="st-h" className="t-h2">What is real, and what is pending</h2></div>
          <div className="panel-body">
            <ul className="truth-list">
              <li><Check className="c-pass" aria-hidden /><span><b>Host, campaign engine, AI coordinator, ddmin, reports</b><br /><span className="faint">Implemented and tested (pytest, plus C unit tests for the shared core).</span></span></li>
              <li><Check className="c-pass" aria-hidden /><span><b>Simulated target</b><br /><span className="faint">Same protocol, C fault engine, oracle and SUT logic as the daemon, in virtual time. Every result here comes from it.</span></span></li>
              <li><CircleDashed className="c-amber" aria-hidden /><span><b>QNX daemon <code>sdd</code>, <code>sdctl</code>, QNX image</b><br /><span className="faint">Builds with QNX SDP 8.0 <code>qcc</code> for x86_64 and aarch64le; not yet run on QNX (no target booted).</span></span></li>
              <li><Gavel aria-hidden /><span><b>Who decides</b><br /><span className="faint">The oracle decides every verdict and ddmin produces every Cut. The AI only proposes experiments; numbers in its prose are checked against stored results.</span></span></li>
            </ul>
            <div className="row wrap" style={{ marginTop: 14 }}>
              {targets.data?.map((tg) => (
                <a key={tg.id} href={href('targets')} className="target-pill">
                  <span className={`dot dot-${tg.status}`} aria-hidden /><span className="mono">{tg.name}</span><KindBadge kind={tg.kind} qnx={tg.qnx} arch={tg.arch} />
                </a>
              ))}
              {REPLAY && <span className="faint xs">Target status as recorded.</span>}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

function Stage({ to, n, label, sub, tone }: { to: string[]; n: number | string | undefined; label: string; sub: string; tone?: 'fail' }) {
  return (
    <a className={`stage-cell ${tone ? `stage-${tone}` : ''}`} href={href(...to)}>
      <span className="stage-n num">{n ?? <span className="skel" style={{ display: 'inline-block', width: 40, height: 24 }} />}</span>
      <span className="stage-label">{label}</span>
      <span className="stage-sub">{sub}</span>
    </a>
  )
}

function LatestCut({ r }: { r: { campaign: { id: string; scene_name: string; target_kind: string | null }; finding: import('../types').Finding } }) {
  const f = r.finding
  const before = f.original_stunts.reduce((a, s) => a + s.duration_ms, 0)
  const after = f.minimal_stunts.reduce((a, s) => a + s.duration_ms, 0)
  return (
    <article className="cut-ticket" aria-label="Latest Cut">
      <div className="spread">
        <span className="cut-stamp sm">CUT!</span>
        <span className="row xs faint"><span className="mono">{cutSceneId(f)}</span></span>
      </div>
      <a className="cut-ticket-what" href={href('cuts', r.campaign.id, f.id)}>{f.minimal_stunts.map(stuntSentence).join(' ')}</a>
      <p className="small muted">breaks <span className="mono" style={{ color: 'var(--tx)' }}>{f.prop}</span> on {r.campaign.scene_name}.</p>
      <StuntChips stunts={f.minimal_stunts} />
      <div className="cut-ticket-facts">
        <div><span className="label">Stunt time</span><span className="num">{dur(before)} → <b>{dur(after)}</b></span></div>
        <div><span className="label">Stunts</span><span className="num">{f.original_stunts.length} → <b>{f.minimal_stunts.length}</b></span></div>
        <div><span className="label">Reproduced</span><span className="row"><ReproCells k={f.repro_k} n={f.repro_n} small /><span className="num">{f.repro_k}/{f.repro_n}</span></span></div>
      </div>
      <CmdLine cmd={f.cut_cli} label="Copy replay command" />
    </article>
  )
}

function VerdictBars({ takes }: { takes: Take[] }) {
  const rows = useMemo(() => PURPOSES.map((p) => {
    const ts = takes.filter((t) => t.purpose === p)
    return { p, n: ts.length, by: VERDICTS.map((v) => ({ v, n: ts.filter((t) => t.verdict === v).length })) }
  }).filter((r) => r.n > 0), [takes])
  const max = Math.max(1, ...rows.map((r) => r.n))
  if (!rows.length) return <p className="faint small">No takes yet.</p>
  return (
    <div className="vbars">
      {rows.map((r) => (
        <div key={r.p} className="vbar-row">
          <Purpose p={r.p} />
          <div className="vbar-track" role="img" aria-label={`${r.p}: ${r.by.filter((b) => b.n).map((b) => `${b.n} ${b.v === 'fail' ? 'CUT!' : b.v}`).join(', ')}`}>
            <div className="vbar" style={{ width: `${(r.n / max) * 100}%` }}>
              {r.by.filter((b) => b.n).map((b) => <span key={b.v} className={`vseg vseg-${b.v}`} style={{ flexGrow: b.n }} title={`${b.n} ${b.v}`} />)}
            </div>
          </div>
          <span className="vbar-n num">
            {r.by.filter((b) => b.n).map((b) => <span key={b.v} className={b.v === 'pass' ? 'c-pass' : b.v === 'fail' ? 'c-fail' : 'faint'}>{b.n}</span>)}
          </span>
        </div>
      ))}
      <div className="row xs faint" style={{ gap: 14, marginTop: 6 }}>
        <span className="row" style={{ gap: 5 }}><i className="vseg vseg-pass legend-sw" />PASS</span>
        <span className="row" style={{ gap: 5 }}><i className="vseg vseg-fail legend-sw" />CUT!</span>
        <span className="row" style={{ gap: 5 }}><i className="vseg vseg-crash legend-sw" />CRASH</span>
        <span className="row" style={{ gap: 5 }}><i className="vseg vseg-invalid legend-sw" />INVALID / ERROR</span>
      </div>
    </div>
  )
}
