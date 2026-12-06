#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const valueOf = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : null;
};
const has = (name) => argv.includes(name);

const song = valueOf('--song');
const duration = Number(valueOf('--duration') || 36);
const mood = valueOf('--mood') || 'warm';
const force = has('--force');
const lyricsPath = valueOf('--lyrics');
const timingsPath = valueOf('--word-timings');

if (!song) {
  console.error('Usage: node scripts/scaffold.mjs --song "Artist - Title" [--duration 36] [--mood warm|calm|dark] [--out songs/slug] [--lyrics file] [--word-timings file] [--force]');
  process.exit(2);
}

const [artistRaw, titleRaw] = song.includes(' - ') ? song.split(' - ') : ['Unknown Artist', song];
const artist = artistRaw.trim();
const title = titleRaw.trim();
const slug = (value) => value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'song';
const camel = (value) => {
  const parts = value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/);
  const id = parts[0] + parts.slice(1).map((p) => p[0].toUpperCase() + p.slice(1)).join('');
  return /^[a-zA-Z_]/.test(id) ? id : `song${id}`;
};

const songSlug = slug(`${artist} ${title}`);
const outDir = path.resolve(valueOf('--out') || path.join('songs', songSlug));

if (fs.existsSync(outDir) && fs.readdirSync(outDir).length && !force) {
  console.error(`Refusing to overwrite non-empty directory: ${outDir}\nPass --force to replace it.`);
  process.exit(1);
}

const palettes = {
  warm: {
    kw: '#ff6b35', fn: '#fbbf24', obj: '#f8fafc', strGold: '#fb7185', strGreen: '#34d399',
    teal: '#2dd4bf', orange: '#fb923c', danger: '#ff4d6d', white: '#f1f5f9', punct: '#94a3b8',
    brGold: '#fbbf24', brViolet: '#f472b6', brCyan: '#2dd4bf', comment: '#64748b',
    backing: '#fb7185', gutter: '#334155', gutterAct: '#94a3b8',
  },
  calm: {
    kw: '#c678dd', fn: '#61afef', obj: '#d7dae0', strGold: '#98c379', strGreen: '#56b6c2',
    teal: '#56b6c2', orange: '#d19a66', danger: '#e06c75', white: '#e6e6e6', punct: '#7f848e',
    brGold: '#e5c07b', brViolet: '#c678dd', brCyan: '#56b6c2', comment: '#5c6370',
    backing: '#98c379', gutter: '#3e4451', gutterAct: '#828997',
  },
  dark: {
    kw: '#ff2e63', fn: '#08d9d6', obj: '#eaeaea', strGold: '#ffd369', strGreen: '#00ffab',
    teal: '#00e5ff', orange: '#ff9f1c', danger: '#ff3864', white: '#f5f5f5', punct: '#6b7280',
    brGold: '#ffd369', brViolet: '#b388ff', brCyan: '#00e5ff', comment: '#4b5563',
    backing: '#ffd369', gutter: '#1f2937', gutterAct: '#6b7280',
  },
};

const palette = palettes[mood] || palettes.warm;
const statusBarBg = mood === 'calm' ? '#2c313a' : mood === 'dark' ? '#00e5ff' : '#d4a017';
const statusBarDarkText = mood !== 'calm';
const titleFile = `${slug(title)}.ts`;
const brandFile = `${slug(artist)}.ts`;
const fnName = camel(title);
const totalFrames = Math.round(duration * 120);

const meta = {
  title: titleFile,
  artist,
  author: title.toUpperCase(),
  brandTab: brandFile,
  fnName,
  width: 1080,
  height: 1920,
  fps: 120,
  duration,
  totalFrames,
  bpm: 0,
  beatPhase: 0,
  gitBumpAt: Number((duration * 0.74).toFixed(2)),
  errorTimes: [],
  clearErrorAt: Number((duration - 2.15).toFixed(2)),
  fileIcon: 'TS',
  langLabel: 'TypeScript',
  tabIconCol: palette.fn,
  tab2IconCol: palette.strGold,
  accentCol: palette.fn,
  caretFlare: true,
  termTabs: ['PROBLEMS', 'OUTPUT', 'TERMINAL', 'DEBUG CONSOLE'],
  statusBarBg,
  statusBranchBg: 'rgba(0,0,0,0.18)',
  statusBarDarkText,
  statusBranch: '⎇ main*',
  moodShift: [Number((duration * 0.76).toFixed(2)), Number((duration * 0.92).toFixed(2))],
  flareWindow: [],
  highlightWord: 'chorus',
  highlightAt: Number((duration * 0.84).toFixed(2)),
  blurAmount: mood === 'calm' ? 1.1 : 1.45,
  monitorFx: 1.0,
  darkFx: mood === 'calm' ? 0.22 : 0.35,
  darkDesat: 0.0,
  camBold: mood === 'calm' ? 1.35 : 1.65,
  scrollKeepRow: 14,
  seed: 2026,
};

const explorer = [
  { indent: 1, icon: '▾', iconCol: palette.fn, name: 'src', col: '#e2e8f0' },
  { indent: 2, icon: 'TS', iconCol: palette.fn, name: titleFile, col: '#ffffff', active: true, git: 'M' },
  { indent: 2, icon: 'TS', iconCol: palette.strGold, name: brandFile, col: '#94a3b8' },
  { indent: 2, icon: 'TS', iconCol: palette.teal, name: 'memories.d.ts', col: '#64748b' },
  { indent: 1, icon: '{}', iconCol: palette.orange, name: 'package.json', col: '#64748b' },
  { indent: 1, icon: 'M↓', iconCol: '#61afef', name: 'README.md', col: '#64748b' },
];

const rackWindows = [
  { t0: 0, t1: 0.55, shift: 58, mode: 'intro' },
  { t0: Number((duration - 1.8).toFixed(2)), t1: duration, shift: 62, mode: 'outro' },
];

const js = (value) => JSON.stringify(value, null, 2);
const source = `export const META = ${js(meta)};\n\nexport const PALETTE = ${js(palette)};\n\nexport const EXPLORER_FILES = ${js(explorer)};\n\nexport const TERMINAL_LOGS = [];\n\nexport const IMPACT_TIMES = [];\n\nexport const ERROR_GLITCH_WINDOWS = [];\n\nexport const RACK_FOCUS_WINDOWS = ${js(rackWindows)};\n\nexport const LINES = [];\n\nexport const CAMERA_SHOTS = [];\n`;

fs.mkdirSync(path.join(outDir, 'assets'), { recursive: true });
fs.mkdirSync(path.join(outDir, 'preview'), { recursive: true });
for (const file of ['engine.js', 'index.html', 'server.mjs']) {
  fs.copyFileSync(path.join(ROOT, 'templates', file), path.join(outDir, file));
}
fs.copyFileSync(path.join(ROOT, 'templates', 'assets', 'CascadiaCode.ttf'), path.join(outDir, 'assets', 'CascadiaCode.ttf'));
fs.writeFileSync(path.join(outDir, 'choreography.js'), source);

if (lyricsPath) {
  if (!fs.existsSync(lyricsPath)) {
    console.error(`Lyrics file not found: ${lyricsPath}`);
    process.exit(1);
  }
  fs.copyFileSync(lyricsPath, path.join(outDir, 'assets', 'official_lyrics.txt'));
}
if (timingsPath) {
  if (!fs.existsSync(timingsPath)) {
    console.error(`Word timings file not found: ${timingsPath}`);
    process.exit(1);
  }
  fs.copyFileSync(timingsPath, path.join(outDir, 'assets', 'word_timings.json'));
}

const progress = {
  version: 1,
  song: `${artist} - ${title}`,
  slug: songSlug,
  duration,
  createdAt: new Date().toISOString(),
  stage: 'scaffold',
  stages: {
    scaffold: { status: 'done' },
    lyrics: { status: lyricsPath ? 'done' : 'pending' },
    choreography: { status: 'pending' },
    lint: { status: 'pending' },
    qa: { status: 'pending' },
    render: { status: 'pending' },
    tiktok: { status: 'pending' },
  },
};
fs.writeFileSync(path.join(outDir, 'progress.json'), JSON.stringify(progress, null, 2) + '\n');

console.log(`Scaffolded ${outDir}`);
console.log(`Next:`);
console.log(`  node scripts/lint_choreography.mjs ${path.relative(process.cwd(), path.join(outDir, 'choreography.js'))} --lyrics ${path.relative(process.cwd(), path.join(outDir, 'assets', 'official_lyrics.txt'))} --json`);
console.log(`  node scripts/qa.mjs --input ${path.relative(process.cwd(), path.join(outDir, 'choreography.js'))} --json`);
