// Glossary collection (core pack): de canonical terms ↔ en, abbreviations, refs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSearchIndex, search } from '../../app/src/core/search.js';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'data');
const json = (...p) => JSON.parse(fs.readFileSync(path.join(DATA, ...p), 'utf8'));
const manifest = json('manifest.json');
const packs = Object.fromEntries(manifest.packs.map((id) => [id, json('packs', `${id}.json`)]));
const core = packs.core;
const glossary = core.collections.glossary;
const texts = Object.fromEntries(manifest.locales.map((loc) => [loc, json('i18n', loc, 'core.json').glossary]));

test('glossary exists and ids are unique kebab-case', () => {
  assert.ok(Array.isArray(glossary) && glossary.length > 100);
  const ids = glossary.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[a-z0-9][a-z0-9-]*$/);
});

test('every entry has a name and a short in de and en, and no orphan texts', () => {
  for (const loc of manifest.locales) {
    for (const e of glossary) {
      const t = texts[loc]?.[e.id];
      assert.ok(t?.name?.trim(), `${loc} name: ${e.id}`);
      assert.ok(t?.short?.trim(), `${loc} short: ${e.id}`);
    }
    assert.deepEqual(Object.keys(texts[loc]).sort(), glossary.map((e) => e.id).sort());
  }
});

test('sources exist, confidence is set, uncertain entries explain why', () => {
  const sources = new Set(core.sources.map((s) => s.id));
  for (const e of glossary) {
    assert.ok(e.src?.length, `src: ${e.id}`);
    for (const s of e.src) assert.ok(sources.has(s.split('#')[0]), `unknown source ${s} (${e.id})`);
    assert.ok(['verified', 'uncertain'].includes(e.confidence), `confidence: ${e.id}`);
    if (e.confidence === 'uncertain') assert.ok(e.note?.trim(), `note: ${e.id}`);
  }
});

test('abbr is keyed by locale', () => {
  for (const e of glossary.filter((x) => x.abbr)) {
    for (const [loc, v] of Object.entries(e.abbr)) {
      assert.ok(manifest.locales.includes(loc), `${e.id}: ${loc}`);
      assert.ok(typeof v === 'string' && v.trim(), `${e.id}: ${loc}`);
    }
  }
  const by = Object.fromEntries(glossary.map((e) => [e.id, e]));
  assert.deepEqual(by.apl.abbr, { de: 'APG', en: 'APL' });
  assert.deepEqual(by['command-points'].abbr, { de: 'BP', en: 'CP' });
  assert.deepEqual(by['victory-points'].abbr, { de: 'SP', en: 'VP' });
});

test('refs resolve to existing entities', () => {
  for (const e of glossary.filter((x) => x.ref)) {
    const m = /^([^/]+)\/([^:]+):(.+)$/.exec(e.ref);
    assert.ok(m, `ref format: ${e.id}`);
    const [, pid, coll, id] = m;
    assert.ok(packs[pid]?.collections?.[coll]?.some((x) => x.id === id), `unresolved ${e.ref} (${e.id})`);
  }
});

test('canonical terms (docs/research/german-terms.md)', () => {
  const pair = (id) => [texts.de[id].name, texts.en[id].name];
  assert.deepEqual(pair('turning-point'), ['Wendepunkt', 'turning point']);
  assert.deepEqual(pair('charge'), ['Angreifen', 'Charge']);
  assert.deepEqual(pair('injured'), ['verletzt', 'injured']);
  assert.deepEqual(pair('incapacitated'), ['kampfunfähig', 'incapacitated']);
  assert.deepEqual(pair('tac-op'), ['Geheimeinsatz', 'tac op']);
  assert.deepEqual(pair('wr-severe'), ['Heftig', 'Severe']);
});

test('searchable by the other language and by abbreviation (extra index text)', () => {
  const entries = glossary.map((entity) => ({ packId: 'core', collection: 'glossary', id: entity.id, entity }));
  const idx = buildSearchIndex(
    entries,
    (p, c, id, f) => texts.de[id]?.[f],
    (e) => [texts.en[e.id].name, ...Object.values(e.entity.abbr || {})].join(' '),
  );
  const ids = (q) => search(idx, q).map((r) => r.id);
  assert.ok(ids('Wendepunkt').includes('turning-point'));
  assert.ok(ids('turning point').includes('turning-point'));
  assert.ok(ids('APL').includes('apl'));
  assert.ok(ids('APG').includes('apl'));
});
