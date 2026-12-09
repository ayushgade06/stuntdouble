import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Play, Save } from 'lucide-react'
import { api, ApiError, useApi } from '../api'
import type { SceneSummary, ValidateResult } from '../types'
import { go, href } from '../router'
import { dur } from '../format'
import { ErrorPanel, Frames, PageHead, StuntChips } from '../components/ui'

type VState = { phase: 'idle' | 'checking' | 'done' | 'error'; res?: ValidateResult; err?: ApiError }

export function SceneEditor({ id }: { id: string }) {
  const scene = useApi(() => api.scene(id), [id])
  const targets = useApi(api.targets, [])
  const [yaml, setYaml] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [v, setV] = useState<VState>({ phase: 'idle' })
  const [saving, setSaving] = useState(false)
  const [saveErr, setSaveErr] = useState<ApiError | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [targetId, setTargetId] = useState('')
  const [rolling, setRolling] = useState(false)
  const [rollErr, setRollErr] = useState<ApiError | null>(null)
  const gutter = useRef<HTMLDivElement>(null)

  useEffect(() => { if (scene.data && yaml === null) { setYaml(scene.data.yaml); setSaved(scene.data.yaml) } }, [scene.data, yaml])
  useEffect(() => {
    if (!targetId && targets.data?.length) setTargetId((targets.data.find((t) => t.status === 'online') ?? targets.data[0]).id)
  }, [targets.data, targetId])

  // Live, debounced validation. Stale responses are dropped via the `live` flag.
  useEffect(() => {
    if (yaml === null) return
    let live = true
    setV((s) => ({ ...s, phase: 'checking' }))
    const t = setTimeout(() => {
      api.validateScene(yaml).then(
        (res) => live && setV({ phase: 'done', res }),
        (err: ApiError) => live && setV({ phase: 'error', err }),
      )
    }, 450)
    return () => { live = false; clearTimeout(t) }
  }, [yaml])

  const dirty = yaml !== null && yaml !== saved
  const valid = v.phase === 'done' && v.res?.ok
  const lines = useMemo(() => (yaml ?? '').split('\n').length, [yaml])

  const save = async () => {
    if (yaml === null || !dirty) return
    setSaving(true); setSaveErr(null)
    try {
      await api.saveScene(id, yaml)
      setSaved(yaml); setSavedAt(new Date().toLocaleTimeString('en-GB'))
    } catch (e) { setSaveErr(e as ApiError) } finally { setSaving(false) }
  }
  const roll = async () => {
    setRolling(true); setRollErr(null)
    try {
      const r = await api.startTake({ scene_id: id, target_id: targetId, stunts: [] })
      go('takes', r.take_id)
    } catch (e) { setRollErr(e as ApiError) } finally { setRolling(false) }
  }

  if (scene.loading && !scene.data) return <div className="page"><Frames n={1} h={420} label="Loading scene" /></div>
  if (scene.error) return <div className="page"><ErrorPanel error={scene.error} onRetry={scene.reload} /></div>
  const s = scene.data!
  const summary: Partial<SceneSummary> = (v.res?.summary as Partial<SceneSummary>) ?? s
  const errors = [...(v.res?.errors ?? []), ...(saveErr?.errors ?? [])]

  return (
    <div className="page page-editor">
      <PageHead eyebrow={<><a href={href('scenes')}>Scenes</a> / {s.path}</>} title={<span className="ident">{s.name}</span>}>
        <span className="faint small mono" aria-live="polite">{dirty ? 'Unsaved changes' : savedAt ? `Saved ${savedAt}` : 'Saved'}</span>
        <button className="btn mut" onClick={save} disabled={!dirty || saving} title="Save (Ctrl+S)">
          <Save aria-hidden />{saving ? 'Saving…' : 'Save'}
        </button>
      </PageHead>

      <div className="editor-grid">
        <section className="panel editor-panel" aria-label="Scene YAML">
          <div className="panel-head">
            <span className="label">scene.yaml</span>
            <span className="faint xs mono">{lines} lines · <kbd>Ctrl</kbd>+<kbd>S</kbd> to save</span>
          </div>
          <div className="code-editor">
            <div className="code-gutter" ref={gutter} aria-hidden>
              {Array.from({ length: lines }, (_, i) => <div key={i}>{i + 1}</div>)}
            </div>
            <textarea
              className="code-area"
              value={yaml ?? ''}
              spellCheck={false}
              wrap="off"
              aria-label="Scene YAML source"
              aria-describedby="val-status"
              onChange={(e) => setYaml(e.target.value)}
              onScroll={(e) => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save() }
                if (e.key === 'Tab' && !e.shiftKey) {
                  e.preventDefault()
                  const el = e.currentTarget, a = el.selectionStart, b = el.selectionEnd
                  const next = el.value.slice(0, a) + '  ' + el.value.slice(b)
                  setYaml(next)
                  requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = a + 2 })
                }
              }}
            />
          </div>
          {saveErr && !saveErr.errors?.length && <div className="panel-body"><ErrorPanel error={saveErr} title="Save failed" /></div>}
        </section>

        <aside className="stack">
          <section className="panel" aria-labelledby="val-h">
            <div className="panel-head">
              <h2 id="val-h" className="h3">Validation</h2>
              <span id="val-status" className={`val val-${v.phase === 'done' ? (valid ? 'ok' : 'bad') : v.phase}`} aria-live="polite">
                {v.phase === 'checking' ? 'Checking…' : v.phase === 'error' ? 'Validator unavailable'
                  : v.phase === 'done' ? (valid ? <><Check aria-hidden /> Valid scene</> : `${errors.length} problem${errors.length === 1 ? '' : 's'}`) : ''}
              </span>
            </div>
            {v.phase === 'error' && v.err && <div className="panel-body"><ErrorPanel error={v.err} /></div>}
            {errors.length > 0 && (
              <ul className="val-errors">
                {errors.map((e, i) => <li key={i}><code className="val-path">{e.path || '(root)'}</code><span>{e.msg}</span></li>)}
              </ul>
            )}
          </section>

          <section className="panel" aria-labelledby="sum-h">
            <div className="panel-head"><h2 id="sum-h" className="h3">Breakdown</h2>
              <span className="faint xs mono">{summary.source ?? ''} · {dur(summary.duration_ms)}</span></div>
            <div className="panel-body breakdown">
              <div>
                <div className="label">Channels</div>
                <div className="row wrap">{(summary.channels ?? []).map((c) => <span key={c.name} className="kv mono">{c.name}<span className="faint">:{c.kind}</span></span>)}</div>
              </div>
              <div>
                <div className="label">Signals · truth signals are hidden from the SUT</div>
                <div className="row wrap">{(summary.signals ?? []).map((n) => <span key={n} className={`kv mono ${n.startsWith('true_') ? 'kv-truth' : ''}`}>{n}</span>)}</div>
              </div>
              <div>
                <div className="label">Properties</div>
                <ul className="props-list">
                  {(summary.props ?? []).map((p) => (
                    <li key={p.name}><span className="mono">{p.name}</span> <span className="purpose">{p.type}</span><div className="faint small mono">{p.text}</div></li>
                  ))}
                  {!summary.props?.length && <li className="faint">No properties — nothing can CUT!</li>}
                </ul>
              </div>
              {summary.sut && <div><div className="label">SUT</div><span className="mono">{summary.sut.path}</span> <span className="faint mono">prio {summary.sut.prio}</span></div>}
              {!!summary.stunts?.length && <div><div className="label">Scripted stunts</div><StuntChips stunts={summary.stunts} /></div>}
            </div>
          </section>

          <section className="panel mut" aria-labelledby="bl-h">
            <div className="panel-head"><h2 id="bl-h" className="h3">Baseline take</h2></div>
            <div className="panel-body stack">
              <p className="faint small">Roll the scene with no stunts injected. If the baseline fails, no stunt result can be trusted.</p>
              {targets.error ? <ErrorPanel error={targets.error} onRetry={targets.reload} />
                : !targets.data?.length ? <p className="muted small">No targets — add one on the <a href={href()}>Set</a>.</p>
                : (
                  <div className="field">
                    <label htmlFor="bl-target">Target</label>
                    <select id="bl-target" className="select" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                      {targets.data.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.kind === 'sim' ? 'SIMULATED (virtual time)' : t.kind === 'qnx' ? `QNX ${t.qnx ?? ''}` : 'unknown'} · {t.status}</option>)}
                    </select>
                  </div>
                )}
              {dirty && <p className="note">Save first — takes run the scene file on the host, not this unsaved draft.</p>}
              {rollErr && <ErrorPanel error={rollErr} title={rollErr.code === 'E_BUSY' ? 'Target is busy' : 'Could not roll take'} />}
              <button className="btn btn-primary" onClick={roll} disabled={!targetId || dirty || rolling}>
                <Play aria-hidden />{rolling ? 'Rolling…' : 'Run baseline take'}
              </button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}
