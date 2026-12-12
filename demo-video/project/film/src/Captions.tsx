import React from 'react';
import {interpolate, useCurrentFrame} from 'remotion';
import {CAPTIONS, sec} from './cues';
import {BRAND, C, F} from './theme';

// Phrase captions from faster-whisper word times on the user's recording. Short phrases are held >= 0.8 s
// (never past the next phrase).
const phrases = CAPTIONS.map((c, i) => {
	const from = sec(c.start);
	const next = i + 1 < CAPTIONS.length ? sec(CAPTIONS[i + 1].start) : from + 60;
	return {text: c.text, from, to: Math.min(Math.max(sec(c.end) + 4, from + 24), next)};
});
const ACCENT = new RegExp(`(${BRAND.name})`, 'g');

export const Captions: React.FC = () => {
	const f = useCurrentFrame();
	const cur = phrases.find((p) => f >= p.from && f < p.to);
	if (!cur) return null;
	const o = interpolate(f, [cur.from, cur.from + 3, cur.to - 2, cur.to], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
	const parts = cur.text.split(ACCENT);
	return (
		<div style={{position: 'absolute', left: 0, right: 0, top: 952, display: 'flex', justifyContent: 'center', opacity: o}}>
			<div style={{maxWidth: 1500, padding: '10px 26px 12px', borderRadius: 10, background: 'rgba(10,10,11,0.86)', boxShadow: '0 0 0 1px rgba(255,255,255,0.07)',
				fontFamily: F.text, fontWeight: 600, fontSize: 42, lineHeight: 1.2, color: C.text, textAlign: 'center', whiteSpace: 'nowrap'}}>
				{parts.map((p, i) => (i % 2 ? <span key={i} style={{color: C.amber}}>{p}</span> : <React.Fragment key={i}>{p}</React.Fragment>))}
			</div>
		</div>
	);
};
