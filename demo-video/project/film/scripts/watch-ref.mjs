// Research only: look at reference videos at fixed seconds (player element, captions on). Not used in the film.
import {chromium} from 'playwright';
import fs from 'node:fs';
const out = process.argv[2]; const ids = process.argv.slice(3);
fs.mkdirSync(out, {recursive: true});
const T = [1, 3, 6, 10, 15, 22, 30, 45, 60];
const b = await chromium.launch({args: ['--autoplay-policy=no-user-gesture-required']});
for (const id of ids) {
  const p = await b.newPage({viewport: {width: 1600, height: 1000}});
  try {
    await p.goto(`https://www.youtube.com/watch?v=${id}&cc_load_policy=1`, {waitUntil: 'domcontentloaded'});
    await p.waitForSelector('video', {timeout: 20000}); await p.waitForTimeout(3000);
    const info = await p.evaluate(() => document.title);
    for (let i = 0; i < T.length; i++) {
      await p.evaluate((t) => { const v = document.querySelector('video'); v.muted = true; v.currentTime = t; v.play(); }, T[i]);
      await p.waitForTimeout(1800);
      await p.locator('#movie_player').screenshot({path: `${out}/${id}_${i}.jpg`, quality: 55});
    }
    console.log(id, info);
  } catch (e) { console.log(id, 'ERR', e.message.slice(0, 120)); }
  await p.close();
}
await b.close();
