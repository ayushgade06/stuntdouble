import React from 'react';
import {AbsoluteFill, interpolate, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {Audio} from '@remotion/media';
import {B, sec, TOTAL, w} from './cues';
import {Captions} from './Captions';
import * as S from './scenes/Scenes';

// Scenes on the voice clock (no transition overlap shifts timing). Each scene fades in over the previous one.
const ORDER: [keyof typeof B, React.FC][] = [
	['hook', S.Hook], ['nobody', S.Nobody], ['problem', S.Problem], ['reveal', S.Reveal], ['how', S.How], ['scene', S.Scene],
	['ai', S.Coordinator], ['take7', S.Take7], ['shrink', S.Shrink], ['cut', S.TheCut], ['proof', S.Proof], ['fix', S.Fix],
	['qnx', S.Qnx], ['sim', S.Sim], ['callback', S.Callback], ['end', S.End],
];
const XF = 8;

const FadeIn: React.FC<{children: React.ReactNode; first: boolean}> = ({children, first}) => {
	const f = useCurrentFrame();
	return <AbsoluteFill style={{opacity: first ? 1 : interpolate(f, [0, XF], [0, 1], {extrapolateRight: 'clamp'})}}>{children}</AbsoluteFill>;
};

// Sound design: effects only (no music), on the moments a box/stamp/verdict lands. [frame, file, volume]
const fx = (): [number, string, number][] => {
	const out: [number, string, number][] = [];
	const add = (f: number, s: string, v = 0.5) => out.push([f, s, v]);
	add(w('froze'), 'box'); add(w('braked'), 'box'); add(w('too', 5) + 2, 'clack', 0.75);
	add(w('found', 7), 'pop'); add(w('shrank'), 'pop'); add(w('proved'), 'pop');
	for (let i = 0; i < 10; i++) add(w('10', 11) + i * 3, 'tick', 0.32);
	add(w('number', 15) - 8, 'whoosh', 0.4);
	add(w('scarce') - 4, 'whoosh', 0.4); add(w('once', 23) - 4, 'whoosh', 0.4); add(w('never', 25) - 4, 'whoosh', 0.4);
	add(w('stuntdouble', 28) - 6, 'whoosh', 0.45);
	add(w('device', 36), 'box'); add(w('replayed', 40), 'box');
	add(w('frozen', 44), 'pop'); add(w('dropped', 44), 'pop'); add(w('delays', 45), 'pop'); add(w('bit', 46), 'pop');
	add(w('requirement', 52), 'box'); add(w('brake', 57), 'box');
	add(w('claude'), 'box'); add(w('hypothesis'), 'box');
	add(w('7:', 72), 'box'); add(w('stale', 74), 'box'); add(w('cut', 77), 'clack', 0.75);
	add(w('oracle', 80), 'box'); add(w('decides'), 'box');
	const t5 = w('500…'), t120 = w('120', 94);
	[w('thousand'), t5, Math.round(t5 + (t120 - t5) / 3), Math.round(t5 + (2 * (t120 - t5)) / 3), t120].forEach((f) => add(f, 'tick', 0.45));
	for (let i = 0; i < 10; i++) add(w('replays') + 6 + i * 3, 'tick', 0.32);
	add(w('cut', 101), 'box'); add(w('scene', 103), 'box');
	add(w('campaign', 108), 'box');
	const found = w('found', 111);
	[12, 22, 32, 42].forEach((d) => add(found + d, 'pop', 0.4));
	add(w('three', 119), 'pass', 0.4); add(w('fourth'), 'clack', 0.5);
	add(w('resource') - 6, 'whoosh', 0.3); add(w('deferred') - 4, 'whoosh', 0.3); add(w('timer', 140) - 6, 'whoosh', 0.3); add(w('rig') - 6, 'whoosh', 0.3);
	add(w('simulated', 150), 'box');
	add(w('frozen', 165), 'box'); add(w('regression', 167) + 4, 'pass', 0.45);
	add(w('stuntdouble', 169) - 4, 'whoosh', 0.4);
	return out;
};
const FX = fx();

export const Film: React.FC<{captions: boolean}> = ({captions}) => (
	<AbsoluteFill style={{backgroundColor: '#0f0f10'}}>
		{ORDER.map(([k, Scene], i) => {
			const from = sec(B[k]);
			const next = i + 1 < ORDER.length ? sec(B[ORDER[i + 1][0]]) : TOTAL;
			return (
				<Sequence key={k} name={k} from={from} durationInFrames={next - from + (i + 1 < ORDER.length ? XF : 0)}>
					<FadeIn first={i === 0}><Scene /></FadeIn>
				</Sequence>
			);
		})}
		{captions ? <Captions /> : null}
		<Audio name="voice (user's own recording)" src={staticFile('voice.wav')} />
		{FX.map(([f, s, v], i) => (
			<Sequence key={i} name={`sfx ${s}`} from={f} durationInFrames={30} layout="none">
				<Audio src={staticFile(`sfx/${s}.wav`)} volume={v} />
			</Sequence>
		))}
	</AbsoluteFill>
);
