import { api, useApi } from '../api'
import { AddTarget, TargetCard } from '../components/TargetCard'
import { Empty, ErrorPanel, PageHead, Skeleton } from '../components/ui'

export function TargetsScreen() {
  const targets = useApi(api.targets, [])
  const online = targets.data?.filter((t) => t.status === 'online').length ?? 0
  return (
    <div className="page page-narrow">
      <PageHead crumbs={[['System'], ['Targets']]} title="Targets"
        lede="Where takes run: a QNX 8.0 machine running the sdd daemon, or the host simulator, which speaks the same bridge protocol in virtual time.">
        {targets.data && <span className="faint small mono">{online}/{targets.data.length} online</span>}
      </PageHead>
      {targets.loading && !targets.data ? <Skeleton n={2} h={200} label="Loading targets" />
        : targets.error ? <ErrorPanel error={targets.error} onRetry={targets.reload} />
        : (
          <div className="stack">
            {targets.data!.length === 0 && <div className="panel"><Empty title="No targets yet">Boot QNX with <code>sdd</code> (QEMU or a Raspberry Pi 5) and add it here, or start the host simulator with <code>sd serve</code>.</Empty></div>}
            {targets.data!.map((t) => <TargetCard key={t.id} t={t} onChanged={targets.reload} />)}
            <AddTarget onAdded={targets.reload} />
          </div>
        )}
    </div>
  )
}
