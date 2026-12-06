#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const valueOf = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : null;
};
const input = valueOf('--input') || argv.find((a) => !a.startsWith('--'));
const asJson = flag('--json');
const strict = flag('--strict');
const wantCapture = flag('--capture');
const frameCount = Number(valueOf('--frames') || 12);

if (!input) {
  console.error('Usage: node scripts/qa.mjs --input <choreography.js> [--json] [--static] [--capture] [--frames 12]');
  process.exit(2);
}

const fullPath = path.resolve(input);
if (!fs.existsSync(fullPath)) {
  console.error(`File not found: ${fullPath}`);
  process.exit(2);
}

const findings = [];
const add = (rule, severity, message, fix, extra = {}) => findings.push({ rule, severity, message, fix, ...extra });
const mod = await import(pathToFileURL(fullPath).href);
const { META = {}, LINES = [], CAMERA_SHOTS = [], IMPACT_TIMES = [], TERMINAL_LOGS = [] } = mod;

const dur = Number(META.duration || 0);
const fps = Number(META.fps || 0);
const totalFrames = Number(META.totalFrames || 0);
if (fps !== 120) add('QA_FPS', 'error', `META.fps=${fps}, expected 120.`, 'Set fps: 120 for the master render.');
if (dur > 0 && Math.abs(totalFrames - Math.round(dur * 120)) > 2) add('QA_FRAME_COUNT', 'error', `META.totalFrames=${totalFrames}, expected ${Math.round(dur * 120)}.`, 'Set totalFrames = Math.round(duration * 120).');

let prev = null;
let maxLineChars = 0;
let overlaps = 0;
let semanticColors = new Set();
let hero = 0;
let microUI = { ghostText: 0, selectAt: 0, tooltip: 0, autocomplete: 0, liveReplace: 0, badge: 0 };
for (const ln of LINES) {
  if (ln.blank || !ln.tokens || !ln.tokens.length) continue;
  const t0 = Math.min(...ln.tokens.map((t) => Number(t.t0) || 0));
  const t1 = Math.max(...ln.tokens.map((t) => Number(t.t1) || 0));
  const chars = (ln.indent || 0) + ln.tokens.reduce((s, t) => s + String(t.text || '').length, 0);
  maxLineChars = Math.max(maxLineChars, chars);
  if (prev && prev.t1 > t0 + 0.12) overlaps++;
  prev = { t1 };
  for (const t of ln.tokens) {
    if (t.color) semanticColors.add(t.color);
    if (Number(t.hero) >= 1.15) hero++;
  }
  if (ln.ghostText) microUI.ghostText++;
  if (ln.selectAt || ln.tokens.some((t) => t.selectAt != null)) microUI.selectAt += Math.max(1, ln.tokens.filter((t) => t.selectAt != null).length);
  if (ln.tooltip) microUI.tooltip++;
  if (ln.autocomplete) microUI.autocomplete++;
  if (ln.liveReplace) microUI.liveReplace++;
  if (ln.badge) microUI.badge++;
}

if (overlaps > 0) add('QA_LINE_OVERLAP', 'error', `${overlaps} overlapping line(s).`, 'Retime lines so each one ends before the next starts.');
if (maxLineChars > 42) add('QA_LINE_TOO_LONG', 'error', `Longest line is ${maxLineChars} chars (> 42).`, 'Shorten lines to avoid the Minimap divider.');
if (hero < 8) add('QA_HERO', 'error', `Only ${hero} hero tokens (need >= 8).`, 'Add hero bloom to emotional climax words.');

const badShots = CAMERA_SHOTS.filter((s) => Number(s.dist) < 120 || Number(s.dist) > 900 || Math.abs(Number(s.yaw || 0)) > 1 || Math.abs(Number(s.pitch || 0)) > 0.5);
if (badShots.length) add('QA_CAMERA_BOUNDS', 'error', `${badShots.length} camera shot(s) outside safe bounds.`, 'Keep dist 120-900, |yaw| <= 1, |pitch| <= 0.5.');
const terminalDive = CAMERA_SHOTS.some((s) => Number(s.panBiasY) <= -180 && s.t >= dur - 6);
if (!terminalDive) add('QA_TERMINAL_DIVE', 'error', 'No Terminal Dive shot in the final 6s.', 'Add panBiasY <= -180 and dist 240-270 near the terminal run.');

const impactStrength = new Set(IMPACT_TIMES.map((i) => Number(i.s || 0).toFixed(2)));
if (IMPACT_TIMES.length >= 5 && impactStrength.size < 3) add('QA_IMPACT_VARIETY', 'error', `Only ${impactStrength.size} impact strengths.`, 'Vary impact strength from verse to chorus.');

const staticMetrics = {
  duration: dur,
  fps,
  totalFrames,
  lines: LINES.length,
  maxLineChars,
  overlaps,
  semanticColors: [...semanticColors],
  heroTokens: hero,
  microUI,
  cameraShots: CAMERA_SHOTS.length,
  impactTimes: IMPACT_TIMES.length,
  terminalDive,
  impactVariety: impactStrength.size,
  terminalLogs: TERMINAL_LOGS.length,
};

const captureMetrics = { requested: wantCapture, available: false, reason: null, frames: [] };
let child = null;
let browser = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const startServer = async (dir, port) => {
  const serverPath = path.join(dir, 'server.mjs');
  if (!fs.existsSync(serverPath)) return null;
  const proc = spawn(process.execPath, [serverPath], { cwd: dir, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  child = proc;
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start in 8s')), 8000);
    proc.stdout.on('data', (d) => {
      if (String(d).includes('READY')) {
        clearTimeout(timer);
        resolve(true);
      }
    });
    proc.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
  await ready;
  return `http://127.0.0.1:${port}/?capture=1`;
};

if (wantCapture) {
  try {
    const pw = await import('playwright');
    const { chromium } = pw;
    const dir = path.dirname(fullPath);
    let url = process.env.STUDIO_URL || null;
    if (!url) {
      const port = 4600 + Math.floor(Math.random() * 300);
      url = await startServer(dir, port);
    }
    if (!url) throw new Error('no STUDIO_URL and no server.mjs beside the choreography');
    browser = await chromium.launch({ headless: true, args: ['--enable-webgl', '--enable-gpu', '--ignore-gpu-blocklist'], executablePath: process.env.CHROME || undefined });
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForFunction(() => window.webContentStudio?.ready === true, null, { timeout: 20000 });
    const times = Array.from({ length: frameCount }, (_, i) => (i / Math.max(1, frameCount - 1)) * Math.max(0, dur - 0.05));
    for (const t of times) {
      await page.evaluate((time) => window.__seek(time), t);
      const m = await page.evaluate(() => {
        const src = document.getElementById('stage');
        const c = document.createElement('canvas');
        c.width = 270;
        c.height = 480;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(src, 0, 0, c.width, c.height);
        const { data } = ctx.getImageData(0, 0, c.width, c.height);
        let black = 0, lumaSum = 0, colored = 0;
        const hues = new Set();
        let minX = c.width, minY = c.height, maxX = 0, maxY = 0;
        for (let y = 0; y < c.height; y++) {
          for (let x = 0; x < c.width; x++) {
            const i = (y * c.width + x) * 4;
            const r = data[i], g = data[i + 1], b = data[i + 2];
            const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            lumaSum += luma;
            if (r + g + b < 24) black++;
            if (luma > 40) {
              if (x < minX) minX = x;
              if (y < minY) minY = y;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
            }
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            const sat = max === 0 ? 0 : (max - min) / max;
            if (sat > 0.2 && max > 38) {
              colored++;
              let h;
              if (max === min) h = 0;
              else if (max === r) h = ((g - b) / (max - min) + 6) % 6;
              else if (max === g) h = (b - r) / (max - min) + 2;
              else h = (r - g) / (max - min) + 4;
              hues.add(Math.floor(h * 2) % 12);
            }
          }
        }
        const total = c.width * c.height;
        return {
          pctBlack: Number((black / total).toFixed(3)),
          pctColored: Number((colored / total).toFixed(3)),
          meanLuma: Number((lumaSum / total).toFixed(2)),
          hueBuckets: hues.size,
          bbox: maxX >= minX ? { x: minX / c.width, y: minY / c.height, w: (maxX - minX) / c.width, h: (maxY - minY) / c.height } : null,
        };
      });
      captureMetrics.frames.push({ t: Number(t.toFixed(3)), ...m });
    }
    captureMetrics.available = true;
    const avg = (key) => captureMetrics.frames.reduce((s, f) => s + f[key], 0) / Math.max(1, captureMetrics.frames.length);
    const avgBlack = avg('pctBlack');
    const avgHues = avg('hueBuckets');
    if (avgBlack < 0.20) add('QA_PIXEL_BLACK', 'error', `Average black coverage is ${(avgBlack * 100).toFixed(1)}% (< 20%).`, 'Keep the OLED void #000000 dominant.');
    if (avgHues < 3) add('QA_PIXEL_HUE', 'error', `Average hue buckets is ${avgHues.toFixed(1)} (< 3).`, 'Use saturated syntax colors.');
    captureMetrics.average = { pctBlack: Number(avgBlack.toFixed(3)), hueBuckets: Number(avgHues.toFixed(2)), meanLuma: Number(avg('meanLuma').toFixed(2)) };
  } catch (err) {
    captureMetrics.reason = String(err?.message || err);
    add('QA_CAPTURE_UNAVAILABLE', 'warning', `Capture mode failed: ${captureMetrics.reason}`, 'Run npm run doctor and install Playwright Chromium, or use --static.');
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (child) child.kill('SIGTERM');
    await sleep(50);
  }
} else {
  captureMetrics.reason = 'static mode; pass --capture to measure pixels';
}

const errors = findings.filter((f) => f.severity === 'error');
const warnings = findings.filter((f) => f.severity === 'warning');
const ok = errors.length === 0 && !(strict && warnings.length > 0);
const payload = {
  version: '1.0.0',
  input: path.basename(fullPath),
  ok,
  mode: wantCapture ? 'capture' : 'static',
  strict,
  static: staticMetrics,
  capture: captureMetrics,
  findings,
};

if (asJson) {
  console.log(JSON.stringify(payload, null, 2));
} else {
  console.log('=== FAGENT QA ===');
  console.log(JSON.stringify({ ok, mode: payload.mode, static: staticMetrics, capture: captureMetrics.average || captureMetrics.reason, errorCount: errors.length, warningCount: warnings.length }, null, 2));
  findings.forEach((f) => console.log(`  [${f.rule}] ${f.severity}: ${f.message}\n    fix: ${f.fix}`));
  console.log(ok ? '\nQA PASS' : '\nQA FAIL');
}

process.exit(ok ? 0 : 1);
