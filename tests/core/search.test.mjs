import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSearchIndex, search } from '../../app/src/core/search.js';
import { fold, editDistance } from '../../app/src/core/util.js';

const texts = {
  'stats:save': { name: 'Rüstungswert (RW)', short: 'x+ für Verteidigungswürfel', text: 'Welches Ergebnis ein **Verteidigungswürfel** braucht.' },
  'actions:dash': { name: 'Sprinten', short: '1 AP · bis zu 3 Zoll', text: 'Wie Positionswechsel, aber höchstens 3 Zoll.' },
  'actions:reposition': { name: 'Positionswechsel', short: '1 AP', text: 'Bewege den Kämpfer.' },
  'procedures:shoot': { name: 'Schießen', short: '', text: 'Ablauf', steps: { a: { name: 'Gültiges Ziel wählen', text: 'Deckung prüfen' } } },
};
const entries = [
  { packId: 'core', collection: 'stats', id: 'save', entity: {} },
  { packId: 'core', collection: 'actions', id: 'dash', entity: {} },
  { packId: 'core', collection: 'actions', id: 'reposition', entity: {} },
  { packId: 'core', collection: 'procedures', id: 'shoot', entity: { steps: [{ id: 'a' }] } },
];
const textOf = (p, c, id, f) => {
  const t = texts[`${c}:${id}`];
  if (!t) return undefined;
  const m = /^steps\.([^.]+)\.(\w+)$/.exec(f);
  return m ? t.steps?.[m[1]]?.[m[2]] : t[f];
};
const idx = buildSearchIndex(entries, textOf);
const ids = (q) => search(idx, q).map((r) => r.id);

test('fold: diacritics, ß, umlaut expansion', () => {
  assert.equal(fold('Rüstung Schießen'), 'rustung schiessen');
  assert.equal(fold('Rüstung', { expand: true }), 'ruestung');
  assert.equal(editDistance('sprinen', 'sprinten'), 1);
});

test('umlaut-insensitive: Rüstung = Ruestung = Rustung', () => {
  assert.deepEqual(ids('Rüstung'), ['save']);
  assert.deepEqual(ids('ruestung'), ['save']);
  assert.deepEqual(ids('rustung'), ['save']);
  assert.deepEqual(ids('schiessen'), ['shoot']);
});

test('ranking: name beats text; multi-token AND', () => {
  const r = ids('positionswechsel');
  assert.equal(r[0], 'reposition');
  assert.ok(r.includes('dash'), 'text match included');
  assert.deepEqual(ids('3 zoll sprinten'), ['dash']);
});

test('step texts and ids are searchable; typos tolerated', () => {
  assert.deepEqual(ids('deckung'), ['shoot']);
  assert.deepEqual(ids('reposition'), ['reposition']);
  assert.deepEqual(ids('sprnten'), ['dash']);
  assert.deepEqual(ids(''), []);
  assert.deepEqual(ids('xyzzy'), []);
});

test('closer typo ranks first', () => {
  const ix = buildSearchIndex(
    [
      { packId: 'p', collection: 'm', id: 'jump', entity: {} },
      { packId: 'p', collection: 'a', id: 'dash', entity: {} },
    ],
    (p, c, id, f) => (f === 'name' ? { jump: 'Springen', dash: 'Sprinten' }[id] : undefined),
  );
  assert.equal(search(ix, 'sprnten')[0].id, 'dash');
});
