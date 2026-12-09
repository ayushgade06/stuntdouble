import { api, useApi } from '../api'
import { TakeTable } from '../components/Tables'
import { Empty, ErrorPanel, Frames, PageHead } from '../components/ui'

export function TakesScreen() {
  const takes = useApi(() => api.takes({ limit: 200 }), [])
  return (
    <div className="page">
      <PageHead eyebrow="Every run · newest first" title="Takes" />
      <section className="panel">
        {takes.loading && !takes.data ? <div className="panel-body"><Frames n={5} h={40} /></div>
          : takes.error ? <div className="panel-body"><ErrorPanel error={takes.error} onRetry={takes.reload} /></div>
          : !takes.data!.length ? <Empty title="No takes yet.">Every stunt starts with a baseline. Open a scene and run its baseline take.</Empty>
          : <TakeTable rows={takes.data!} />}
      </section>
    </div>
  )
}
