#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const asJson = args.includes('--json');
const run = (script, argv) => {
  const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', script), ...argv], { encoding: 'utf8', cwd: ROOT });
  return { ok: res.status === 0, code: res.status, stdout: res.stdout || '', stderr: res.stderr || '' };
};
const parse = (text) => {
  const start = text.indexOf('{');
  if (start < 0) return null;
  try {
    return JSON.parse(text.slice(start));
  } catch {
    return null;
  }
};

const fixture = path.join(ROOT, 'fixtures', 'demo', 'choreography.demo.js');
const lyrics = path.join(ROOT, 'fixtures', 'demo', 'official_lyrics.txt');
const timings = path.join(ROOT, 'fixtures', 'demo', 'word_timings.json');

const steps = [];
const schema = run('validate-schema.mjs', [fixture, '--json']);
steps.push({ name: 'schema', ok: schema.ok, report: parse(schema.stdout), stderr: schema.stderr.trim() });

const lintText = run('lint_choreography.mjs', [fixture, '--lyrics', lyrics, '--demo', '--json']);
const lintJson = parse(lintText.stdout);
steps.push({ name: 'lint', ok: lintText.ok && lintJson?.ok === true, report: lintJson, stderr: lintText.stderr.trim() });

const lintTimings = run('lint_choreography.mjs', [fixture, '--lyrics', timings, '--demo', '--json']);
const lintTimingsJson = parse(lintTimings.stdout);
steps.push({ name: 'lint-word-timings', ok: lintTimings.ok && lintTimingsJson?.ok === true, report: { ok: lintTimingsJson?.ok, lyrics: lintTimingsJson?.metrics?.lyrics }, stderr: lintTimings.stderr.trim() });

const qa = run('qa.mjs', ['--input', fixture, '--json']);
const qaJson = parse(qa.stdout);
steps.push({ name: 'qa', ok: qa.ok && qaJson?.ok === true, report: { ok: qaJson?.ok, static: qaJson?.static }, stderr: qa.stderr.trim() });

const expectedPath = path.join(ROOT, 'fixtures', 'demo', 'expected-lint.json');
let expectedOk = true;
if (fs.existsSync(expectedPath)) {
  const expected = JSON.parse(fs.readFileSync(expectedPath, 'utf8'));
  expectedOk = !expected.summary || (lintJson?.summary?.errorCount === expected.summary.errorCount && lintJson?.summary?.heroTokens >= (expected.summary.heroTokens || 0));
  steps.push({ name: 'expected-lint', ok: expectedOk, report: { expected, actual: lintJson?.summary || null } });
}

const ok = steps.every((s) => s.ok);
const report = { ok, fixture: path.relative(ROOT, fixture), steps };

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log('=== FAGENT OFFLINE DEMO ===');
  for (const s of steps) {
    console.log(`${s.ok ? 'PASS' : 'FAIL'}  ${s.name}`);
    if (!s.ok && s.stderr) console.log(`      ${s.stderr.split('\n')[0]}`);
    if (!s.ok && s.report?.findings) s.report.findings.forEach((f) => console.log(`      [${f.rule}] ${f.message}`));
  }
  console.log(ok ? '\nOffline pipeline is healthy.' : '\nOffline pipeline failed.');
}

process.exit(ok ? 0 : 1);
