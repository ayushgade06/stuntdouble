import data from './words.json';

// Single source of timing: word times from faster-whisper on the user's own (edited) recording.
export const FPS = 30;
export const WORDS = data.words;
export const CAPTIONS = data.captions;
export const sec = (s: number) => Math.round(s * FPS);

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9.']/g, '').replace(/\.+$/, '');

/** Film frame where `word` starts, first occurrence at or after `after` seconds. */
export const w = (word: string, after = 0, nth = 0) => {
	const hits = WORDS.filter((x) => norm(x.w) === norm(word) && x.s >= after - 0.01);
	if (!hits[nth]) throw new Error(`no word "${word}" after ${after}s`);
	return sec(hits[nth].s);
};
/** Film frame where `word` ends. */
export const we = (word: string, after = 0) => {
	const hit = WORDS.find((x) => norm(x.w) === norm(word) && x.s >= after - 0.01);
	if (!hit) throw new Error(`no word "${word}" after ${after}s`);
	return sec(hit.e);
};

// Scene starts (seconds), cut in the pauses between lines.
export const B = {
	hook: 0, nobody: 6.85, problem: 14.75, reveal: 28.15, how: 35.15, scene: 48.85, ai: 61.0, take7: 72.0,
	shrink: 88.55, cut: 97.95, proof: 108.45, fix: 115.3, qnx: 134.45, sim: 150.95, callback: 168.3, end: 172.55, total: 179.0,
};
export const TOTAL = sec(B.total);
