#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const strict = args.includes('--strict');

const run = (cmd, argv = ['--version']) => {
  const res = spawnSync(cmd, argv, { encoding: 'utf8', timeout: 8000, windowsHide: true });
  if (res.error) return { ok: false, detail: res.error.code || res.error.message };
  const out = `${res.stdout || ''} ${res.stderr || ''}`.trim().split('\n')[0];
  return { ok: res.status === 0, detail: out };
};

const pyModule = (mod) => {
  const res = spawnSync('python3', ['-c', `import ${mod}`], { encoding: 'utf8', timeout: 20000, windowsHide: true });
  if (res.error) return { ok: false, detail: res.error.code || res.error.message };
  return { ok: res.status === 0, detail: res.status === 0 ? 'importable' : (res.stderr || '').trim().split('\n').pop() };
};

const nodeMajor = Number(process.versions.node.split('.')[0]);
const checks = [];
const add = (group, name, required, ok, detail, install) => {
  checks.push({ group, name, required, ok, detail, install });
};

add('core', 'node', true, nodeMajor >= 20, process.version, 'install Node.js >= 20');
const npm = run('npm');
add('core', 'npm', true, npm.ok, npm.detail, 'install npm');

const ffmpeg = run('ffmpeg', ['-version']);
add('render', 'ffmpeg', true, ffmpeg.ok, ffmpeg.detail, 'brew install ffmpeg | apt install ffmpeg');
const ffprobe = run('ffprobe', ['-version']);
add('render', 'ffprobe', true, ffprobe.ok, ffprobe.detail, 'brew install ffmpeg | apt install ffmpeg');

let playwright = { ok: false, detail: 'not installed' };
try {
  const pw = await import('playwright');
  const systemChrome = process.env.CHROME;
  const bundled = pw.chromium.executablePath();
  if (systemChrome && fs.existsSync(systemChrome)) {
    playwright = { ok: true, detail: `system chrome: ${systemChrome}` };
  } else if (bundled && fs.existsSync(bundled)) {
    playwright = { ok: true, detail: bundled };
  } else {
    playwright = { ok: false, detail: `package importable, browser missing (${bundled})` };
  }
} catch (err) {
  playwright.detail = String(err?.code || err?.message || err).slice(0, 120);
}
add('render', 'playwright', true, playwright.ok, playwright.detail, 'npm install && npx playwright install chromium');

const python = run('python3');
add('lyrics', 'python3', false, python.ok, python.detail, 'install Python 3');
const modules = ['numpy', 'scipy', 'faster_whisper'];
for (const mod of modules) {
  const res = pyModule(mod);
  add('lyrics', mod, false, res.ok, res.detail, mod === 'faster_whisper' ? 'pip install faster-whisper' : `pip install ${mod}`);
}

const ytdlp = run('yt-dlp');
add('optional', 'yt-dlp', false, ytdlp.ok, ytdlp.detail, 'pip install yt-dlp');

const tmpOk = (() => {
  try {
    const probe = path.join(os.tmpdir(), `fagent-doctor-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.rmSync(probe, { force: true });
    return true;
  } catch {
    return false;
  }
})();
add('core', 'writable-tmp', true, tmpOk, tmpOk ? os.tmpdir() : 'not writable', 'fix temp directory permissions');

const groupOk = (group) => checks.filter((c) => c.group === group).every((c) => !c.required || c.ok);
const lintReady = groupOk('core');
const demoReady = lintReady;
const lyricsReady = python.ok && checks.find((c) => c.name === 'faster_whisper')?.ok === true && checks.find((c) => c.name === 'numpy')?.ok === true;
const renderReady = lintReady && groupOk('render');
const tiktokReady = renderReady && ffmpeg.ok;

const missing = checks.filter((c) => !c.ok && c.required).map((c) => ({ name: c.name, group: c.group, install: c.install }));
const report = {
  ok: missing.length === 0,
  node: process.version,
  platform: `${os.platform()} ${os.arch()}`,
  ready: { lint: lintReady, demo: demoReady, lyrics: lyricsReady, render: renderReady, tiktok: tiktokReady },
  missing,
  checks,
};

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log('=== FAGENT DOCTOR ===');
  console.log(`node ${process.version} on ${report.platform}`);
  for (const c of checks) {
    const mark = c.ok ? 'ok  ' : c.required ? 'FAIL' : 'warn';
    console.log(`${mark} ${c.group.padEnd(8)} ${c.name.padEnd(16)} ${c.detail || ''}`);
  }
  console.log('');
  console.log(`lint=${lintReady} demo=${demoReady} lyrics=${lyricsReady} render=${renderReady} tiktok=${tiktokReady}`);
  if (missing.length) {
    console.log('\nMissing required tools:');
    for (const m of missing) console.log(`  - ${m.name}: ${m.install}`);
  }
}

if (strict && !report.ok) process.exit(1);
