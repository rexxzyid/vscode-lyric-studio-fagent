#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const asJson = args.includes('--json');
const file = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(ROOT, 'templates', 'engine.js'));

if (!fs.existsSync(file)) {
  console.error(`File not found: ${file}`);
  process.exit(2);
}

const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
const symbols = [];
const patterns = [
  { kind: 'export-function', re: /^export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/ },
  { kind: 'function', re: /^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/ },
  { kind: 'export-const', re: /^export\s+const\s+([A-Za-z_$][\w$]*)\s*=/ },
  { kind: 'const', re: /^const\s+([A-Za-z_$][\w$]*)\s*=/ },
  { kind: 'class', re: /^(?:export\s+)?class\s+([A-Za-z_$][\w$]*)/ },
];

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  for (const { kind, re } of patterns) {
    const m = line.match(re);
    if (m) {
      symbols.push({ kind, name: m[1], params: m[2] ? m[2].split(',').map((p) => p.trim()).filter(Boolean) : [], line: i + 1 });
      break;
    }
  }
}

const groups = {
  'entry-points': symbols.filter((s) => s.kind.startsWith('export')),
  'internal-functions': symbols.filter((s) => s.kind === 'function'),
  'state-and-constants': symbols.filter((s) => s.kind === 'const' || s.kind === 'class'),
};

const report = {
  file: path.relative(ROOT, file),
  lines: lines.length,
  bytes: fs.statSync(file).size,
  symbolCount: symbols.length,
  groups,
  hint: 'Read only the group you need. The engine is a single module; choreography is the usual edit surface.',
};

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`=== ENGINE MAP (${report.file}, ${report.lines} lines) ===`);
  for (const [group, items] of Object.entries(groups)) {
    console.log(`\n${group}:`);
    for (const s of items) {
      console.log(`  L${String(s.line).padStart(4)}  ${s.name}${s.params.length ? `(${s.params.join(', ')})` : ''}`);
    }
  }
  console.log(`\n${report.hint}`);
}
