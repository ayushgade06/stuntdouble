import { api, useApi } from '../api'
import { go, href } from '../router'
import { dur } from '../format'
import { Empty, ErrorPanel, Frames, PageHead } from '../components/ui'

export function ScenesScreen() {
  const scenes = useApi(api.scenes, [])
  return (
    <div className="page">
      <PageHead eyebrow="Scenarios · YAML on the host" title="Scenes" />
      <section className="panel">
        {scenes.loading && !scenes.data ? <div className="panel-body"><Frames n={4} h={40} /></div>
          : scenes.error ? <div className="panel-body"><ErrorPanel error={scenes.error} onRetry={scenes.reload} /></div>
          : !scenes.data!.length ? (
            <Empty title="No scenes yet.">Create one from a template with <code>sd scene new aeb-highway</code>, or import a candump/CSV recording.</Empty>
          ) : (
            <table className="edl">
              <thead><tr><th>Scene</th><th>Source</th><th className="r">Length</th><th>Channels</th><th className="r">Signals</th><th>Properties</th><th>SUT</th><th>File</th></tr></thead>
              <tbody>
                {scenes.data!.map((s) => (
                  <tr key={s.id} className="clickable" onClick={() => go('scenes', s.id)}>
                    <td><a className="rowlink scene-name" href={href('scenes', s.id)} onClick={(e) => e.stopPropagation()}>{s.name}</a>
                      {s.description && <div className="faint small">{s.description}</div>}</td>
                    <td><span className="purpose">{s.source}</span></td>
                    <td className="num r">{dur(s.duration_ms)}</td>
                    <td className="mono small">{s.channels.map((c) => `${c.name}:${c.kind}`).join('  ')}</td>
                    <td className="num r">{s.signals.length}</td>
                    <td className="mono small">{s.props.map((p) => p.name).join(', ') || <span className="faint">none</span>}</td>
                    <td className="mono small">{s.sut?.path ?? '—'}</td>
                    <td className="mono small faint">{s.path}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </section>
    </div>
  )
}
