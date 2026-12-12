import { useEffect, useState } from 'react'
import { Command } from 'cmdk'
import { Dialog } from 'radix-ui'
import { Crosshair, Film, Scissors, ScrollText } from 'lucide-react'
import { api, type FindingRef } from '../../api'
import type { CampaignSummary, SceneSummary, Take } from '../../types'
import { go } from '../../router'
import { cutSceneId } from '../../derive'
import { takeNo, when } from '../../format'
import { NAV } from './Sidebar'

/** ⌘K / Ctrl+K: jump to any page, scene, campaign, Cut or recent take. Data loads when the menu first opens. */
export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [data, setData] = useState<{ scenes: SceneSummary[]; campaigns: CampaignSummary[]; cuts: FindingRef[]; takes: Take[] } | null>(null)
  useEffect(() => {
    if (!open || data) return
    Promise.all([api.scenes(), api.campaigns(), api.findings(), api.takes({ limit: 1000 })])
      .then(([scenes, campaigns, cuts, takes]) => setData({ scenes, campaigns, cuts, takes: takes.slice(0, 40) }), () => setData({ scenes: [], campaigns: [], cuts: [], takes: [] }))
  }, [open, data])

  const run = (...to: (string | number)[]) => { onOpenChange(false); go(...to) }
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">Go to</Dialog.Title>
          <Command className="cmdk" label="Go to" loop>
            <Command.Input placeholder="Jump to a page, scene, campaign, Cut or take…" autoFocus />
            <Command.List>
              <Command.Empty>{data ? 'Nothing matches.' : 'Loading…'}</Command.Empty>
              <Command.Group heading="Pages">
                {NAV.flatMap((g) => g.items).map(({ key, label, Icon }) => (
                  <Command.Item key={key} value={`page ${label}`} onSelect={() => run(...(key ? [key] : []))}><Icon aria-hidden />{label}</Command.Item>
                ))}
                <Command.Item value="page new campaign start" onSelect={() => run('campaigns', 'new')}><Crosshair aria-hidden />Start a campaign</Command.Item>
              </Command.Group>
              {data && data.cuts.length > 0 && (
                <Command.Group heading="The Cuts">
                  {data.cuts.map(({ campaign, finding }) => (
                    <Command.Item key={finding.id} value={`cut ${cutSceneId(finding)} ${finding.prop} ${finding.minimal_stunts.map((s) => s.type).join(' ')}`}
                      onSelect={() => run('cuts', campaign.id, finding.id)}>
                      <Scissors aria-hidden className="c-fail" />{finding.minimal_stunts.map((s) => s.type).join(' + ')} breaks {finding.prop}
                      <span className="cmd-meta">{finding.repro_k}/{finding.repro_n}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {data && data.scenes.length > 0 && (
                <Command.Group heading="Scenes">
                  {data.scenes.map((s) => (
                    <Command.Item key={s.id} value={`scene ${s.name}`} onSelect={() => run('scenes', s.id)}><ScrollText aria-hidden />{s.name}</Command.Item>
                  ))}
                </Command.Group>
              )}
              {data && data.campaigns.length > 0 && (
                <Command.Group heading="Campaigns">
                  {data.campaigns.map((c) => (
                    <Command.Item key={c.id} value={`campaign ${c.id} ${c.scene_name} ${c.strategy}`} onSelect={() => run('campaigns', c.id)}>
                      <Crosshair aria-hidden />{c.scene_name}<span className="faint mono xs">{c.id}</span><span className="cmd-meta">{when(c.started_at)}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {data && data.takes.length > 0 && (
                <Command.Group heading="Recent takes">
                  {data.takes.map((t) => (
                    <Command.Item key={t.id} value={`take ${t.id} ${t.scene_name} ${t.purpose} ${t.verdict}`} onSelect={() => run('takes', t.id)}>
                      <Film aria-hidden />{t.index != null ? `T${takeNo(t.index)}` : t.id}<span className="faint xs">{t.scene_name} · {t.purpose}</span>
                      <span className="cmd-meta">{t.verdict === 'fail' ? 'CUT!' : t.verdict ?? 'running'}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
            </Command.List>
            <div className="cmdk-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
