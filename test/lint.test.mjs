import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (args) => {
  const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'lint_choreography.mjs'), ...args], { encoding: 'utf8', cwd: ROOT });
  const start = (res.stdout || '').indexOf('{');
  const json = start >= 0 ? JSON.parse(res.stdout.slice(start)) : null;
  return { code: res.status, json, stdout: res.stdout, stderr: res.stderr };
};
const fixture = 'fixtures/demo/choreography.demo.js';
const lyrics = 'fixtures/demo/official_lyrics.txt';

test('demo fixture passes every gate', () => {
  const { code, json } = run([fixture, '--lyrics', lyrics, '--demo', '--json']);
  assert.equal(code, 0);
  assert.equal(json.ok, true);
  assert.equal(json.summary.errorCount, 0);
});

test('json findings always carry rule, severity, message, and fix', () => {
  const { json } = run(['templates/choreography.template.js', '--lyrics', 'fixtures/demo/official_lyrics.txt', '--json']);
  assert.ok(Array.isArray(json.findings));
  assert.ok(json.findings.length > 0);
  for (const f of json.findings) {
    assert.ok(f.rule);
    assert.ok(['error', 'warning'].includes(f.severity));
    assert.ok(f.message);
    assert.ok(f.fix);
  }
});

test('real songs require an official lyrics file', () => {
  const { code, json } = run([fixture, '--json', '--no-novelty']);
  assert.equal(code, 1);
  assert.ok(json.findings.some((f) => f.rule === 'LYRICS_REQUIRED'));
});

test('paraphrased lyrics are rejected', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fagent-lyrics-'));
  const file = path.join(dir, 'wrong.txt');
  fs.writeFileSync(file, 'totally different sung words\nanother line here\n');
  const { code, json } = run([fixture, '--lyrics', file, '--demo', '--json']);
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(code, 1);
  assert.ok(json.findings.some((f) => f.rule === 'LYRICS_PARAPHRASED'));
});

test('out-of-order lyrics are rejected even when every word exists', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fagent-order-'));
  const file = path.join(dir, 'reversed.txt');
  const words = fs.readFileSync(path.join(ROOT, lyrics), 'utf8').split(/\s+/).filter(Boolean);
  fs.writeFileSync(file, words.reverse().join(' '));
  const { code, json } = run([fixture, '--lyrics', file, '--demo', '--json']);
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(code, 1);
  assert.ok(json.findings.some((f) => f.rule === 'LYRICS_OUT_OF_ORDER'));
  assert.equal(json.metrics.lyrics.setCoverage, 1);
});

test('cloning the baseline camera and impacts is rejected', () => {
  const { code, json } = run(['templates/choreography.template.js', '--lyrics', lyrics, '--json']);
  assert.equal(code, 1);
  assert.ok(json.findings.some((f) => f.rule === 'TEMPLATE_CLONE'));
  assert.ok(json.metrics.novelty.similarity >= 0.75);
});
