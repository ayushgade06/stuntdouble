// Phase 7: fixed-camera 1920x1080 screen recording of a LIVE agent campaign (real streaming UI, no follow-cam).
// usage: node scripts/record_live.mjs <base-url> <seconds>  -> capture/live/*.webm, capture/live/campaign.json
import {chromium} from 'playwright';
import fs from 'node:fs';
const [base, secs = '80', existing] = process.argv.slice(2);
fs.mkdirSync('capture/live', {recursive: true});
const b = await chromium.launch();
const ctx = await b.newContext({viewport: {width: 1920, height: 1080}, colorScheme: 'dark', recordVideo: {dir: 'capture/live', size: {width: 1920, height: 1080}}});
// the Cut card footer shows a local file path: blur it from the first frame (CSS, so no unblurred frame is recorded)
await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '.cut-foot code{filter:blur(7px)}'; document.head.appendChild(st); }));
const p = await ctx.newPage();
await p.goto(base + '#/', {waitUntil: 'networkidle'});
const scenes = await (await fetch(base + 'api/targets')).json();
const target = scenes.find((t) => t.kind === 'sim');
const res = existing ? {status: 'existing', json: async () => ({id: existing})} : await fetch(base + 'api/campaigns', {method: 'POST', headers: {'content-type': 'application/json'},
	body: JSON.stringify({scene_id: 'aeb-highway', target_id: target.id, strategy: 'agent', budget: 12, seed: 7, sut: '/data/stuntdouble/bin/aebd-bug'})});
const c = await res.json();
c.id = c.id ?? c.campaign_id; console.log("campaign", res.status, c.id);
fs.writeFileSync('capture/live/campaign.json', JSON.stringify(c, null, 1));
const t0 = Date.now();
await p.goto(base + '#/campaigns/' + c.id, {waitUntil: 'domcontentloaded'});
console.log('page opened at', (Date.now() - t0) / 1000, 's');
await p.waitForTimeout(+secs * 1000);
await ctx.close();
await b.close();
console.log('done', fs.readdirSync('capture/live'));
