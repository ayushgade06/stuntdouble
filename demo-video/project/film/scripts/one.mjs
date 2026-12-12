// usage: node scripts/one.mjs <url> <name> [scrollY]  -> capture/newui/<name>.png + .txt
import {chromium} from 'playwright';
import fs from 'node:fs';
const [url, name, y = 0] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({viewport: {width: 1920, height: 1080}, colorScheme: 'dark'});
await p.goto(url, {waitUntil: 'networkidle'}); await p.waitForTimeout(2000);
if (+y) { await p.evaluate((y) => { const m = document.querySelector('main') ?? document.scrollingElement; let c = m; for (const e of document.querySelectorAll('*')) if (e.scrollHeight > e.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) { c = e; break; } c.scrollTop = y; }, +y); await p.waitForTimeout(700); }
await p.screenshot({path: `capture/newui/${name}.png`});
fs.writeFileSync(`capture/newui/${name}.txt`, await p.evaluate(() => document.body.innerText));
await b.close();
