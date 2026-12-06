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
  let json = null;
  if (start >= 0) {
    try {
      json = JSON.parse(res.stdout.slice(start));
    } catch {
      json = null;
    }
  }
  return { code: res.status, json, stdout: res.stdout || '', stderr: res.stderr || '' };
};

const examples = [
  { id: 'ballad-24s', lyrics: 'fixtures/examples/ballad-24s/official_lyrics.txt' },
  { id: 'dark-30s', lyrics: 'fixtures/examples/dark-30s/official_lyrics.txt' },
  { id: 'warm-34s', lyrics: 'fixtures/examples/warm-34s/official_lyrics.txt' },
];

const errorRules = (json) => new Set((json?.findings || []).filter((f) => f.severity === 'error').map((f) => f.rule));

for (const example of examples) {
  const choreography = `fixtures/examples/${example.id}/choreography.js`;

  test(`golden example ${example.id} passes schema, lint, and qa`, () => {
    const schema = node('validate-schema.mjs', [choreography, '--json']);
    assert.equal(schema.code, 0, `${example.id} schema: ${schema.stderr}`);
    assert.equal(schema.json.ok, true);

    const lint = node('lint_choreography.mjs', [choreography, '--lyrics', example.lyrics, '--json']);
    assert.equal(lint.code, 0, `${example.id} lint: ${lint.stdout}`);
    assert.equal(lint.json.summary.errorCount, 0);

    const qa = node('qa.mjs', ['--input', choreography, '--json']);
    assert.equal(qa.code, 0, `${example.id} qa: ${qa.stderr}`);
    assert.equal(qa.json.ok, true);
  });

  test(`golden example ${example.id} stays novel against the demo baseline`, () => {
    const lint = node('lint_choreography.mjs', [choreography, '--lyrics', example.lyrics, '--json']);
    const similarity = lint.json.metrics.novelty.similarity;
    assert.ok(similarity < 0.75, `${example.id} similarity ${similarity} must stay below 0.75`);
    assert.ok(lint.json.metrics.lyrics.orderCoverage >= 0.8, `${example.id} keeps lyric order`);
  });
}

const anti = [
  { file: 'fixtures/anti/clone-demo.js', rule: 'TEMPLATE_CLONE' },
  { file: 'fixtures/anti/paraphrase.js', rule: 'LYRICS_PARAPHRASED' },
  { file: 'fixtures/anti/flat-camera.js', rule: 'ROBOTIC_CAMERA_LOOP' },
];

for (const item of anti) {
  test(`anti-example ${path.basename(item.file)} is rejected with ${item.rule}`, () => {
    const { code, json } = node('lint_choreography.mjs', [item.file, '--lyrics', 'fixtures/demo/official_lyrics.txt', '--json']);
    assert.equal(code, 1);
    assert.ok(errorRules(json).has(item.rule), `${item.rule} missing from ${[...errorRules(json)].join(',')}`);
  });
}

test('benchmark manifest covers five tasks, three models, and real sources', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'bench', 'tasks.json'), 'utf8'));
  assert.equal(manifest.tasks.length, 5);
  assert.ok(manifest.models.some((m) => m.tier === 'free'));
  assert.ok(manifest.models.some((m) => m.tier === 'paid'));
  for (const task of manifest.tasks) {
    assert.ok(fs.existsSync(path.join(ROOT, task.source)), `${task.id} source missing`);
  }
});

test('benchmark plan scaffolds every run without executing a model', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fagent-bench-'));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'bench', 'tasks.json'), 'utf8'));
  const res = node('bench.mjs', ['--plan', '--dir', dir]);
  assert.equal(res.code, 0, res.stderr);
  for (const task of manifest.tasks) {
    for (const model of manifest.models) {
      const run = path.join(dir, task.id, model.id);
      assert.ok(fs.existsSync(path.join(run, 'choreography.js')), `${run} choreography missing`);
      assert.ok(fs.existsSync(path.join(run, 'assets', 'official_lyrics.txt')), `${run} lyrics missing`);
      assert.ok(fs.existsSync(path.join(run, 'PROMPT.md')), `${run} prompt missing`);
    }
  }
  fs.rmSync(dir, { recursive: true, force: true });
});
