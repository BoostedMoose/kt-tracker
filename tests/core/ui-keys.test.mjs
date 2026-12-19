// UI string coverage beyond tools/validate.mjs: plural keys (tn), keys built at runtime,
// import validation messages, and de/en parity.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = path.join(ROOT, 'app', 'src');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'data', 'manifest.json'), 'utf8'));
// UI strings may be split into several files (manifest.ui), merged by top-level namespace
const read = (loc) => Object.assign({}, ...(manifest.ui || ['ui']).map((f) => {
  const p = path.join(ROOT, 'app', 'data', 'i18n', loc, `${f}.json`);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
}));
const ui = { de: read('de'), en: read('en') };
const get = (o, k) => k.split('.').reduce((a, p) => (a && typeof a === 'object' ? a[p] : undefined), o);
const flat = (o, pre = '', out = []) => {
  for (const [k, v] of Object.entries(o)) {
    if (v && typeof v === 'object' && !('other' in v)) flat(v, `${pre}${k}.`, out);
    else out.push(`${pre}${k}`);
  }
  return out;
};
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
const sources = walk(SRC).map((f) => fs.readFileSync(f, 'utf8')).join('\n');

test('plural keys used via tn() have one/other in de and en', () => {
  const keys = new Set([...sources.matchAll(/\btn\(\s*['"]([\w.-]+)['"]/g)].map((m) => m[1]));
  assert.ok(keys.size > 0);
  for (const k of keys) for (const loc of ['de', 'en']) {
    const v = get(ui[loc], k);
    assert.ok(v && typeof v.one === 'string' && typeof v.other === 'string', `${loc}: ${k} needs {one, other}`);
  }
});

test('import validation message keys exist in de and en', () => {
  const keys = new Set([...sources.matchAll(/['"](import\.(?:err|warn)\.\w+)['"]/g)].map((m) => m[1]));
  assert.ok(keys.size >= 10);
  for (const k of keys) for (const loc of ['de', 'en']) assert.equal(typeof get(ui[loc], k), 'string', `${loc}: ${k}`);
});

test('runtime-built key families are complete', () => {
  const families = {
    'rules.collections': ['procedures', 'actions', 'weaponRules', 'concepts', 'orders', 'stats', 'movement', 'terrain', 'ploys', 'equipment', 'markers'],
    'rules.actionType': ['universal', 'unique', 'mission'],
    'rules.sourceKind': ['official', 'wahapedia', 'community'],
    'settings.diceMode': ['physical', 'physicalHint', 'virtual', 'virtualHint'],
    confidence: ['uncertain', 'unverified'],
    'import.kind': ['rules', 'mission', 'killteam', 'overlay'],
  };
  for (const [fam, ks] of Object.entries(families)) for (const k of ks) for (const loc of ['de', 'en']) assert.equal(typeof get(ui[loc], `${fam}.${k}`), 'string', `${loc}: ${fam}.${k}`);
});

test('every t() key used in app/src exists in en too', () => {
  const keys = new Set([...sources.matchAll(/\bt\(\s*['"]([\w.-]+)['"]/g)].map((m) => m[1]));
  for (const k of keys) assert.notEqual(get(ui.en, k), undefined, `en: ${k}`);
});

test('de and en ui.json have the same keys', () => {
  assert.deepEqual(flat(ui.en).sort(), flat(ui.de).sort());
});
