import {Easing, staticFile} from 'remotion';
import {loadFont} from '@remotion/fonts';

// StuntDouble's own design tokens (ui/src/styles/tokens.css) and fonts (OFL, from @fontsource).
export const BRAND = {name: 'StuntDouble'};

loadFont({family: 'Display', url: staticFile('fonts/Display.woff2'), weight: '700'});
loadFont({family: 'Text', url: staticFile('fonts/ibm-plex-sans-latin-400-normal.woff2'), weight: '400'});
loadFont({family: 'Text', url: staticFile('fonts/ibm-plex-sans-latin-500-normal.woff2'), weight: '500'});
loadFont({family: 'Text', url: staticFile('fonts/ibm-plex-sans-latin-600-normal.woff2'), weight: '600'});
loadFont({family: 'Mono', url: staticFile('fonts/ibm-plex-mono-latin-400-normal.woff2'), weight: '400'});
loadFont({family: 'Mono', url: staticFile('fonts/ibm-plex-mono-latin-600-normal.woff2'), weight: '600'});

export const C = {
	bg: '#0f0f10',
	bg2: '#141416',
	panel: '#18181b',
	line: '#2a2a2e',
	text: '#ededed',
	muted: '#a1a1aa',
	dim: '#71717a',
	amber: '#ffc400', // hazard yellow, the product accent
	amberSoft: 'rgba(255,196,0,0.14)',
	green: '#2bd576', // PASS
	coral: '#ff3b30', // CUT!
	paper: '#efece4',
	paperLine: '#d6d0c2',
	ink: '#141414',
	inkMuted: '#57534e',
};

export const F = {
	display: 'Display, Impact, sans-serif',
	text: 'Text, "Segoe UI", sans-serif',
	mono: 'Mono, "Courier New", monospace',
};

export const ease = Easing.bezier(0.16, 1, 0.3, 1);
export const glide = Easing.bezier(0.65, 0, 0.35, 1);
