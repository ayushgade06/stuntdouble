import { useEffect, useState } from 'react'
import { api, HealthCtx, REPLAY } from './api'
import type { Health } from './types'
import { useRoute } from './router'
import { Rail } from './components/Rail'
import { SetScreen } from './screens/SetScreen'
import { ScenesScreen } from './screens/ScenesScreen'
import { SceneEditor } from './screens/SceneEditor'
import { TakesScreen } from './screens/TakesScreen'
import { TakeScreen } from './screens/TakeScreen'
import { CampaignsScreen } from './screens/CampaignsScreen'
import { CampaignScreen } from './screens/CampaignScreen'
import { ReportScreen } from './screens/ReportScreen'
import { StartCampaignScreen } from './screens/StartCampaignScreen'
import { Empty } from './components/ui'

export function App() {
  const route = useRoute()
  const [health, setHealth] = useState<Health | null | undefined>(undefined)
  useEffect(() => { api.health().then(setHealth, () => setHealth(null)) }, [])

  const [section, id, sub] = route
  let screen
  if (!section) screen = <SetScreen />
  else if (section === 'scenes') screen = id ? <SceneEditor key={id} id={id} /> : <ScenesScreen />
  else if (section === 'takes') screen = id ? <TakeScreen key={id} id={id} /> : <TakesScreen />
  else if (section === 'campaigns') {
    if (id === 'new') screen = <StartCampaignScreen />
    else if (id && sub === 'report') screen = <ReportScreen key={id} id={id} />
    else if (id) screen = <CampaignScreen key={id} id={id} />
    else screen = <CampaignsScreen />
  } else screen = <div className="page"><Empty title="No such stage">Nothing is shooting at <code>#{route.join('/')}</code>.</Empty></div>

  useEffect(() => { document.querySelector('.stage')?.scrollTo(0, 0) }, [route.join('/')])

  return (
    <HealthCtx.Provider value={health}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
      <div className="shell">
        <Rail section={section ?? ''} />
        <main id="main" className="stage" tabIndex={-1}>
          {REPLAY && (
            <div className="replay-banner" role="note">
              <b>RECORDED REPLAY · READ-ONLY</b>
              <span>A real recorded session: one agent campaign (101 takes) plus its Cuts re-run against the fixed build, shot on the host simulator in virtual time, not QNX hardware. Run <code>sd serve</code> locally to shoot your own.</span>
            </div>
          )}
          {screen}
        </main>
      </div>
    </HealthCtx.Provider>
  )
}
