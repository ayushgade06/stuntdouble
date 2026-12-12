import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Tooltip } from 'radix-ui'
import { FlaskConical, History, Menu, Search, Radio } from 'lucide-react'
import { api, HealthCtx, REPLAY, useApi } from './api'
import type { Health } from './types'
import { href, useRoute } from './router'
import { Sidebar, NAV } from './components/layout/Sidebar'
import { CommandMenu } from './components/layout/CommandMenu'
import { Empty, Skeleton } from './components/ui'
import { OverviewScreen } from './screens/OverviewScreen'
import { ScenesScreen } from './screens/ScenesScreen'
import { CampaignsScreen } from './screens/CampaignsScreen'
import { CampaignScreen } from './screens/CampaignScreen'
import { StartCampaignScreen } from './screens/StartCampaignScreen'
import { ReportScreen } from './screens/ReportScreen'
import { TakesScreen } from './screens/TakesScreen'
import { TakeScreen } from './screens/TakeScreen'
import { CutsScreen } from './screens/CutsScreen'
import { CutScreen } from './screens/CutScreen'
import { TargetsScreen } from './screens/TargetsScreen'
import { ArchitectureScreen } from './screens/ArchitectureScreen'

// Heavier screens load on demand: the YAML editor (CodeMirror) and the docs-backed pages.
const SceneScreen = lazy(() => import('./screens/SceneScreen').then((m) => ({ default: m.SceneScreen })))
const BenchScreen = lazy(() => import('./screens/BenchScreen').then((m) => ({ default: m.BenchScreen })))
const CodelabScreen = lazy(() => import('./screens/CodelabScreen').then((m) => ({ default: m.CodelabScreen })))

function screenFor([section, id, sub]: string[]): ReactNode {
  switch (section ?? '') {
    case '': return <OverviewScreen />
    case 'scenes': return id ? <SceneScreen key={id} id={id} /> : <ScenesScreen />
    case 'campaigns':
      if (id === 'new') return <StartCampaignScreen />
      if (id && sub === 'report') return <ReportScreen key={id} id={id} />
      return id ? <CampaignScreen key={id} id={id} /> : <CampaignsScreen />
    case 'takes': return id ? <TakeScreen key={id} id={id} /> : <TakesScreen />
    case 'cuts': return id && sub ? <CutScreen key={sub} campaignId={id} findingId={sub} /> : <CutsScreen />
    case 'bench': return <BenchScreen />
    case 'architecture': return <ArchitectureScreen />
    case 'codelab': return <CodelabScreen step={id} />
    case 'targets': return <TargetsScreen />
  }
  return null
}

export function App() {
  const route = useRoute()
  const path = route.join('/')
  const [health, setHealth] = useState<Health | null | undefined>(undefined)
  const [menu, setMenu] = useState(false)
  const [cmdk, setCmdk] = useState(false)
  const campaigns = useApi(api.campaigns, [])
  const targets = useApi(api.targets, [])
  useEffect(() => { api.health().then(setHealth, () => setHealth(null)) }, [])
  useEffect(() => { document.querySelector('.stage')?.scrollTo(0, 0); setMenu(false) }, [path])
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setCmdk((o) => !o) }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  const section = route[0] ?? ''
  const navItem = NAV.flatMap((g) => g.items).find((i) => i.key === section)
  const screen = screenFor(route)
  const nCuts = campaigns.data?.reduce((a, c) => a + c.n_findings, 0)
  const counts = {
    campaigns: campaigns.data ? { n: campaigns.data.length } : undefined,
    cuts: nCuts != null ? { n: nCuts, cut: nCuts > 0 } : undefined,
  }
  const kinds = new Set(targets.data?.map((t) => t.kind))
  const title = navItem?.label ?? 'Not found'
  useEffect(() => { document.title = `${title} · StuntDouble` }, [title])

  return (
    <HealthCtx.Provider value={health}>
      <Tooltip.Provider>
        <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
        <div className="shell">
          <Sidebar section={section} counts={counts} open={menu} onNavigate={() => setMenu(false)} />
          {menu && <div className="scrim" onClick={() => setMenu(false)} aria-hidden />}
          <div className="main">
            <header className="topbar">
              <button className="btn btn-ghost btn-icon menu-btn" onClick={() => setMenu(true)} aria-label="Open navigation"><Menu aria-hidden /></button>
              <div className="topbar-title grow ellipsis"><b>{title}</b></div>
              {REPLAY
                ? <span className="env env-replay env-hide-sm"><History aria-hidden width={13} />Recorded replay · read-only</span>
                : health ? <span className="env env-live env-hide-sm"><Radio aria-hidden width={13} />Live host</span> : null}
              {kinds.has('sim') && <span className="env env-sim"><FlaskConical aria-hidden width={13} />Simulated target</span>}
              {kinds.has('qnx') && <span className="env env-hide-sm">QNX target</span>}
              <button className="search-btn" onClick={() => setCmdk(true)} aria-label="Search and jump (Ctrl+K)">
                <Search aria-hidden /><span className="search-text">Jump to…</span><kbd>Ctrl K</kbd>
              </button>
            </header>
            {REPLAY && (
              <div className="notice" role="note">
                <FlaskConical aria-hidden />
                <span><b>Recorded session, read-only.</b> Real host API responses from one agent campaign and its Cuts replayed against the fixed build, shot on the host simulator in virtual time, not on QNX hardware. Run <code>sd serve</code> locally to shoot your own takes.</span>
              </div>
            )}
            <main id="main" className="stage" tabIndex={-1}>
              <div key={path} className="page-enter">
                <Suspense fallback={<div className="page"><Skeleton n={4} h={80} label="Loading page" /></div>}>
                  {screen ?? (
                    <div className="page">
                      <Empty title="This page does not exist" action={<a className="btn" href={href()}>Go to the overview</a>}>
                        Nothing lives at <code>#/{path}</code>.
                      </Empty>
                    </div>
                  )}
                </Suspense>
              </div>
            </main>
          </div>
        </div>
        <CommandMenu open={cmdk} onOpenChange={setCmdk} />
      </Tooltip.Provider>
    </HealthCtx.Provider>
  )
}
