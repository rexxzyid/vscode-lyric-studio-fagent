#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const target = args.find((a) => !a.startsWith('--'));

if (!target) {
  console.error('Usage: node scripts/validate-schema.mjs <choreography.js> [--json]');
  process.exit(2);
}

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const schemaPath = path.join(root, 'spec', 'choreography.schema.json');
const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
const fullPath = path.resolve(target);
const mod = await import(pathToFileURL(fullPath).href);
const data = {
  META: mod.META,
  LINES: mod.LINES || [],
  CAMERA_SHOTS: mod.CAMERA_SHOTS || [],
  IMPACT_TIMES: mod.IMPACT_TIMES || [],
};

const errors = [];

const typeOf = (value) => {
  if (Array.isArray(value)) return 'array';
  if (value === null) return 'null';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
};

const typeMatches = (value, expected) => {
  const actual = typeOf(value);
  if (expected === 'number') return actual === 'number' || actual === 'integer';
  if (expected === 'integer') return actual === 'integer';
  return actual === expected;
};

const walk = (value, node, pointer) => {
  if (!node || typeof node !== 'object') return;
  if (node.type && !typeMatches(value, node.type)) {
    errors.push(`${pointer}: expected ${node.type}, got ${typeOf(value)}`);
    return;
  }
  if (node.enum && !node.enum.includes(value)) {
    errors.push(`${pointer}: ${JSON.stringify(value)} not in [${node.enum.join(', ')}]`);
  }
  if (typeof value === 'number') {
    if (node.minimum != null && value < node.minimum) errors.push(`${pointer}: ${value} < minimum ${node.minimum}`);
    if (node.maximum != null && value > node.maximum) errors.push(`${pointer}: ${value} > maximum ${node.maximum}`);
  }
  if (typeof value === 'string') {
    if (node.minLength != null && value.length < node.minLength) errors.push(`${pointer}: length ${value.length} < ${node.minLength}`);
    if (node.pattern && !new RegExp(node.pattern).test(value)) errors.push(`${pointer}: "${value}" fails ${node.pattern}`);
  }
  if (Array.isArray(value)) {
    if (node.minItems != null && value.length < node.minItems) errors.push(`${pointer}: ${value.length} items < ${node.minItems}`);
    if (node.items) value.forEach((item, i) => walk(item, node.items, `${pointer}[${i}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const key of node.required || []) {
      if (value[key] === undefined) errors.push(`${pointer}.${key}: required`);
    }
    for (const [key, child] of Object.entries(node.properties || {})) {
      if (value[key] !== undefined) walk(value[key], child, `${pointer}.${key}`);
    }
  }
};

walk(data, schema, '$');

const report = {
  ok: errors.length === 0,
  file: path.basename(fullPath),
  schema: path.relative(root, schemaPath),
  errorCount: errors.length,
  errors,
};

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log('=== SCHEMA VALIDATION ===');
  console.log(JSON.stringify(report, null, 2));
}

if (!report.ok) process.exit(1);
