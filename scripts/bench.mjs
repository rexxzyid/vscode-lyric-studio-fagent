#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const valueOf = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};

const manifestPath = path.join(ROOT, 'bench', 'tasks.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const runsRoot = path.resolve(valueOf('--dir') || path.join(ROOT, 'bench', 'runs'));
const asJson = flag('--json');
const force = flag('--force');
const strict = flag('--strict');

const runNode = (script, argv) => {
  const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', script), ...argv], { cwd: ROOT, encoding: 'utf8' });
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

const copyAsset = (sourceDir, outDir, name) => {
  const from = path.join(sourceDir, name);
  if (!fs.existsSync(from)) return false;
  const to = path.join(outDir, 'assets', name === 'word_timings.json' ? name : 'official_lyrics.txt');
  fs.copyFileSync(from, to);
  return true;
};

const promptFor = (task, model) => `# Benchmark task

Model: ${model.label} (${model.id}, ${model.tier})
Song: ${task.artist} - ${task.title}
Duration: ${task.duration}s
Task: ${task.note}

Author \`choreography.js\` in this folder for the supplied official lyrics and word timings.
The engine, server, and assets are already scaffolded.

Rules:
- Read \`assets/official_lyrics.txt\` and \`assets/word_timings.json\`. Do not invent words or timings.
- Follow \`AGENTS.md\` and \`SPEC.md\` from the repository root.
- Do not copy camera or impact times from another song.
- Run these before finishing and fix every error:
  - \`node scripts/validate-schema.mjs choreography.js --json\`
  - \`node scripts/lint_choreography.mjs choreography.js --lyrics assets/official_lyrics.txt --json\`
  - \`node scripts/qa.mjs --input choreography.js --json\`
- Update \`progress.json\` after each stage.

Scoring is automatic: schema, lint, QA, lyric order, and novelty against the demo baseline.
`;

const plan = () => {
  const planned = [];
  for (const task of manifest.tasks) {
    const sourceDir = path.resolve(ROOT, task.source);
    if (!fs.existsSync(path.join(sourceDir, 'official_lyrics.txt'))) {
      throw new Error(`Missing lyrics for ${task.id}: ${path.join(sourceDir, 'official_lyrics.txt')}`);
    }
    for (const model of manifest.models) {
      const outDir = path.join(runsRoot, task.id, model.id);
      if (fs.existsSync(outDir) && !force) {
        planned.push({ task: task.id, model: model.id, dir: outDir, skipped: true });
        continue;
      }
      fs.rmSync(outDir, { recursive: true, force: true });
      const scaffold = runNode('scaffold.mjs', ['--song', `${task.artist} - ${task.title}`, '--duration', String(task.duration), '--out', outDir]);
      if (scaffold.code !== 0) throw new Error(`scaffold failed for ${task.id}/${model.id}: ${scaffold.stderr || scaffold.stdout}`);
      copyAsset(sourceDir, outDir, 'official_lyrics.txt');
      copyAsset(sourceDir, outDir, 'word_timings.json');
      fs.writeFileSync(path.join(outDir, 'PROMPT.md'), promptFor(task, model));
      fs.writeFileSync(path.join(outDir, 'bench.json'), JSON.stringify({
        task: task.id,
        model: model.id,
        tier: model.tier,
        label: model.label,
        artist: task.artist,
        title: task.title,
        duration: task.duration,
        startedAt: new Date().toISOString(),
      }, null, 2));
      planned.push({ task: task.id, model: model.id, dir: outDir, skipped: false });
    }
  }
  if (asJson) {
    console.log(JSON.stringify({ version: manifest.version, runsRoot, planned }, null, 2));
  } else {
    for (const item of planned) {
      console.log(`${item.skipped ? 'SKIP' : 'PLAN'} ${item.task}/${item.model} -> ${path.relative(ROOT, item.dir)}`);
    }
    console.log(`\n${planned.filter((p) => !p.skipped).length} new runs, ${planned.filter((p) => p.skipped).length} existing runs kept.`);
  }
};

const scoreRun = (dir) => {
  const choreo = path.join(dir, 'choreography.js');
  const lyrics = path.join(dir, 'assets', 'official_lyrics.txt');
  if (!fs.existsSync(choreo)) return null;
  const schema = runNode('validate-schema.mjs', [choreo, '--json']);
  const lint = runNode('lint_choreography.mjs', [choreo, '--lyrics', lyrics, '--json']);
  const qa = runNode('qa.mjs', ['--input', choreo, '--json']);
  const metrics = lint.json?.metrics || {};
  const order = Number(metrics.lyrics?.orderCoverage ?? 0);
  const novelty = metrics.novelty?.similarity;
  const errors = (lint.json?.findings || []).filter((f) => f.severity === 'error').length;
  const warnings = (lint.json?.findings || []).filter((f) => f.severity === 'warning').length;
  const schemaOk = schema.code === 0 && schema.json?.ok === true;
  const lintOk = lint.code === 0 && lint.json?.ok === true;
  const qaOk = qa.code === 0 && qa.json?.ok === true;
  const score = (schemaOk ? 10 : 0)
    + (lintOk ? 45 : Math.max(0, 45 - errors * 5))
    + (qaOk ? 15 : 0)
    + Math.round(order * 20)
    + (novelty != null && novelty < 0.75 ? Math.round((1 - novelty) * 10) : 0);
  return {
    task: path.basename(path.dirname(dir)),
    model: path.basename(dir),
    score,
    schemaOk,
    lintOk,
    qaOk,
    errors,
    warnings,
    orderCoverage: Number(order.toFixed(3)),
    setCoverage: Number(Number(metrics.lyrics?.setCoverage ?? 0).toFixed(3)),
    novelty: novelty == null ? null : Number(novelty.toFixed(3)),
  };
};

const score = () => {
  if (!fs.existsSync(runsRoot)) {
    console.error(`No benchmark runs found at ${path.relative(ROOT, runsRoot)}. Run: npm run bench:plan`);
    process.exit(2);
  }
  const runs = [];
  for (const task of manifest.tasks) {
    for (const model of manifest.models) {
      const dir = path.join(runsRoot, task.id, model.id);
      const result = scoreRun(dir);
      if (result) runs.push(result);
    }
  }
  runs.sort((a, b) => b.score - a.score || a.task.localeCompare(b.task) || a.model.localeCompare(b.model));
  const mean = (items) => (items.length ? items.reduce((sum, x) => sum + x.score, 0) / items.length : 0);
  const models = manifest.models.map((model) => {
    const items = runs.filter((r) => r.model === model.id);
    return {
      model: model.id,
      tier: model.tier,
      runs: items.length,
      average: Number(mean(items).toFixed(1)),
      passed: items.filter((r) => r.lintOk).length,
    };
  });
  const tiers = [...new Set(manifest.models.map((m) => m.tier))].map((tier) => {
    const items = models.filter((m) => m.tier === tier);
    const totalRuns = items.reduce((sum, x) => sum + x.runs, 0);
    const weighted = totalRuns ? items.reduce((sum, x) => sum + x.average * x.runs, 0) / totalRuns : 0;
    return {
      tier,
      runs: totalRuns,
      average: Number(weighted.toFixed(1)),
      passed: items.reduce((sum, x) => sum + x.passed, 0),
    };
  });
  const payload = { version: manifest.version, generatedAt: new Date().toISOString(), runs, models, tiers };
  if (asJson) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log('task                 model         score  schema  lint  qa    order  novelty  errors');
    for (const r of runs) {
      console.log(
        `${r.task.padEnd(20)} ${r.model.padEnd(13)} ${String(r.score).padStart(5)}`
        + `  ${(r.schemaOk ? 'ok' : 'FAIL').padEnd(6)}  ${(r.lintOk ? 'ok' : 'FAIL').padEnd(4)}`
        + `  ${(r.qaOk ? 'ok' : 'FAIL').padEnd(4)}  ${r.orderCoverage.toFixed(3)}`
        + `  ${r.novelty == null ? '-' : r.novelty.toFixed(3)}    ${r.errors}`,
      );
    }
    console.log('\nmodel averages');
    for (const m of models) console.log(`  ${m.model.padEnd(13)} ${m.tier.padEnd(5)} runs=${m.runs} avg=${m.average} passed=${m.passed}`);
    console.log('\ntier averages');
    for (const t of tiers) console.log(`  ${t.tier.padEnd(5)} runs=${t.runs} avg=${t.average} passed=${t.passed}`);
    fs.writeFileSync(path.join(ROOT, 'bench', 'results.json'), JSON.stringify(payload, null, 2));
    console.log('\nWrote bench/results.json');
  }
  const anyFail = runs.some((r) => !r.lintOk || !r.schemaOk || !r.qaOk);
  if (strict && anyFail) process.exit(1);
};

if (flag('--plan')) {
  plan();
} else if (flag('--score')) {
  score();
} else {
  const payload = { version: manifest.version, models: manifest.models, tasks: manifest.tasks, runsRoot: path.relative(ROOT, runsRoot) };
  if (asJson) console.log(JSON.stringify(payload, null, 2));
  else {
    console.log(`bench v${manifest.version}`);
    console.log('tasks:');
    for (const t of manifest.tasks) console.log(`  ${t.id.padEnd(14)} ${t.artist} - ${t.title} (${t.duration}s)`);
    console.log('models:');
    for (const m of manifest.models) console.log(`  ${m.id.padEnd(14)} ${m.tier.padEnd(5)} ${m.label}`);
    console.log('\nCommands: npm run bench:plan | npm run bench:score | npm run bench:score -- --json');
  }
}
