import {chromium} from 'playwright';
import fs from 'node:fs';
const [base, out, ...routes] = process.argv.slice(2);
fs.mkdirSync(out, {recursive: true});
const b = await chromium.launch();
const p = await b.newPage({viewport: {width: 1920, height: 1080}, colorScheme: 'dark'});
for (const r of routes) {
  const [n, h] = r.split('=');
  await p.goto(base + h, {waitUntil: 'networkidle'}); await p.waitForTimeout(2500);
  await p.screenshot({path: `${out}/${n}.png`});
  await p.screenshot({path: `${out}/${n}_full.png`, fullPage: true});
  fs.writeFileSync(`${out}/${n}.txt`, await p.evaluate(() => document.body.innerText));
}
await b.close();
