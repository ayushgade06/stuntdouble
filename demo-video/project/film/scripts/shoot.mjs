// Phase 7: full-screen 1920x1080 stills of the real Stunt Board + DOM boxes (viewport px) for highlights.
// usage: node scripts/shoot.mjs <base-url> <shots.json>   -> public/shots/<name>.png, capture/boxes.json (merged)
// Local file paths (C:\Users\...) are blurred in the page before every screenshot (privacy).
import {chromium} from 'playwright';
import fs from 'node:fs';
const [base, spec] = process.argv.slice(2);
const shots = JSON.parse(fs.readFileSync(spec, 'utf8'));
fs.mkdirSync('public/shots', {recursive: true});
const boxesPath = 'capture/boxes.json';
const all = fs.existsSync(boxesPath) ? JSON.parse(fs.readFileSync(boxesPath, 'utf8')) : {};
const b = await chromium.launch();
const p = await b.newPage({viewport: {width: 1920, height: 1080}, colorScheme: 'dark'});
for (const s of shots) {
	await p.goto(base + s.route, {waitUntil: 'networkidle'});
	await p.waitForTimeout(s.wait ?? 2500);
	if (s.click) { await p.getByText(s.click, {exact: false}).first().click(); await p.waitForTimeout(1500); }
	await p.evaluate(() => {
		for (const el of document.querySelectorAll('body *')) {
			if (el.children.length === 0 && /[A-Z]:\\Users\\|AppData/i.test(el.textContent || '')) el.style.filter = 'blur(7px)';
		}
	});
	if (s.scrollTo) {
		await p.evaluate(([sel, off]) => {
			const el = sel.startsWith('text:') ? [...document.querySelectorAll('body *')].filter((e) => (e.textContent || '').includes(sel.slice(5)) && ![...e.children].some((c) => (c.textContent || '').includes(sel.slice(5))))[0] : document.querySelector(sel);
			// the app shell is 100vh; scroll the nearest scrollable ancestor, never the window
			let c = el.parentElement;
			while (c && c !== document.body) { if (c.scrollHeight > c.clientHeight + 4 && getComputedStyle(c).overflowY !== 'visible') { c.scrollTop += el.getBoundingClientRect().top - off; break; } c = c.parentElement; }
		}, [s.scrollTo, s.offset ?? 24]);
		await p.waitForTimeout(600);
	}
	await p.screenshot({path: `public/shots/${s.name}.png`});
	if (s.full) {
		// unroll inner scroll containers so the whole page is one tall image (camera pans over it)
		await p.evaluate(() => { for (const el of document.querySelectorAll('body *')) { const cs = getComputedStyle(el); if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 4 && el.id !== 'coord') { el.style.overflow = 'visible'; el.style.height = 'auto'; el.style.maxHeight = 'none'; } } document.documentElement.style.height = 'auto'; document.body.style.height = 'auto'; });
		await p.waitForTimeout(500);
		await p.screenshot({path: `public/shots/${s.name}_full.png`, fullPage: true});
	}
	fs.writeFileSync(`capture/${s.name}.txt`, await p.evaluate(() => document.body.innerText));
	const boxes = {};
	for (const [k, q] of Object.entries(s.boxes ?? {})) {
		boxes[k] = await p.evaluate((q) => {
			let el;
			if (q.startsWith('css:')) el = document.querySelectorAll(q.slice(4))[0];
			else {
				const [txt, nth = 0] = q.split('#');
				const hits = [...document.querySelectorAll('body *')].filter((e) => (e.textContent || '').includes(txt) && ![...e.children].some((c) => (c.textContent || '').includes(txt)));
				el = hits[+nth];
			}
			if (!el) return null;
			const r = el.getBoundingClientRect();
			return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
		}, q);
		if (!boxes[k]) console.warn(`  ! ${s.name}: no box for ${k} (${q})`);
	}
	all[s.name] = boxes;
	console.log(s.name, JSON.stringify(boxes));
}
fs.writeFileSync(boxesPath, JSON.stringify(all, null, 1));
await b.close();
