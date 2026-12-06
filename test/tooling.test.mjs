import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const node = (script, args = []) => {
  const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', script), ...args], { encoding: 'utf8', cwd: ROOT });
  const start = (res.stdout || '').indexOf('{');
  return { code: res.status, json: start >= 0 ? JSON.parse(res.stdout.slice(start)) : null, stdout: res.stdout, stderr: res.stderr };
};

test('schema validator accepts the demo fixture', () => {
  const { code, json } = node('validate-schema.mjs', ['fixtures/demo/choreography.demo.js', '--json']);
  assert.equal(code, 0);
  assert.equal(json.ok, true);
});

test('qa static mode accepts the demo fixture', () => {
  const { code, json } = node('qa.mjs', ['--input', 'fixtures/demo/choreography.demo.js', '--json']);
  assert.equal(code, 0);
  assert.equal(json.ok, true);
  assert.equal(json.mode, 'static');
});

test('doctor emits machine-readable readiness', () => {
  const { code, json } = node('doctor.mjs', ['--json']);
  assert.equal(code, 0);
  assert.equal(typeof json.ok, 'boolean');
  assert.equal(json.ready.lint, true);
  assert.ok(Array.isArray(json.missing));
});

test('scaffold creates a project that fails closed until authored', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fagent-scaffold-'));
  const out = path.join(dir, 'songs', 'demo-artist-demo-title');
  const res = node('scaffold.mjs', ['--song', 'Demo Artist - Demo Title', '--duration', '30', '--out', out]);
  assert.equal(res.code, 0);
  for (const file of ['choreography.js', 'engine.js', 'index.html', 'server.mjs', 'progress.json']) {
    assert.ok(fs.existsSync(path.join(out, file)), `${file} missing`);
  }
  const progress = JSON.parse(fs.readFileSync(path.join(out, 'progress.json'), 'utf8'));
  assert.equal(progress.stages.scaffold.status, 'done');
  assert.equal(progress.stages.choreography.status, 'pending');
  const lint = node('lint_choreography.mjs', [path.join(out, 'choreography.js'), '--json', '--no-novelty']);
  assert.equal(lint.code, 1);
  assert.ok(lint.json.findings.some((f) => f.rule === 'TOO_FEW_LINES'));
  fs.rmSync(dir, { recursive: true, force: true });
});
