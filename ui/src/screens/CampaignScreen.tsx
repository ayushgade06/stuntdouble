import { useEffect, useMemo, useState } from 'react'
import { Tabs } from 'radix-ui'
import { Bot, Dices, FileText, Gavel, RefreshCw, Scissors, Square, Zap, ArrowUpRight, ListTree, Film } from 'lucide-react'
import { api, ApiError, campaignEventsUrl, subscribe, useApi } from '../api'
import type { Campaign, Finding, MinimizeStep, Series, Stunt, Take } from '../types'
import { href } from '../router'
import { dur, margin, takeNo, when, worstMargin } from '../format'
import { cutSceneId, elapsed } from '../derive'
import { MarginChart } from '../components/MarginChart'
import { Timeline } from '../components/Timeline'
import {
  ActionButton, Authority, CampaignStatus, Empty, ErrorPanel, KindBadge, PageHead, Purpose, ReproCells, SimNote, Skeleton, StuntChips, Term, Verdict,
} from '../components/ui'

type Ev =
  | { e: 'take_started'; d: { take_id: string; index: number | null; purpose: Take['purpose']; stunts: Stunt[]; hypothesis: string | null } }
  | { e: 'take_done'; d: { take: Take } }
  | { e: 'hypothesis'; d: { index: number; text: string } }
  | { e: 'agent_note'; d: { text: string } }
  | { e: 'minimize_step'; d: MinimizeStep }
  | { e: 'cut_ready'; d: { finding: Finding } }
  | { e: 'finished'; d: { status: Campaign['status'] } }
  | { e: 'error'; d: { message?: string } }

type Lite = Omit<Pick<Take, 'id' | 'purpose' | 'stunts' | 'hypothesis' | 'verdict' | 'props'>, never> & { index: number | null; seq: number }

/** One step of the search: what the AI proposed, what was injected, what the oracle saw, and what ddmin made of it. */
interface Turn {
  index: number | null
  hyp: string | null
  takeId: string | null
  stunts: Stunt[]
  take: Lite | null
  steps: MinimizeStep[]
  cut: Finding | null
  notes: string[]
}

function derive(evs: Ev[], snapshot: Take[]) {
  const takes = new Map<string, Lite>()
  ;[...snapshot].sort((a, b) => (a.started_at < b.started_at ? -1 : 1)).forEach((t, i) => takes.set(t.id, { ...t, seq: -snapshot.length + i }))
  const turns: Turn[] = []
  const notes: string[] = []
  let cur: Turn | null = null
  const newTurn = (index: number | null, hyp: string | null) => { cur = { index, hyp, takeId: null, stunts: [], take: null, steps: [], cut: null, notes: [] }; turns.push(cur); return cur }
  evs.forEach((ev, seq) => {
    switch (ev.e) {
      case 'hypothesis': newTurn(ev.d.index, ev.d.text); break
      case 'take_started': {
        const prev = takes.get(ev.d.take_id)
        if (!prev?.verdict) takes.set(ev.d.take_id, { id: ev.d.take_id, index: ev.d.index, purpose: ev.d.purpose, stunts: ev.d.stunts ?? [], hypothesis: ev.d.hypothesis, verdict: null, props: [], seq })
        else takes.set(ev.d.take_id, { ...prev, seq })
        if (ev.d.purpose === 'baseline' || ev.d.purpose === 'search' || ev.d.purpose === 'manual') {
          const t: Turn = cur && !cur.takeId && cur.index === ev.d.index ? cur : newTurn(ev.d.index, ev.d.hypothesis)
          t.takeId = ev.d.take_id; t.stunts = ev.d.stunts ?? []; t.hyp ??= ev.d.hypothesis
        }
        break
      }
      case 'take_done': {
        const seqPrev = takes.get(ev.d.take.id)?.seq ?? seq
        takes.set(ev.d.take.id, { ...ev.d.take, seq: seqPrev })
        break
      }
      case 'minimize_step': (cur as Turn | null)?.steps.push(ev.d); break
      case 'cut_ready': if (cur) (cur as Turn).cut = ev.d.finding; break
      case 'agent_note': if (cur) (cur as Turn).notes.push(ev.d.text); else notes.push(ev.d.text); break
    }
  })
  for (const t of turns) if (t.takeId) t.take = takes.get(t.takeId) ?? null
  const ordered = [...takes.values()].sort((a, b) => a.seq - b.seq)
  return { ordered, turns, notes }
}

export function CampaignScreen({ id }: { id: string }) {
  const camp = useApi(() => api.campaign(id), [id])
  const targets = useApi(api.targets, [])
  const sceneId = camp.data?.scene_id
  const scene = useApi(() => (sceneId ? api.scene(sceneId) : Promise.resolve(null)), [sceneId])
  const [evs, setEvs] = useState<Ev[]>([])
  const [status, setStatus] = useState<Campaign['status'] | null>(null)
  const [dropped, setDropped] = useState(false)
  const [nonce, setNonce] = useState(0)
  const [stopping, setStopping] = useState(false)
  const [stopErr, setStopErr] = useState<ApiError | null>(null)
  const [flash, setFlash] = useState<{ index: number | null; prop: string } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date().toISOString())

  // Seed from the REST snapshot, then follow the SSE stream (the host replays history to late subscribers first).
  const loaded = camp.data
  useEffect(() => {
    if (!loaded) return
    setStatus(loaded.status); setEvs([]); setDropped(false)
    const live = loaded.status === 'running'
    let flashed = loaded.takes.some((t) => t.verdict === 'fail')
    const add = (ev: Ev) => setEvs((l) => [...l, ev])
    const on = <K extends Ev['e']>(e: K) => (d: Extract<Ev, { e: K }>['d']) => add({ e, d } as Ev)
    const close = subscribe(campaignEventsUrl(id), {
      take_started: on('take_started'),
      take_done: (d: { take: Take }) => {
        add({ e: 'take_done', d })
        if (live && !flashed && d.take.verdict === 'fail') {
          flashed = true
          setFlash({ index: d.take.index, prop: d.take.props.find((p) => p.verdict === 'fail')?.name ?? '' })
        }
      },
      hypothesis: on('hypothesis'), agent_note: on('agent_note'), minimize_step: on('minimize_step'), cut_ready: on('cut_ready'),
      finished: (d: { status: Campaign['status'] }) => { add({ e: 'finished', d }); setStatus(d.status); close(); camp.reload() },
      error: (d: { message?: string }) => add({ e: 'error', d: { message: d?.message ?? String(d) } }),
    }, () => setDropped(true))
    return close
  }, [loaded?.id, nonce]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 3200); return () => clearTimeout(t) }, [flash])
  const running = (status ?? loaded?.status) === 'running'
  useEffect(() => { if (!running) return; const t = setInterval(() => setNow(new Date().toISOString()), 1000); return () => clearInterval(t) }, [running])

  const { ordered, turns, notes } = useMemo(() => derive(evs, loaded?.takes ?? []), [evs, loaded])
  const findings = useMemo(() => {
    const m = new Map((loaded?.findings ?? []).map((f) => [f.id, f]))
    for (const ev of evs) if (ev.e === 'cut_ready') m.set(ev.d.finding.id, ev.d.finding)
    return [...m.values()]
  }, [evs, loaded])
  const propNames = useMemo(() => [...new Set(ordered.flatMap((c) => c.props?.map((p) => p.name) ?? []))], [ordered])
  const [prop, setProp] = useState<string | null>(null)
  const activeProp = prop ?? findings[0]?.prop ?? propNames[0] ?? null
  const points = useMemo(() => ordered
    .filter((c) => c.verdict && (c.purpose === 'baseline' || c.purpose === 'search'))
    .map((c) => ({ c, w: worstMargin(c, activeProp) }))
    .filter((x) => x.w)
    .map(({ c, w }) => ({ index: c.index ?? 0, margin: w!.margin as number, failed: c.verdict === 'fail', takeId: c.id, unit: w!.margin_unit })), [ordered, activeProp])

  const defaultSel = findings[0]?.original_take ?? [...ordered].reverse().find((t) => t.purpose === 'search' && t.verdict)?.id ?? ordered[ordered.length - 1]?.id ?? null
  const sel = selected ?? defaultSel

  if (camp.loading && !camp.data) return <div className="page"><Skeleton n={1} h={90} label="Loading campaign" /><div style={{ height: 16 }} /><Skeleton n={3} h={120} /></div>
  if (camp.error) return <div className="page"><ErrorPanel error={camp.error} onRetry={camp.reload} /></div>
  const c = camp.data!
  const st = status ?? c.status
  const target = targets.data?.find((t) => t.id === c.target_id)
  const done = ordered.filter((x) => x.verdict)
  const nSearch = done.filter((x) => x.purpose === 'search').length // the budget counts search takes only
  const nFail = done.filter((x) => x.verdict === 'fail').length
  const rolling = ordered.find((x) => !x.verdict)
  const ai = c.strategy === 'agent'

  const stop = async () => {
    setStopping(true); setStopErr(null)
    try { await api.stopCampaign(id) } catch (e) { setStopErr(e as ApiError); setStopping(false) }
  }

  const statusLine = running
    ? stopping ? 'Stopping after the current take…'
      : rolling ? `Running ${rolling.purpose} take${rolling.index != null ? ` ${takeNo(rolling.index)}` : ''}`
      : 'Waiting for the next take'
    : `${st === 'finished' ? 'Finished' : st === 'stopped' ? 'Stopped' : 'Ended with an error'}: ${done.length} takes, ${findings.length} Cut${findings.length === 1 ? '' : 's'}`

  return (
    <div className="page page-wide">
      <PageHead crumbs={[['Campaigns', ['campaigns']], [c.id]]}
        title={<span className="row wrap" style={{ gap: 12 }}>{c.scene_name}<CampaignStatus status={st} /></span>}>
        {running && <ActionButton className="btn btn-danger" onClick={stop} disabled={stopping}><Square aria-hidden />{stopping ? 'Stopping…' : 'Stop campaign'}</ActionButton>}
        {!running && <a className="btn" href={href('campaigns', id, 'report')}><FileText aria-hidden />Report</a>}
      </PageHead>

      <dl className="meta-strip">
        <div><dt>Strategy</dt><dd>{ai ? <span className="tag tag-ai"><Bot aria-hidden />Stunt Coordinator · {c.model}</span> : <span className="tag"><Dices aria-hidden />Seeded random</span>}</dd></div>
        <div><dt>Target</dt><dd className="row">{c.target_name}<KindBadge kind={c.target_kind} qnx={target?.qnx} arch={target?.arch} /></dd></div>
        <div><dt>SUT</dt><dd className="mono">{c.sut ?? 'scene default'}</dd></div>
        <div><dt>Seed</dt><dd className="mono">{c.seed}</dd></div>
        <div><dt>Started</dt><dd className="mono">{when(c.started_at)}</dd></div>
        <div><dt>Elapsed</dt><dd className="mono">{elapsed(c.started_at, running ? now : c.finished_at)}</dd></div>
      </dl>

      <section className="budget-panel panel" aria-label="Budget and progress">
        <div className="budget-top">
          <div className="budget-fig"><span className="label">Search budget</span><span className="num budget-n">{nSearch}<span className="faint">/{c.budget}</span></span></div>
          <div className="budget-fig"><span className="label">Takes in all</span><span className="num budget-n">{done.length}</span></div>
          <div className="budget-fig"><span className="label">CUT! takes</span><span className={`num budget-n ${nFail ? 'c-fail' : ''}`}>{nFail}</span></div>
          <div className="budget-fig"><span className="label">Cuts</span><span className={`num budget-n ${findings.length ? 'c-fail' : ''}`}>{findings.length}</span></div>
          <div className="budget-fig"><span className="label">First CUT! at search take</span><span className="num budget-n">{c.summary?.takes_to_first_failure ?? '—'}</span></div>
          <p className="budget-status grow" role="status" aria-live="polite">{running && <span className="pulse" aria-hidden style={{ color: 'var(--cyan)' }} />}{statusLine}</p>
        </div>
        <div className="budget-bar" aria-hidden><span style={{ width: `${Math.min(100, (nSearch / Math.max(c.budget, 1)) * 100)}%` }} /></div>
        <TakeStrip takes={ordered} selected={sel} onSelect={setSelected} />
      </section>

      {c.target_kind === 'sim' && <SimNote what="campaign" />}
      {stopErr && <ErrorPanel error={stopErr} title="Stop failed" />}
      {c.error && <ErrorPanel error={new Error(c.error)} title="Campaign error" />}
      {dropped && running && (
        <div className="note row">Live stream interrupted.
          <button className="btn btn-sm" onClick={() => { setDropped(false); setNonce((n) => n + 1) }}><RefreshCw aria-hidden />Reconnect</button></div>
      )}

      {findings.length > 0 && (
        <div className="cut-row">
          {findings.map((f) => (
            <a key={f.id} className="cut-mini" href={href('cuts', id, f.id)}>
              <Scissors aria-hidden className="c-fail" />
              <span className="grow">
                <b>{f.minimal_stunts.map((s) => s.type).join(' + ')}</b> breaks <span className="mono">{f.prop}</span>
                <span className="faint xs mono" style={{ display: 'block' }}>{cutSceneId(f)}</span>
              </span>
              <ReproCells k={f.repro_k} n={f.repro_n} small />
              <ArrowUpRight aria-hidden className="faint" />
            </a>
          ))}
        </div>
      )}

      <div className="work-grid">
        <div className="stack">
          <SelectedTake takeId={sel} campaign={c} signals={scene.data?.signals} propText={(n) => scene.data?.props.find((p) => p.name === n)?.text} sceneDur={scene.data?.duration_ms} />

          <section className="panel" aria-labelledby="ci-h">
            <div className="panel-head">
              <div>
                <h2 id="ci-h" className="t-h2">Closing in</h2>
                <p className="faint xs">Worst <Term k="margin">margin</Term> per search take. Below the red line the requirement broke. Click a point to open its take.</p>
              </div>
              {propNames.length > 1 && (
                <select className="select select-sm mono" aria-label="Requirement to chart" value={activeProp ?? ''} onChange={(e) => setProp(e.target.value)}>
                  {propNames.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              )}
            </div>
            <div className="panel-body">
              {points.length ? <MarginChart points={points} unit={points[0].unit} /> : <p className="faint small">Margins appear as search takes finish.</p>}
            </div>
          </section>
        </div>

        <aside className="panel coord" aria-labelledby="coord-h">
          <div className="panel-head coord-head">
            <div>
              <h2 id="coord-h" className="t-h2">{ai ? 'Stunt Coordinator' : 'Search log'}</h2>
              <p className="faint xs">{ai ? 'Stored hypotheses, actions and evidence, per search take.' : 'Seeded random sampling: no hypotheses, same oracle and minimiser.'}</p>
            </div>
          </div>
          <div className="coord-legend">
            {ai && <Authority who="ai" />}<Authority who="oracle" /><Authority who="ddmin" />
          </div>
          <ol className="turns" aria-live="polite" aria-label="Search turns">
            {turns.length === 0 && <li className="faint small" style={{ padding: 16 }}>{running ? 'Waiting for the first take…' : 'No turns recorded.'}</li>}
            {turns.map((t, i) => <TurnCard key={i} t={t} ai={ai} campaignId={id} selected={sel} onSelect={setSelected} />)}
            {notes.map((n, i) => <li key={`n${i}`} className="turn"><div className="turn-line"><Bot aria-hidden className="c-ai" /><span className="turn-k c-ai">Note</span><span>{n}</span></div></li>)}
          </ol>
        </aside>
      </div>

      <Tabs.Root defaultValue="events" className="section">
        <Tabs.List className="tabs-list" aria-label="Campaign records">
          <Tabs.Trigger className="tabs-trigger" value="events"><ListTree aria-hidden />Event stream<span className="tab-n">{evs.length}</span></Tabs.Trigger>
          <Tabs.Trigger className="tabs-trigger" value="takes"><Film aria-hidden />Take history<span className="tab-n">{ordered.length}</span></Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content className="tabs-content" value="events"><EventStream evs={evs} running={running} /></Tabs.Content>
        <Tabs.Content className="tabs-content" value="takes"><TakeHistory takes={ordered} onSelect={setSelected} /></Tabs.Content>
      </Tabs.Root>

      {flash && (
        <div className="cut-flash" role="alert" onClick={() => setFlash(null)}>
          <span className="cut-stamp">CUT!</span>
          <span className="mono small">{flash.index != null ? `Take ${takeNo(flash.index)}` : 'A take'} broke {flash.prop}. Minimising…</span>
        </div>
      )}
    </div>
  )
}

/** Every take of the campaign in the order it ran: tall = search, short = minimise, dot-sized = verify. */
function TakeStrip({ takes, selected, onSelect }: { takes: Lite[]; selected: string | null; onSelect: (id: string) => void }) {
  if (!takes.length) return null
  return (
    <div className="strip-wrap">
      <div className="take-strip" role="listbox" aria-label="All takes in run order">
        {takes.map((t) => (
          <button key={t.id} role="option" aria-selected={selected === t.id} className={`ts ts-${t.purpose} ts-${t.verdict ?? 'running'}`} onClick={() => onSelect(t.id)}
            title={`${t.purpose}${t.index != null ? ` take ${takeNo(t.index)}` : ''}: ${t.verdict === 'fail' ? 'CUT!' : t.verdict ?? 'running'}`}
            aria-label={`${t.purpose} take${t.index != null ? ` ${takeNo(t.index)}` : ''}, ${t.verdict === 'fail' ? 'CUT' : t.verdict ?? 'running'}`} />
        ))}
      </div>
      <div className="row xs faint wrap" style={{ gap: 14 }}>
        <span><i className="ts ts-search ts-pass legend" />search</span>
        <span><i className="ts ts-minimize ts-pass legend" />minimise</span>
        <span><i className="ts ts-verify ts-fail legend" />verify</span>
        <span className="c-pass">green PASS</span><span className="c-fail">red CUT!</span>
      </div>
    </div>
  )
}

function TurnCard({ t, ai, campaignId, selected, onSelect }: { t: Turn; ai: boolean; campaignId: string; selected: string | null; onSelect: (id: string) => void }) {
  const take = t.take
  const w = take ? worstMargin(take, null) : null
  const shrink = t.steps.filter((s) => s.phase !== 'verify')
  const verify = [...t.steps].reverse().find((s) => s.phase === 'verify')
  return (
    <li className={`turn ${take?.verdict === 'fail' ? 'turn-fail' : ''} ${selected && selected === t.takeId ? 'turn-sel' : ''}`}>
      <div className="turn-top">
        <button className="turn-id" onClick={() => t.takeId && onSelect(t.takeId)} disabled={!t.takeId}>
          {t.index != null ? `T${takeNo(t.index)}` : 'take'} <Purpose p={take?.purpose ?? 'search'} />
        </button>
        <Verdict v={take?.verdict ?? null} />
      </div>
      {ai && t.hyp && <div className="turn-line"><Bot aria-hidden className="c-ai" /><span className="turn-k c-ai">Hypothesis</span><q>{t.hyp}</q></div>}
      <div className="turn-line"><Zap aria-hidden className="c-amber" /><span className="turn-k">Tested</span><StuntChips stunts={t.stunts} empty="baseline: no stunts" /></div>
      {take?.verdict && (
        <div className="turn-line"><Gavel aria-hidden /><span className="turn-k">Oracle</span>
          <span>{w ? <><span className="mono">{w.name}</span> <span className={`num ${w.margin! < 0 ? 'c-fail' : 'c-pass'}`}>{margin(w.margin, w.margin_unit)}</span></> : take.verdict}</span>
        </div>
      )}
      {shrink.length > 0 && (
        <div className="turn-line"><Scissors aria-hidden className="c-amber" /><span className="turn-k c-amber">ddmin</span>
          <span>{shrink.length} minimise takes → {shrink[shrink.length - 1].n_stunts} stunt{shrink[shrink.length - 1].n_stunts === 1 ? '' : 's'}
            {verify?.n != null && <>, verified <b className="num">{verify.k ?? 0}/{verify.n}</b></>}
            {t.cut && <> · <a href={href('cuts', campaignId, t.cut.id)}>open The Cut</a></>}</span>
        </div>
      )}
      {ai && t.notes.map((n, i) => <div key={i} className="turn-line"><Bot aria-hidden className="c-ai" /><span className="turn-k c-ai">Next</span><span className="muted">{n}</span></div>)}
    </li>
  )
}

function SelectedTake({ takeId, campaign, signals, propText, sceneDur }: { takeId: string | null; campaign: Campaign; signals?: string[]; propText: (n: string) => string | undefined; sceneDur?: number }) {
  const [series, setSeries] = useState<Series | null>(null)
  const [err, setErr] = useState<ApiError | null>(null)
  const take = useApi(() => (takeId ? api.take(takeId) : Promise.resolve(null)), [takeId])
  const t = take.data
  useEffect(() => {
    setSeries(null); setErr(null)
    if (!takeId || !t?.verdict || !signals) return
    let ok = true
    api.series(takeId, signals).then((s) => ok && setSeries(s), (e) => ok && setErr(e))
    return () => { ok = false }
  }, [takeId, t?.verdict, signals])
  const firstV = t?.props.map((p) => p.first_violation_ms).filter((x): x is number => x != null).sort((a, b) => a - b)[0]
  const span = t?.stunts.length ? [Math.min(...t.stunts.map((s) => s.start_ms)), Math.max(...t.stunts.map((s) => s.start_ms + s.duration_ms))] : null
  const view: [number, number] | null = span ? [Math.max(0, Math.min(span[0], firstV ?? span[0]) - 2000), Math.max(span[1], firstV ?? 0) + 1500] : null

  return (
    <section className="panel" aria-labelledby="sel-h">
      <div className="panel-head">
        <div className="row wrap" style={{ gap: 10 }}>
          <h2 id="sel-h" className="t-h2">Telemetry{t ? <>: {t.index != null ? `take ${takeNo(t.index)}` : 'take'}</> : null}</h2>
          {t && <><Purpose p={t.purpose} /><Verdict v={t.verdict} /></>}
        </div>
        {t && <a className="btn btn-sm" href={href('takes', t.id)}>Open take<ArrowUpRight aria-hidden /></a>}
      </div>
      <div className="panel-body">
        {!takeId ? <Empty title="No take selected">Pick a take in the strip above.</Empty>
          : take.loading && !t ? <Skeleton n={3} h={96} />
          : !t ? null
          : !t.verdict ? <p className="faint small">This take is still running. Open it to watch the live signals.</p>
          : err ? <ErrorPanel error={err} title="Could not load signals" />
          : !series ? <Skeleton n={3} h={96} label="Loading signals" />
          : (
            <>
              {t.props.filter((p) => p.verdict === 'fail').map((p) => (
                <p key={p.name} className="small" style={{ marginBottom: 10 }}>
                  <span className="c-fail">CUT!</span> <span className="mono">{p.name}</span> <span className="faint">({propText(p.name)})</span>{' '}
                  {p.latency_ms != null && <>responded in <b className="num">{p.latency_ms} ms</b>, </>}margin <b className="num c-fail">{margin(p.margin, p.margin_unit)}</b>.
                </p>
              ))}
              <Timeline durationMs={series.duration_ms ?? sceneDur ?? 0} tMs={series.t_ms} signals={series.signals} stunts={series.stunts}
                violations={series.violations} props={t.props.map((p) => ({ name: p.name, verdict: p.verdict }))} view={view} />
            </>
          )}
        {campaign.target_kind === 'sim' && t?.verdict && <p className="faint xs" style={{ marginTop: 8 }}>Virtual time ({dur(t.duration_ms)} of host compute).</p>}
      </div>
    </section>
  )
}

const EV_WHO: Record<string, 'ai' | 'oracle' | 'ddmin' | 'engine'> = {
  hypothesis: 'ai', agent_note: 'ai', take_done: 'oracle', minimize_step: 'ddmin', cut_ready: 'ddmin', take_started: 'engine', finished: 'engine', error: 'engine',
}
function evText(ev: Ev): string {
  switch (ev.e) {
    case 'take_started': return `${ev.d.purpose} take${ev.d.index != null ? ` ${takeNo(ev.d.index)}` : ''} started with ${ev.d.stunts?.length ?? 0} stunt(s)`
    case 'take_done': { const w = worstMargin(ev.d.take, null); return `${ev.d.take.purpose}${ev.d.take.index != null ? ` T${takeNo(ev.d.take.index)}` : ''}: ${ev.d.take.verdict === 'fail' ? 'CUT!' : ev.d.take.verdict?.toUpperCase()}${w ? `  ${w.name} ${margin(w.margin, w.margin_unit)}` : ''}` }
    case 'hypothesis': return `T${takeNo(ev.d.index)} hypothesis: ${ev.d.text}`
    case 'agent_note': return ev.d.text
    case 'minimize_step': return ev.d.phase === 'verify' && ev.d.n != null ? `verify: reproduced ${ev.d.k ?? 0}/${ev.d.n}` : `${ev.d.phase}: ${ev.d.n_stunts} stunt(s) → ${ev.d.verdict === 'fail' ? 'still CUT!' : ev.d.verdict ?? '…'}`
    case 'cut_ready': return `The Cut is ready: ${ev.d.finding.minimal_stunts.length} stunt(s), reproduced ${ev.d.finding.repro_k}/${ev.d.finding.repro_n}`
    case 'finished': return `campaign ${ev.d.status}`
    case 'error': return ev.d.message ?? 'error'
  }
}

function EventStream({ evs, running }: { evs: Ev[]; running: boolean }) {
  const [who, setWho] = useState<'all' | 'ai' | 'oracle' | 'ddmin'>('all')
  const rows = evs.map((ev, i) => ({ ev, i, w: EV_WHO[ev.e] })).filter((r) => who === 'all' || r.w === who)
  return (
    <section className="panel panel-flush" aria-label="Event stream">
      <div className="toolbar">
        <div className="seg" role="group" aria-label="Source">
          {(['all', 'ai', 'oracle', 'ddmin'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={who === k} onClick={() => setWho(k)}>{k === 'all' ? 'All' : k === 'ai' ? 'Coordinator' : k === 'oracle' ? 'Oracle' : 'ddmin'}</button>
          ))}
        </div>
        <span className="faint xs">{running ? 'Streaming over SSE.' : 'Recorded events, replayed in order.'}</span>
      </div>
      {!rows.length ? <p className="panel-body faint small">No events.</p> : (
        <ol className="evlog" role="log">
          {rows.map(({ ev, i, w }) => (
            <li key={i} className={`ev ev-${w} ${ev.e === 'take_done' && ev.d.take.verdict === 'fail' ? 'ev-cut' : ''}`}>
              <span className="ev-seq mono">{String(i + 1).padStart(4, '0')}</span>
              <span className="ev-name mono">{ev.e}</span>
              <span className="ev-text">{evText(ev)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function TakeHistory({ takes, onSelect }: { takes: Lite[]; onSelect: (id: string) => void }) {
  return (
    <section className="panel panel-flush" aria-label="Take history">
      <div className="table-wrap" style={{ maxHeight: 520 }}>
        <table className="dtable">
          <thead><tr><th>#</th><th>Take</th><th>Purpose</th><th>Stunts</th><th>Verdict</th><th className="r">Worst margin</th><th /></tr></thead>
          <tbody>
            {takes.map((t, i) => {
              const w = worstMargin(t, null)
              return (
                <tr key={t.id} className="clickable" onClick={() => { onSelect(t.id); window.scrollTo({ top: 0 }); document.querySelector('.stage')?.scrollTo({ top: 0, behavior: 'smooth' }) }}>
                  <td className="faint mono xs">{i + 1}</td>
                  <td className="mono">{t.index != null ? `T${takeNo(t.index)}` : <span className="faint">{t.id}</span>}</td>
                  <td><Purpose p={t.purpose} /></td>
                  <td><StuntChips stunts={t.stunts} empty="none" /></td>
                  <td><Verdict v={t.verdict} /></td>
                  <td className={`r num ${w && w.margin! < 0 ? 'c-fail' : ''}`}>{w ? margin(w.margin, w.margin_unit) : '—'}</td>
                  <td className="r"><a className="btn btn-sm btn-ghost" href={href('takes', t.id)} onClick={(e) => e.stopPropagation()}>Open</a></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
