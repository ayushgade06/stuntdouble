// Survey every Stunt Board route at 1920x1080: viewport + full-page screenshots and page text.
// usage: node scripts/survey.mjs <base-url>  -> capture/newui/<name>.png|_full.png|.txt
import {chromium} from 'playwright';
import fs from 'node:fs';
const base = process.argv[2];
const b = await chromium.launch();
const p = await b.newPage({viewport: {width: 1920, height: 1080}, colorScheme: 'dark'});
const api = async (u) => (await fetch(base + u)).json();
const camps = await api('api/campaigns');
const c = camps.find((x) => x.id === 'c_ad7371cd5c46') ?? camps[0];
const routes = {overview: '#/', scenes: '#/scenes', scene: '#/scenes/aeb-highway', campaigns: '#/campaigns', newcamp: '#/campaigns/new',
	camp: `#/campaigns/${c.id}`, report: `#/campaigns/${c.id}/report`, takes: '#/takes', take07: '#/takes/t_a4725a92d423', hook: '#/takes/t_f66ed1373e5a',
	cuts: '#/cuts', bench: '#/bench', arch: '#/architecture', codelab: '#/codelab', targets: '#/targets'};
for (const [n, r] of Object.entries(routes)) {
	await p.goto(base + r, {waitUntil: 'networkidle'});
	await p.waitForTimeout(2000);
	await p.screenshot({path: `capture/newui/${n}.png`});
	fs.writeFileSync(`capture/newui/${n}.txt`, await p.evaluate(() => document.body.innerText));
	const h = await p.evaluate(() => Math.max(...[...document.querySelectorAll('*')].map((e) => e.scrollHeight)));
	console.log(n, r, 'scrollH', h);
}
// first Cut link from the cuts list
await p.goto(base + '#/cuts', {waitUntil: 'networkidle'}); await p.waitForTimeout(1500);
console.log('cut links', await p.evaluate(() => [...document.querySelectorAll('a')].map((a) => a.getAttribute('href')).filter((h) => h && h.startsWith('#/cuts/'))));
await b.close();
