// Exploratory full-viewport screenshots of the Stunt Board (1920x1080, no browser chrome).
import {chromium} from 'playwright';
import fs from 'node:fs';
const [base, cid, out] = process.argv.slice(2);
fs.mkdirSync(out, {recursive: true});
const b = await chromium.launch();
const p = await b.newPage({viewport: {width: 1920, height: 1080}, colorScheme: 'dark'});
const shots = [['set', '#/'], ['scenes', '#/scenes'], ['campaign', `#/campaigns/${cid}`], ['report', `#/campaigns/${cid}/report`], ['takes', '#/takes']];
for (const [n, h] of shots) {
  await p.goto(base + h, {waitUntil: 'networkidle'}); await p.waitForTimeout(1500);
  await p.screenshot({path: `${out}/${n}.png`});
  fs.writeFileSync(`${out}/${n}.txt`, await p.evaluate(() => document.body.innerText));
}
await b.close();
