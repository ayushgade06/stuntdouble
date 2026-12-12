import React from 'react';
import {AbsoluteFill, interpolate, OffthreadVideo, staticFile, useCurrentFrame} from 'remotion';
import {Backdrop, Hl, Rise, Shot, useIn} from '../ui';
import {B, sec, w} from '../cues';
import {C, F, ease} from '../theme';

type Rect = [number, number, number, number];
const FULL: Rect = [0, 0, 1920, 1080];
const SCREEN: Rect = [0, 0, 1920, 1080];
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

// Full-screen product footage: the app fills the whole 1920x1080 frame (no window-in-a-window).
const Screen: React.FC<{src?: string; media?: React.ReactNode; keys: [number, Rect][]; srcH?: number; children?: React.ReactNode; style?: React.CSSProperties}> = (p) => (
	<Shot {...p} box={SCREEN} radius={0} border={false} />
);

/** Honest provenance tag, top-right over the footage. */
const Tag: React.FC<{children: React.ReactNode; at?: number; dot?: string; left?: boolean}> = ({children, at = 4, dot = C.amber, left}) => {
	const p = useIn(at, 14);
	return (
		<div style={{position: 'absolute', ...(left ? {left: 36} : {right: 36}), top: 44, opacity: p, translate: `${(1 - p) * 16}px 0`, display: 'flex', alignItems: 'center', gap: 10,
			fontFamily: F.mono, fontSize: 19, letterSpacing: '0.1em', color: C.text, background: 'rgba(12,12,13,0.9)', border: `1px solid ${C.line}`, padding: '8px 14px', borderRadius: 6}}>
			<span style={{width: 9, height: 9, borderRadius: 5, background: dot}} />
			{children}
		</div>
	);
};

const Stripe: React.FC<{top?: number}> = ({top = 0}) => (
	<div style={{position: 'absolute', left: 0, right: 0, top, height: 22, background: `repeating-linear-gradient(-45deg, ${C.text} 0 22px, transparent 22px 44px)`, opacity: 0.9}} />
);

/** A product-style stunt/verdict chip. */
const Chip: React.FC<{at: number; kind: string; text: string; color?: string; big?: boolean}> = ({at, kind, text, color = C.amber, big}) => {
	const p = useIn(at, 12);
	return (
		<div style={{opacity: p, scale: String(0.85 + 0.15 * p), display: 'inline-flex', alignItems: 'center', gap: 14, border: `2px solid ${color}`, background: 'rgba(12,12,13,0.92)',
			padding: big ? '16px 26px' : '10px 18px', borderRadius: 6, fontFamily: F.mono, fontSize: big ? 34 : 26, color: C.text}}>
			<span style={{color, fontWeight: 600, letterSpacing: '0.08em'}}>{kind}</span>
			<span>{text}</span>
		</div>
	);
};

const Flash: React.FC<{at: number; color?: string}> = ({at, color = C.coral}) => {
	const f = useCurrentFrame();
	const o = interpolate(f, [at, at + 1, at + 5], [0, 0.22, 0], clamp);
	return o > 0 ? <AbsoluteFill style={{background: color, opacity: o}} /> : null;
};

// ─── 01 HOOK ──────────────────────────────────────────────────────────────────
export const Hook: React.FC = () => {
	const o = sec(B.hook);
	const froze = w('froze') - o, braked = w('braked') - o, late = w('too', 5) - o;
	return (
		<AbsoluteFill>
			<Screen src="shots/n_hook.png" keys={[[0, FULL], [froze - 2, FULL], [froze + 26, [860, 560, 900, 506]], [braked - 6, [860, 560, 900, 506]], [braked + 14, [380, 230, 1400, 788]], [late + 6, [380, 230, 1400, 788]], [late + 18, FULL]]}>
				<Hl at={froze} until={braked - 4} rect={[1160, 598, 272, 24]} label="RADAR FROZEN · 120 ms" labelSide="bottom" />
				<Hl at={braked} until={late - 2} rect={[396, 328, 1360, 32]} label="BRAKE: 160 ms · LIMIT 150 ms" labelSide="bottom" color={C.coral} />
				<Hl at={late + 2} rect={[540, 100, 78, 34]} color={C.coral} label="R1 VIOLATED · −10 ms" labelSide="bottom" dim={0.35} />
			</Screen>
			<Flash at={late + 2} />
			<Tag at={6}>RECORDED TAKE · SIMULATED TARGET</Tag>
		</AbsoluteFill>
	);
};

// ─── 01b NOBODY WROTE THAT TEST ───────────────────────────────────────────────
const Stamp: React.FC<{at: number; children: string; rot: number}> = ({at, children, rot}) => {
	const f = useCurrentFrame();
	const p = interpolate(f, [at, at + 7], [0, 1], {...clamp, easing: ease});
	return (
		<div style={{opacity: p, scale: String(1.6 - 0.6 * p), rotate: `${rot}deg`, fontFamily: F.display, fontSize: 92, letterSpacing: '0.04em', color: C.amber,
			border: `6px solid ${C.amber}`, padding: '4px 26px 0', borderRadius: 8, background: 'rgba(12,12,13,0.88)'}}>{children}</div>
	);
};
export const Nobody: React.FC = () => {
	const o = sec(B.nobody);
	const found = w('found', 7) - o, shrank = w('shrank') - o, proved = w('proved') - o;
	return (
		<AbsoluteFill>
			<Screen src="shots/n_cut.png" keys={[[0, FULL], [found - 4, FULL], [found + 16, [280, 140, 1600, 900]]]}>
				<Hl at={found} until={shrank - 4} rect={[318, 764, 1514, 30]} label="FOUND BY THE AI · 1.0 s" labelSide="top" />
				<Hl at={shrank} until={proved - 4} rect={[318, 936, 1514, 30]} label="SHRUNK TO 120 ms" labelSide="top" />
				<Hl at={proved} rect={[1528, 162, 292, 130]} label="PROVED · 10 OUT OF 10" labelSide="bottom" dim={0.45} />
			</Screen>
			<div style={{position: 'absolute', left: 0, right: 0, top: 410, display: 'flex', justifyContent: 'center', gap: 56}}>
				<Stamp at={found} rot={-4}>FOUND</Stamp>
				<Stamp at={shrank} rot={2}>SHRUNK</Stamp>
				<Stamp at={proved} rot={-2}>PROVED</Stamp>
			</div>
			<Tag at={4}>THE CUT · RECORDED CAMPAIGN</Tag>
		</AbsoluteFill>
	);
};

// ─── 02 PROBLEM ───────────────────────────────────────────────────────────────
const Card: React.FC<{at: number; k: string; v: string; color?: string}> = ({at, k, v, color = C.text}) => {
	const p = useIn(at, 14);
	return (
		<div style={{opacity: p, translate: `0 ${(1 - p) * 40}px`, width: 500, height: 300, border: `1px solid ${C.line}`, background: C.panel, borderRadius: 10, padding: 36,
			display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderTop: `4px solid ${color}`}}>
			<div style={{fontFamily: F.mono, fontSize: 24, letterSpacing: '0.14em', color: C.muted}}>{k}</div>
			<div style={{fontFamily: F.display, fontSize: 84, lineHeight: 0.95, color}}>{v}</div>
		</div>
	);
};
export const Problem: React.FC = () => {
	const f = useCurrentFrame();
	const o = sec(B.problem);
	const one = w('number', 15) - o, benches = w('test', 20) - o;
	const a = interpolate(f, [benches - 10, benches], [1, 0], clamp);
	return (
		<AbsoluteFill>
			<Backdrop />
			<AbsoluteFill style={{opacity: a, alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 18}}>
				<Rise at={4}><div style={{fontFamily: F.mono, fontSize: 26, letterSpacing: '0.2em', color: C.muted}}>SOFTWARE-DEFINED VEHICLE DEVELOPERS</div></Rise>
				<Rise at={one - 8}><div style={{fontFamily: F.display, fontSize: 300, lineHeight: 0.9, color: C.amber}}>44%</div></Rise>
				<Rise at={one}><div style={{fontFamily: F.text, fontWeight: 600, fontSize: 52, color: C.text}}>name debugging &amp; testing their #1 challenge</div></Rise>
				<Rise at={one + 10}><div style={{fontFamily: F.mono, fontSize: 20, letterSpacing: '0.1em', color: C.dim, marginTop: 26}}>SOURCE · QNX 2026 SDV DEVELOPER REPORT (1,100 DEVELOPERS) · QNX PRESS RELEASE</div></Rise>
			</AbsoluteFill>
			<AbsoluteFill style={{opacity: 1 - a, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 44, paddingBottom: 60}}>
				<Card at={w('scarce') - o - 4} k="TEST BENCHES" v="SCARCE" />
				<Card at={w('once', 23) - o - 4} k="THE FAULTS THAT MATTER" v="ONCE, IN THE FIELD" color={C.amber} />
				<Card at={w('never', 25) - o - 4} k="ON THE BENCH" v="NEVER" color={C.coral} />
			</AbsoluteFill>
		</AbsoluteFill>
	);
};

// ─── 03 REVEAL ────────────────────────────────────────────────────────────────
export const Reveal: React.FC = () => {
	const o = sec(B.reveal);
	const name = w('stuntdouble', 28) - o, hw = w('hardware', 29) - o, without = w('without', 32) - o;
	return (
		<AbsoluteFill>
			<Backdrop glow={`radial-gradient(ellipse at 50% 45%, ${C.amberSoft} 0%, rgba(0,0,0,0) 60%)`} />
			<Stripe top={0} />
			<AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 26, paddingBottom: 80}}>
				<Rise at={name - 6} y={40}>
					<div style={{fontFamily: F.display, fontSize: 230, lineHeight: 0.9, letterSpacing: '0.01em', color: C.text}}>
						STUNT<span style={{color: C.amber}}>DOUBLE</span>
					</div>
				</Rise>
				<Rise at={hw}><div style={{fontFamily: F.mono, fontSize: 34, letterSpacing: '0.16em', color: C.text}}>HARDWARE-IN-THE-LOOP TESTING FOR QNX 8.0</div></Rise>
				<Rise at={without}><div style={{fontFamily: F.display, fontSize: 76, color: C.amber}}>WITHOUT THE HARDWARE</div></Rise>
			</AbsoluteFill>
		</AbsoluteFill>
	);
};

// ─── 03b HOW ──────────────────────────────────────────────────────────────────
export const How: React.FC = () => {
	const f = useCurrentFrame();
	const o = sec(B.how);
	const app = w('unmodified', 35) - o, dev = w('device', 36) - o, world = w('replayed', 40) - o, stunts = w('stunts', 42) - o, frozen = w('frozen', 44) - o;
	const dim = interpolate(f, [frozen - 6, frozen + 6], [0, 0.6], clamp);
	const R: Rect = [900, 240, 1020, 574], L: Rect = [300, 200, 1020, 574];
	return (
		<AbsoluteFill>
			<Screen src="shots/n_arch.png" keys={[[0, FULL], [app - 10, FULL], [app + 16, R], [world - 10, R], [world + 16, L], [stunts - 10, L], [stunts + 16, R]]}>
				<Hl at={app} until={dev - 4} rect={[1224, 454, 172, 70]} label="YOUR APP · UNMODIFIED" labelSide="bottom" />
				<Hl at={dev} until={world - 4} rect={[977, 454, 172, 70]} label="SAME DEVICE PATHS AS IN THE CAR" labelSide="bottom" />
				<Hl at={world} until={stunts - 4} rect={[348, 298, 564, 72]} label="A REPLAYED WORLD" labelSide="bottom" />
				<Hl at={stunts} until={frozen - 8} rect={[977, 298, 172, 72]} label="STUNTS · INJECTED BELOW THE APP" labelSide="bottom" />
			</Screen>
			<AbsoluteFill style={{background: `rgba(8,8,9,${dim})`}} />
			<div style={{position: 'absolute', left: 0, right: 0, top: 420, display: 'flex', justifyContent: 'center', gap: 26}}>
				<Chip at={frozen} kind="STUCK" text="frozen sensor" big />
				<Chip at={w('dropped', 44) - o} kind="DROP" text="dropped frames" big />
				<Chip at={w('delays', 45) - o} kind="DELAY" text="late frames" big />
				<Chip at={w('bit', 46) - o} kind="BITFLIP" text="corrupt bits" big />
			</div>
			<Tag at={6}>STUNT BOARD · ARCHITECTURE</Tag>
		</AbsoluteFill>
	);
};

// ─── 04 SCENE + REQUIREMENT ───────────────────────────────────────────────────
export const Scene: React.FC = () => {
	const o = sec(B.scene);
	const req = w('requirement', 52) - o, brake = w('brake', 57) - o;
	return (
		<AbsoluteFill>
			<Screen src="shots/n_scene.png" keys={[[0, FULL], [req - 10, FULL], [req + 14, [300, 420, 1240, 698]], [brake - 8, [300, 420, 1240, 698]], [brake + 16, [1000, 300, 920, 518]]]}>
				<Hl at={14} until={req - 4} rect={[300, 98, 500, 64]} label="THE SCENE · A HIGHWAY BRAKING TEST" labelSide="bottom" />
				<Hl at={req} until={brake - 4} rect={[555, 702, 870, 24]} label="R1 · THE REQUIREMENT" labelSide="top" />
				<Hl at={brake} rect={[1494, 532, 338, 56]} label="TTC < 2.0 s → BRAKE ≥ 0.4 WITHIN 150 ms" labelSide="bottom" />
			</Screen>
			<Tag at={8}>DEMO APP · aebd-bug (BUG PLANTED ON PURPOSE)</Tag>
		</AbsoluteFill>
	);
};

// ─── 04b THE STUNT COORDINATOR (recorded campaign) ───────────────────────────
export const Coordinator: React.FC = () => {
	const o = sec(B.ai);
	const coord = w('coordinator', 61) - o, spec = w('spec') - o, hyp = w('hypothesis') - o;
	return (
		<AbsoluteFill>
			<Screen src="shots/n_camp.png" keys={[[0, FULL], [coord - 6, FULL], [coord + 18, [240, 100, 1000, 563]], [hyp - 12, [240, 100, 1000, 563]], [hyp + 16, [1000, 520, 920, 518]]]}>
				<Hl at={coord} until={hyp - 6} rect={[319, 181, 288, 30]} label="STUNT COORDINATOR · CLAUDE" labelSide="bottom" />
				<Hl at={hyp} rect={[1452, 884, 382, 64]} label="A HYPOTHESIS BEFORE EVERY TAKE" labelSide="top" />
			</Screen>
			<Rise at={spec} style={{position: 'absolute', left: 60, top: 640}}>
				<div style={{fontFamily: F.mono, fontSize: 30, color: C.text, background: 'rgba(12,12,13,0.92)', border: `1px solid ${C.line}`, borderLeft: `4px solid ${C.amber}`, padding: '16px 22px', borderRadius: 6}}>
					reads <span style={{color: C.amber}}>specs/aebd.md</span> · never the source code
				</div>
			</Rise>
			<Tag at={4}>RECORDED CAMPAIGN · c_ad7371cd5c46</Tag>
		</AbsoluteFill>
	);
};

// ─── 04c TAKE 07 + ORACLE ─────────────────────────────────────────────────────
export const Take7: React.FC = () => {
	const f = useCurrentFrame();
	const o = sec(B.take7);
	const seven = w('7:', 72) - o, stale = w('stale', 74) - o, cut = w('cut', 77) - o, prop = w('proposes') - o, oracle = w('oracle', 80) - o, decides = w('decides') - o;
	const x = interpolate(f, [oracle - 12, oracle], [0, 1], clamp);
	const Z: Rect = [960, 500, 960, 540];
	return (
		<AbsoluteFill>
			<Screen src="shots/n_t07.png" style={{opacity: 1 - x}} keys={[[0, FULL], [seven - 4, FULL], [seven + 16, Z], [prop - 10, Z], [prop + 14, [960, 380, 960, 540]]]}>
				<Hl at={seven} until={stale - 6} rect={[1450, 734, 392, 96]} label="TAKE 07 · HYPOTHESIS" labelSide="bottom" />
				<Hl at={stale} until={cut - 3} rect={[1557, 828, 242, 28]} label="STUCK · RADAR HOLDS A STALE DISTANCE" labelSide="bottom" />
				<Hl at={cut} until={prop - 4} rect={[1763, 735, 68, 28]} color={C.coral} label="CUT!" labelSide="bottom" dim={0.4} />
				<Hl at={prop} rect={[1455, 661, 192, 26]} label="THE AI ONLY PROPOSES" labelSide="bottom" />
			</Screen>
			<Screen src="shots/n_take07.png" style={{opacity: x}} keys={[[0, [300, 240, 1500, 844]]]}>
				<Hl at={oracle} until={decides - 4} rect={[400, 621, 168, 26]} label="TRUTH · HIDDEN FROM THE APP" labelSide="bottom" />
				<Hl at={decides} rect={[386, 376, 1380, 112]} color={C.coral} label="THE ORACLE DECIDES: R1 VIOLATED" labelSide="bottom" />
			</Screen>
			<Flash at={cut} />
			<Rise at={prop} style={{position: 'absolute', left: 40, top: 150}}>
				<div style={{fontFamily: F.display, fontSize: 46, letterSpacing: '0.03em', background: 'rgba(12,12,13,0.94)', border: `1px solid ${C.line}`, padding: '8px 28px 2px', borderRadius: 8, color: C.text}}>
					AI PROPOSES <Rise at={decides} style={{display: 'inline-block'}}><span style={{color: C.amber}}>→ ORACLE DECIDES</span></Rise>
				</div>
			</Rise>
			<Tag at={4}>RECORDED CAMPAIGN · TAKE 07</Tag>
		</AbsoluteFill>
	);
};

// ─── 05 SHRINK: the stored ddmin ladder of the STUCK Cut ─────────────────────
const ROW_Y = [764, 807, 850, 893, 936];
const ROW_L = ['1.0 s · CUT!', '500 ms · CUT!', '260 ms · CUT!', '140 ms · CUT!', '120 ms · STILL CUT!'];
export const Shrink: React.FC = () => {
	const o = sec(B.shrink);
	const t1000 = w('thousand') - o, t500 = w('500…') - o, t120 = w('120', 94) - o, one = w('one', 96) - o;
	const at = [t1000, t500, t500 + (t120 - t500) / 3, t500 + (2 * (t120 - t500)) / 3, t120].map(Math.round);
	const LAD: Rect = [280, 200, 1560, 878];
	return (
		<AbsoluteFill>
			<Screen src="shots/n_cut.png" keys={[[0, FULL], [t1000 - 12, FULL], [t1000 + 10, LAD], [one - 8, LAD], [one + 16, [900, 120, 1000, 563]]]}>
				{ROW_Y.map((y, i) => (
					<Hl key={i} at={at[i]} until={i < 4 ? at[i + 1] - 2 : one - 4} rect={[318, y, 1514, 30]} label={ROW_L[i]} labelSide="top" color={i === 4 ? C.coral : C.amber} />
				))}
				<Hl at={one} rect={[1528, 310, 292, 112]} label="ONE STUNT · 120 ms" labelSide="bottom" />
			</Screen>
			<Tag at={4}>DELTA DEBUGGING · STORED STEPS · RECORDED CAMPAIGN</Tag>
		</AbsoluteFill>
	);
};

// ─── 05b THE CUT ──────────────────────────────────────────────────────────────
export const TheCut: React.FC = () => {
	const o = sec(B.cut);
	const replays = w('replays') - o, ten = w('10', 100) - o, cut = w('cut', 101) - o, file = w('scene', 103) - o, command = w('command', 104) - o;
	return (
		<AbsoluteFill>
			<Screen src="shots/n_cut.png" keys={[[0, [280, 200, 1560, 878]], [replays - 6, [280, 200, 1560, 878]], [replays + 14, FULL], [cut - 8, FULL], [cut + 14, [240, 100, 1400, 788]]]}>
				<Hl at={replays} until={ten - 4} rect={[1528, 162, 292, 130]} label="REPLAYED 10 TIMES" labelSide="bottom" />
				<Hl at={ten} until={cut - 4} rect={[1528, 162, 292, 130]} label="10 OUT OF 10" labelSide="bottom" />
				<Hl at={cut} until={file - 4} rect={[334, 150, 1160, 102]} label="THE CUT" labelSide="bottom" color={C.coral} />
				<Hl at={file} until={command - 4} rect={[337, 410, 219, 40]} label="A SCENE FILE" labelSide="bottom" />
				<Hl at={command} rect={[339, 352, 904, 50]} label="ONE COMMAND · COMMIT IT AS A REGRESSION TEST" labelSide="bottom" />
			</Screen>
			<Tag at={4}>THE CUT · STUCK · RECORDED CAMPAIGN</Tag>
		</AbsoluteFill>
	);
};

// ─── 06 PROOF: four Cuts ──────────────────────────────────────────────────────
export const Proof: React.FC = () => {
	const o = sec(B.proof);
	const camp = w('campaign', 108) - o, found = w('found', 111) - o;
	return (
		<AbsoluteFill>
			<Screen src="shots/n_camp.png" keys={[[0, FULL], [found - 6, FULL], [found + 14, [280, 150, 1400, 788]]]}>
				<Hl at={camp} until={found - 4} rect={[318, 245, 94, 60]} label="BUDGET · 12 SEARCH TAKES" labelSide="bottom" />
				<Hl at={found} rect={[304, 467, 1234, 127]} label="FOUR DIFFERENT WAYS TO BREAK R1" labelSide="bottom" />
			</Screen>
			<Tag at={4}>RECORDED CAMPAIGN · c_ad7371cd5c46</Tag>
		</AbsoluteFill>
	);
};

// ─── 06b ONE FIX (docs/demo/fix-check.md) ─────────────────────────────────────
const ROWS = [
	{k: 'DROP', d: 'p 0.822 · 120 ms'},
	{k: 'STUCK', d: 'frozen · 120 ms'},
	{k: 'DELAY', d: '+125 ms · 120 ms'},
	{k: 'BIAS', d: '+15 m on distance · 120 ms'},
];
const Verdict: React.FC<{pass: boolean; m: string; at: number}> = ({pass, m, at}) => {
	const p = useIn(at, 10);
	return (
		<span style={{opacity: p, display: 'inline-flex', gap: 12, alignItems: 'center', fontFamily: F.mono, fontSize: 26}}>
			<span style={{background: pass ? C.green : C.coral, color: C.ink, fontWeight: 600, padding: '4px 12px', borderRadius: 4}}>{pass ? '✓ PASS' : '✗ CUT!'}</span>
			<span style={{color: C.inkMuted}}>{m}</span>
		</span>
	);
};
export const Fix: React.FC = () => {
	const f = useCurrentFrame();
	const o = sec(B.fix);
	const fix = w('fix', 115) - o, treat = w('treat') - o, three = w('three', 119) - o, fourth = w('fourth') - o, lies = w('lies') - o, exactly = w('exactly') - o;
	const focus = interpolate(f, [fourth - 4, fourth + 8], [0, 1], clamp);
	return (
		<AbsoluteFill>
			<Backdrop paper />
			<div style={{position: 'absolute', left: 120, top: 70, fontFamily: F.mono, fontSize: 24, letterSpacing: '0.18em', color: C.inkMuted}}>EACH CUT REPLAYED AGAINST BOTH BUILDS</div>
			<Rise at={fix - 6} style={{position: 'absolute', left: 120, top: 104}}><div style={{fontFamily: F.display, fontSize: 104, color: C.ink}}>ONE FIX</div></Rise>
			<div style={{position: 'absolute', left: 120, top: 260, width: 1020}}>
				<div style={{display: 'grid', gridTemplateColumns: '360px 300px 360px', fontFamily: F.mono, fontSize: 22, letterSpacing: '0.12em', color: C.inkMuted, paddingBottom: 14, borderBottom: `2px solid ${C.paperLine}`}}>
					<span>CUT (MINIMAL STUNT)</span><span>aebd-bug</span><span>aebd (FIXED)</span>
				</div>
				{ROWS.map((r, i) => {
					const bias = i === 3;
					const op = bias ? 1 : 1 - 0.6 * focus;
					return (
						<div key={r.k} style={{display: 'grid', gridTemplateColumns: '360px 300px 360px', alignItems: 'center', height: 96, borderBottom: `1px solid ${C.paperLine}`, opacity: op,
							background: bias && focus > 0 ? `rgba(255,59,48,${0.1 * focus})` : undefined}}>
							<span style={{fontFamily: F.mono, fontSize: 28, color: C.ink}}><b>{r.k}</b> <span style={{color: C.inkMuted, fontSize: 21}}>{r.d}</span></span>
							<Verdict pass={false} m="−10 ms" at={fix + i * 4} />
							<Verdict pass={!bias} m={bias ? '−10 ms' : '+70 ms'} at={bias ? fourth : three + i * 6} />
						</div>
					);
				})}
				<Rise at={lies} style={{marginTop: 26}}>
					<div style={{fontFamily: F.text, fontWeight: 600, fontSize: 34, color: C.ink}}>BIAS: the radar stays alive but lies by 15 m. <span style={{color: '#c4271e'}}>Still CUT!</span></div>
				</Rise>
				<Rise at={exactly}>
					<div style={{fontFamily: F.text, fontSize: 28, color: C.inkMuted, marginTop: 8}}>A staleness check can't see it. It needs a plausibility check.</div>
				</Rise>
			</div>
			<Rise at={treat - 4} style={{position: 'absolute', left: 1200, top: 260, width: 620}}>
				<div style={{fontFamily: F.mono, fontSize: 19, letterSpacing: '0.08em', color: C.inkMuted, marginBottom: 10}}>target/examples/aebd/aebd_logic.c:44–49</div>
				<pre style={{margin: 0, fontFamily: F.mono, fontSize: 19, lineHeight: 1.55, color: C.text, background: C.bg, borderRadius: 8, padding: '20px 22px', whiteSpace: 'pre-wrap'}}>
					{'if (!s->bug && now - s->fresh_ns > AEBD_STALE_NS) {\n  '}
					<span style={{color: C.dim}}>{'/* FIX: radar data is stale (alive counter\n     frozen or frames missing): pre-brake */'}</span>
					{'\n  ttc = s->fresh_ttc - (now - s->fresh_ns) / 1e9;\n  '}
					<span style={{color: C.amber}}>stale = 1;</span>
					{'\n}'}
				</pre>
			</Rise>
			<div style={{position: 'absolute', left: 120, top: 900, fontFamily: F.mono, fontSize: 18, letterSpacing: '0.06em', color: C.inkMuted}}>
				SOURCE · docs/demo/fix-check.md · sd take run &lt;cut&gt; --sut &lt;build&gt; --seed &lt;recorded seed&gt; · SIMULATED TARGET
			</div>
		</AbsoluteFill>
	);
};

// ─── 07 REAL QNX CODE ─────────────────────────────────────────────────────────
type Code = {file: string; lines: [number, string, boolean?][]; note: string};
const CODE: Code[] = [
	{file: 'target/sdd/dev_ring.c', note: 'RESOURCE MANAGER · /dev/stuntdouble/can0', lines: [
		[158, 'int sd_dev_attach(dispatch_t *dpp, sd_dev *d, const char *path) {'],
		[159, '    resmgr_attr_t ra;'],
		[163, '    return resmgr_attach(dpp, &ra, path, _FTYPE_ANY, 0, &connect_funcs, &io_funcs, d);', true],
	]},
	{file: 'target/sdd/dev_ring.c', note: 'DEFERRED REPLY · THE APP WAITS, REPLY-BLOCKED', lines: [
		[65, '    else { ocb->waiting = 1; ocb->wait_rcvid = ctp->rcvid; ... st = _RESMGR_NOREPLY; }', true],
		[67, '    return st;   /* NOREPLY: the client stays REPLY-blocked until sd_dev_wake() */'],
		[70, '    MsgReply(ctp->rcvid, (long)n, buf, n);   /* reply outside the lock */', true],
	]},
	{file: 'target/sdd/player.c', note: 'TIMER PULSES · ABSOLUTE DEADLINES', lines: [
		[53, '    SIGEV_PULSE_INIT(&ev, coid, g_cfg.player_prio, SD_PC_TIMER, 0);', true],
		[54, '    if (timer_create(CLOCK_MONOTONIC, &ev, &timer_id) == -1) return -1;', true],
		[65, '    timer_settime(timer_id, TIMER_ABSTIME, &it, NULL);', true],
	]},
	{file: 'target/sdd/sut.c', note: "THE APP RUNS SCHED_FIFO · RESMGR THREADS SERVE IT AT ITS PRIORITY", lines: [
		[49, '    posix_spawnattr_setschedpolicy(&a, SCHED_FIFO);', true],
		[50, '    posix_spawnattr_setschedparam(&a, &sp);'],
	]},
];
export const Qnx: React.FC = () => {
	const f = useCurrentFrame();
	const o = sec(B.qnx);
	const starts = [w('resource') - o - 6, w('deferred') - o - 4, w('timer', 140) - o - 6, w('rig') - o - 6];
	const idx = Math.max(0, starts.filter((s) => f >= s).length - 1);
	const disturb = w('disturb') - o;
	return (
		<AbsoluteFill>
			<Backdrop />
			<div style={{position: 'absolute', left: 120, top: 70, fontFamily: F.mono, fontSize: 24, letterSpacing: '0.18em', color: C.muted}}>
				<span style={{color: C.amber}}>UNDERNEATH</span> · THE QNX 8.0 DAEMON (C)
			</div>
			<Rise at={4} style={{position: 'absolute', left: 120, top: 104}}><div style={{fontFamily: F.display, fontSize: 96, color: C.text}}>REAL QNX CODE</div></Rise>
			{CODE.map((c, i) => {
				const p = interpolate(f, [starts[i], starts[i] + 10], [0, 1], {...clamp, easing: ease});
				const out = i < CODE.length - 1 ? interpolate(f, [starts[i + 1], starts[i + 1] + 8], [1, 0], clamp) : 1;
				if (p <= 0 || out <= 0) return null;
				return (
					<div key={i} style={{position: 'absolute', left: 120, right: 120, top: 300, opacity: p * out, translate: `0 ${(1 - p) * 30}px`}}>
						<div style={{display: 'flex', justifyContent: 'space-between', fontFamily: F.mono, fontSize: 22, letterSpacing: '0.08em', color: C.muted, marginBottom: 14}}>
							<span>{c.file}</span><span style={{color: C.amber}}>{c.note}</span>
						</div>
						<div style={{background: C.panel, border: `1px solid ${C.line}`, borderRadius: 10, padding: '26px 0'}}>
							{c.lines.map(([n, t, hl]) => (
								<div key={n} style={{display: 'flex', fontFamily: F.mono, fontSize: 27, lineHeight: 1.9, background: hl ? C.amberSoft : undefined, borderLeft: `4px solid ${hl ? C.amber : 'transparent'}`}}>
									<span style={{width: 90, textAlign: 'right', paddingRight: 24, color: C.dim}}>{n}</span>
									<span style={{color: hl ? C.text : C.muted, whiteSpace: 'pre'}}>{t}</span>
								</div>
							))}
						</div>
					</div>
				);
			})}
			<Rise at={disturb} style={{position: 'absolute', left: 120, top: 720}}>
				<div style={{fontFamily: F.text, fontWeight: 600, fontSize: 40, color: C.text}}>The test rig doesn't disturb the app it's testing.</div>
			</Rise>
			<div style={{position: 'absolute', left: 120, top: 860, fontFamily: F.mono, fontSize: 18, letterSpacing: '0.06em', color: C.dim}}>
				{idx >= 0 ? 'REAL FILES AND LINE NUMBERS FROM THE REPO · COMPILES WITH QNX 8.0 qcc · NOT YET RUN ON QNX' : ''}
			</div>
		</AbsoluteFill>
	);
};

// ─── 07b HONESTY: simulated target ────────────────────────────────────────────
export const Sim: React.FC = () => {
	const f = useCurrentFrame();
	const o = sec(B.sim);
	const simulated = w('simulated', 150) - o, daemon = w('daemon', 150) - o, compiles = w('compiles') - o;
	const x86 = w('x86') - o, pi = w('raspberry') - o, next = w('next', 163) - o;
	const t = interpolate(f, [compiles - 10, compiles + 2], [0, 1], clamp); // arch -> real qcc terminal
	return (
		<AbsoluteFill>
			<Screen src="shots/n_arch.png" style={{opacity: 1 - t}} keys={[[0, FULL], [simulated - 8, FULL], [simulated + 16, [700, 400, 1100, 619]], [daemon - 10, [700, 400, 1100, 619]], [daemon + 14, [600, 200, 1100, 619]]]}>
				<Hl at={simulated} until={daemon - 4} rect={[975, 720, 422, 74]} label="THIS DEMO · SIMULATED TARGET · SAME C CORE" labelSide="top" />
				<Hl at={daemon} rect={[955, 262, 512, 432]} label="THE QNX 8.0 DAEMON (sdd)" labelSide="bottom" dim={0.65} />
			</Screen>
			<Screen src="shots/n_qcc.png" style={{opacity: t}} keys={[[0, [60, 90, 1800, 1013]], [compiles + 2, [60, 90, 1800, 1013]], [x86 - 6, [100, 120, 1720, 968]], [next - 10, [100, 120, 1720, 968]], [next + 10, [60, 90, 1800, 1013]]]}>
				<Hl at={compiles + 4} until={x86 - 4} rect={[140, 612, 460, 32]} color={C.green} label="REAL BUILD · QNX SDP 8.0 qcc 12.2.0" labelSide="bottom" dim={0.4} />
				<Hl at={x86} until={pi - 4} rect={[140, 836, 1130, 104]} label="x86-64 · QNX BINARY" labelSide="top" dim={0.4} />
				<Hl at={pi} until={next - 8} rect={[140, 686, 1240, 104]} label="ARM aarch64 · RASPBERRY PI 5" labelSide="top" dim={0.4} />
			</Screen>
			{t > 0 ? <Tag at={compiles + 2} dot={C.green} left>REAL OUTPUT · qcc BUILD ON THIS MACHINE</Tag> : null}
			<Rise at={next - 6} style={{position: 'absolute', left: 0, right: 0, bottom: 165, textAlign: 'center'}}>
				<span style={{fontFamily: F.display, fontSize: 80, color: C.amber, background: 'rgba(12,12,13,0.92)', padding: '6px 30px 0', borderRadius: 8}}>RUNNING IT ON THE TARGET: NEXT</span>
			</Rise>
			{t < 0.5 ? <Tag at={4}>STUNT BOARD · ARCHITECTURE</Tag> : null}
		</AbsoluteFill>
	);
};

// ─── 08 CALLBACK: the same Cut, fixed build ───────────────────────────────────
export const Callback: React.FC = () => {
	const f = useCurrentFrame();
	const o = sec(B.callback);
	const frozen = w('frozen', 165) - o, reg = w('regression', 167) - o;
	const x = interpolate(f, [reg - 8, reg + 4], [0, 1], clamp);
	return (
		<AbsoluteFill>
			<Screen src="shots/n_hook.png" keys={[[0, [860, 560, 900, 506]]]} style={{opacity: 1 - x}}>
				<Hl at={frozen} rect={[1160, 598, 272, 24]} label="THAT FROZEN RADAR" labelSide="bottom" />
			</Screen>
			<Screen src="shots/n_fixpass.png" keys={[[0, [380, 60, 1400, 788]], [reg + 60, [300, 40, 1500, 844]]]} style={{opacity: x}}>
				<Hl at={reg + 4} until={reg + 40} rect={[540, 101, 78, 34]} color={C.green} label="FIXED BUILD (aebd) · PASS" labelSide="bottom" dim={0.35} />
				<Hl at={reg + 42} rect={[386, 290, 1380, 82]} color={C.green} label="ALL 4 REQUIREMENTS HELD · SAME STUNT, SAME SEED" labelSide="bottom" dim={0.35} />
			</Screen>
			<Tag at={reg} dot={C.green} left>REGRESSION TEST · REPLAY OF THE CUT</Tag>
		</AbsoluteFill>
	);
};

// ─── 08b END CARD ─────────────────────────────────────────────────────────────
export const End: React.FC = () => {
	const f = useCurrentFrame();
	const o = sec(B.end);
	const lets = w('let', 170) - o;
	const fade = interpolate(f, [sec(B.total - B.end) - 24, sec(B.total - B.end)], [1, 0], clamp);
	return (
		<AbsoluteFill style={{opacity: fade}}>
			<Screen src="shots/n_overview.png" keys={[[0, [240, 60, 1500, 844]], [200, FULL]]} />
			<AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 45%, rgba(10,10,11,0.82) 0%, rgba(10,10,11,0.93) 70%)'}} />
			<Stripe top={0} />
			<AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 30, paddingBottom: 90}}>
				<Rise at={0} y={30}>
					<div style={{fontFamily: F.display, fontSize: 210, lineHeight: 0.9, color: C.text}}>STUNT<span style={{color: C.amber}}>DOUBLE</span></div>
				</Rise>
				<Rise at={lets}><div style={{fontFamily: F.text, fontWeight: 500, fontStyle: 'italic', fontSize: 56, color: C.text}}>Let the AI do the dangerous stunts.</div></Rise>
				<Rise at={lets + 20}><div style={{fontFamily: F.mono, fontSize: 24, letterSpacing: '0.16em', color: C.muted}}>HIL TESTING FOR QNX 8.0 · APACHE-2.0 · DEVELOPER TOOLING</div></Rise>
			</AbsoluteFill>
		</AbsoluteFill>
	);
};
