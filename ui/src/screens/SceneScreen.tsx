import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, Check, CircleAlert, FileCode2, Play, Save, Scissors } from 'lucide-react'
import { api, ApiError, REPLAY, useApi } from '../api'
import type { SceneSummary, ValidateResult } from '../types'
import { go, href } from '../router'
import { dur, tc, when } from '../format'
import { cutSceneId } from '../derive'
import { YamlEditor, type YamlEditorHandle } from '../components/YamlEditor'
import { ActionButton, ErrorPanel, PageHead, Skeleton, StuntChips, Term, Verdict } from '../components/ui'

type VState = { phase: 'idle' | 'checking' | 'done' | 'error' | 'offline'; res?: ValidateResult; err?: ApiError }
interface SearchSpace { types?: string[]; window_ms?: [number, number]; duration_ms?: [number, number]; max_stunts?: number }

/** Top-level YAML keys and their line numbers: the editor outline. */
const outline = (src: string) => src.split('\n').flatMap((l, i) => {
  const m = /^([A-Za-z_][\w-]*):/.exec(l)
  return m ? [{ key: m[1], line: i + 1 }] : []
})

export function SceneScreen({ id }: { id: string }) {
  const scene = useApi(() => api.scene(id), [id])
  const targets = useApi(api.targets, [])
  const takes = useApi(() => api.takes({ scene_id: id, limit: 20 }), [id])
  const cuts = useApi(api.findings, [])
  const [yaml, setYaml] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [v, setV] = useState<VState>({ phase: 'idle' })
  const [saving, setSaving] = useState(false)
  const [saveErr, setSaveErr] = useState<ApiError | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [targetId, setTargetId] = useState('')
  const [rolling, setRolling] = useState(false)
  const [rollErr, setRollErr] = useState<ApiError | null>(null)
  const ed = useRef<YamlEditorHandle>(null)

  useEffect(() => { if (scene.data && yaml === null) { setYaml(scene.data.yaml); setSaved(scene.data.yaml) } }, [scene.data, yaml])
  useEffect(() => {
    if (!targetId && targets.data?.length) setTargetId((targets.data.find((t) => t.status === 'online') ?? targets.data[0]).id)
  }, [targets.data, targetId])

  // Live, debounced validation against the host's own scene compiler. Stale responses are dropped.
  useEffect(() => {
    if (yaml === null) return
    if (REPLAY) { setV({ phase: 'offline' }); return }
    let live = true
    setV((s) => ({ ...s, phase: 'checking' }))
    const t = setTimeout(() => {
      api.validateScene(yaml).then((res) => live && setV({ phase: 'done', res }), (err: ApiError) => live && setV({ phase: 'error', err }))
    }, 450)
    return () => { live = false; clearTimeout(t) }
  }, [yaml])

  const dirty = yaml !== null && yaml !== saved
  const valid = v.phase === 'done' && v.res?.ok
  const sections = useMemo(() => outline(yaml ?? ''), [yaml])
  const cut = cuts.data?.find((r) => cutSceneId(r.finding) === id)

  const save = async () => {
    if (yaml === null || !dirty || REPLAY) return
    setSaving(true); setSaveErr(null)
    try {
      await api.saveScene(id, yaml)
      setSaved(yaml); setSavedAt(new Date().toLocaleTimeString('en-GB'))
    } catch (e) { setSaveErr(e as ApiError) } finally { setSaving(false) }
  }
  const roll = async () => {
    setRolling(true); setRollErr(null)
    try { go('takes', (await api.startTake({ scene_id: id, target_id: targetId, stunts: [] })).take_id) }
    catch (e) { setRollErr(e as ApiError) } finally { setRolling(false) }
  }
  // ponytail: maps a validation path to the first line naming its last key; good enough to jump near the problem.
  const lineOf = (path: string) => {
    const key = path.split('.').filter((p) => !/^\d+$/.test(p)).pop()
    const i = key ? (yaml ?? '').split('\n').findIndex((l) => new RegExp(`^\\s*-?\\s*${key}:`).test(l)) : -1
    return i >= 0 ? i + 1 : null
  }

  if (scene.loading && !scene.data) return <div className="page"><Skeleton n={1} h={64} /><div style={{ height: 16 }} /><Skeleton n={1} h={520} label="Loading scene" /></div>
  if (scene.error) return <div className="page"><ErrorPanel error={scene.error} onRetry={scene.reload} /></div>
  const s = scene.data!
  const summary: Partial<SceneSummary> = (v.res?.summary as Partial<SceneSummary>) ?? s
  const errors = [...(v.res?.errors ?? []), ...(saveErr?.errors ?? [])]
  const ss = (summary.search_space ?? {}) as SearchSpace

  return (
    <div className="page page-wide">
      <PageHead crumbs={[['Scenes', ['scenes']], [s.name]]} title={<span className="mono-title">{s.name}</span>} lede={s.description ?? undefined}>
        {cut && <a className="btn" href={href('cuts', cut.campaign.id, cut.finding.id)}><Scissors aria-hidden className="c-fail" />From a Cut</a>}
        <span className="faint xs" aria-live="polite">{REPLAY ? 'Read-only replay' : dirty ? 'Unsaved changes' : savedAt ? `Saved ${savedAt}` : 'Saved'}</span>
        <ActionButton className="btn btn-primary" onClick={save} disabled={!dirty || saving} title="Save (Ctrl+S)">
          <Save aria-hidden />{saving ? 'Saving…' : 'Save scene'}
        </ActionButton>
      </PageHead>

      <ol className="flow-strip" aria-label="How a scene becomes a verdict">
        <li className="on"><FileCode2 aria-hidden /><span><b>Scene</b> YAML, validated by the host compiler</span></li>
        <li><ArrowDown aria-hidden /><span><b><Term k="reel">Reel</Term></b> compiled and uploaded when a take starts</span></li>
        <li><ArrowDown aria-hidden /><span><b><Term k="take">Take</Term></b> replayed through the device paths</span></li>
        <li><ArrowDown aria-hidden /><span><b>Verdict</b> from the on-target <Term k="oracle">oracle</Term></span></li>
      </ol>

      <div className="editor-grid">
        <nav className="panel editor-outline" aria-label="YAML outline">
          <div className="panel-head"><h2 className="t-h3">Outline</h2></div>
          <ul>
            {sections.map((sec) => (
              <li key={sec.key + sec.line}><button onClick={() => ed.current?.gotoLine(sec.line)}><span>{sec.key}</span><span className="mono faint xs">{sec.line}</span></button></li>
            ))}
          </ul>
          <div className="panel-body xs faint">Click a section to jump to it.</div>
        </nav>

        <section className="panel editor-main" aria-label="Scene YAML">
          <div className="panel-head">
            <span className="mono xs">{s.path}</span>
            <span id="val-status" className={`val val-${v.phase === 'done' ? (valid ? 'ok' : 'bad') : v.phase}`} aria-live="polite">
              {v.phase === 'checking' ? 'Checking…' : v.phase === 'error' ? 'Validator unavailable' : v.phase === 'offline' ? 'Validation runs on a live host'
                : v.phase === 'done' ? (valid ? <><Check aria-hidden />Valid scene</> : <><CircleAlert aria-hidden />{errors.length} problem{errors.length === 1 ? '' : 's'}</>) : ''}
            </span>
          </div>
          {yaml !== null && <YamlEditor ref={ed} value={yaml} onChange={setYaml} readOnly={REPLAY} onSave={save} label={`YAML source of scene ${s.name}`} />}
          {errors.length > 0 && (
            <ul className="val-errors" aria-label="Validation problems">
              {errors.map((e, i) => {
                const line = lineOf(e.path)
                return (
                  <li key={i}>
                    <CircleAlert aria-hidden className="c-fail" />
                    <code>{e.path || '(root)'}</code><span className="grow">{e.msg}</span>
                    {line && <button className="btn btn-sm btn-ghost" onClick={() => ed.current?.gotoLine(line)}>Line {line}</button>}
                  </li>
                )
              })}
            </ul>
          )}
          {saveErr && !saveErr.errors?.length && <div className="panel-body"><ErrorPanel error={saveErr} title="Save failed" /></div>}
          {v.phase === 'error' && v.err && <div className="panel-body"><ErrorPanel error={v.err} title="Validator unavailable" /></div>}
        </section>

        <aside className="stack editor-side">
          <section className="panel" aria-labelledby="bd-h">
            <div className="panel-head"><h2 id="bd-h" className="t-h3">Breakdown</h2><span className="faint xs mono">{summary.source} · {dur(summary.duration_ms)}</span></div>
            <div className="panel-body stack" style={{ gap: 14 }}>
              <div>
                <div className="label">Channels (device paths the SUT opens)</div>
                <div className="row wrap" style={{ marginTop: 6 }}>{(summary.channels ?? []).map((c) => <span key={c.name} className="tag">/dev/{c.name} <span className="faint">{c.kind}</span></span>)}</div>
              </div>
              <div>
                <div className="label">Signals</div>
                <div className="row wrap" style={{ marginTop: 6, gap: 4 }}>
                  {(summary.signals ?? []).map((n) => <span key={n} className={`tag ${n.startsWith('true_') ? '' : 'tag-qnx'}`} title={n.startsWith('true_') ? 'Ground truth: seen by the oracle, never by the SUT' : 'Sensed or SUT output'}>{n}</span>)}
                </div>
                <p className="faint xs" style={{ marginTop: 6 }}>Grey <span className="mono">true_*</span> signals are ground truth: the oracle sees them, the SUT never does.</p>
              </div>
              <div>
                <div className="label">Requirements checked by the oracle</div>
                <ul className="req-list" style={{ marginTop: 6 }}>
                  {(summary.props ?? []).map((p) => <li key={p.name} className="req-full"><span className="row"><span className="mono">{p.name}</span><span className="purpose">{p.type}</span></span><span className="faint mono xs">{p.text}</span></li>)}
                  {!summary.props?.length && <li className="faint">No requirements: nothing can fail.</li>}
                </ul>
              </div>
              {summary.sut && <div><div className="label">System under test</div><div className="mono small" style={{ marginTop: 4 }}>{summary.sut.path} <span className="faint">SCHED_FIFO {summary.sut.prio}</span></div></div>}
              {ss.types && (
                <div>
                  <div className="label">Fault search space</div>
                  <div className="ss-grid">
                    <span className="faint">Types</span><span className="chips">{ss.types.map((x) => <span key={x} className="chip" style={{ paddingLeft: 7 }}><span className="chip-type">{x}</span></span>)}</span>
                    {ss.window_ms && <><span className="faint">Window</span><span className="mono xs">{tc(ss.window_ms[0])} to {tc(ss.window_ms[1])}</span></>}
                    {ss.duration_ms && <><span className="faint">Length</span><span className="mono xs">{dur(ss.duration_ms[0])} to {dur(ss.duration_ms[1])}</span></>}
                    {ss.max_stunts && <><span className="faint">At once</span><span className="mono xs">up to {ss.max_stunts}</span></>}
                  </div>
                </div>
              )}
              {!!summary.stunts?.length && <div><div className="label">Scripted stunts</div><div style={{ marginTop: 6 }}><StuntChips stunts={summary.stunts} /></div></div>}
            </div>
          </section>

          <section className="panel" aria-labelledby="bl-h">
            <div className="panel-head"><h2 id="bl-h" className="t-h3">Baseline take</h2></div>
            <div className="panel-body stack" style={{ gap: 10 }}>
              <p className="faint small">Run the scene with no stunts. If the baseline fails, no stunt result can be trusted.</p>
              {targets.data?.length ? (
                <div className="field">
                  <label htmlFor="bl-target">Target</label>
                  <select id="bl-target" className="select" value={targetId} onChange={(e) => setTargetId(e.target.value)} disabled={REPLAY}>
                    {targets.data.map((t) => <option key={t.id} value={t.id}>{t.name}: {t.kind === 'sim' ? 'simulated, virtual time' : t.kind === 'qnx' ? `QNX ${t.qnx ?? ''}` : 'unknown'} ({t.status})</option>)}
                  </select>
                </div>
              ) : <p className="muted small">No targets. Add one under <a href={href('targets')}>Targets</a>.</p>}
              {dirty && <p className="note">Save first: takes run the scene file on the host, not this draft.</p>}
              {rollErr && <ErrorPanel error={rollErr} title={rollErr.code === 'E_BUSY' ? 'Target is busy' : 'Could not start the take'} />}
              <ActionButton className="btn" onClick={roll} disabled={!targetId || dirty || rolling} reason={dirty ? 'Save the scene first.' : undefined}>
                <Play aria-hidden />{rolling ? 'Starting…' : 'Run baseline take'}
              </ActionButton>
            </div>
          </section>

          <section className="panel panel-flush" aria-labelledby="rt-h">
            <div className="panel-head"><h2 id="rt-h" className="t-h3">Recent takes of this scene</h2></div>
            {!takes.data?.length ? <p className="panel-body faint small">{takes.loading ? 'Loading…' : 'Never run.'}</p> : (
              <ol className="feed">
                {takes.data.slice(0, 6).map((t) => (
                  <li key={t.id}><a className="feed-row" href={href('takes', t.id)}><Verdict v={t.verdict} /><span className="grow mono xs ellipsis">{t.sut?.split('/').pop()}</span><span className="faint xs">{when(t.started_at)}</span></a></li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </div>
    </div>
  )
}
