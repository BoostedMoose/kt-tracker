import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRef, validatePack, mergePacks, mergeTexts, buildCatalog, overlayTexts, loadData, applyToI18n } from '../../app/src/core/loader.js';
import { createI18n } from '../../app/src/core/i18n.js';

// Fictional fixture data only.
const shipped = () => ({
  id: 'core',
  kind: 'rules',
  version: '1',
  sources: [{ id: 's1', kind: 'official', title: 'Fixture source', url: 'https://example.invalid/s1' }],
  collections: {
    actions: [
      { id: 'dash', src: ['s1'], confidence: 'verified', ap: 1, move: { base: 3 } },
      { id: 'shoot', src: ['s1'], confidence: 'verified', ap: 1, ref: 'procedures:shoot' },
    ],
    procedures: [{ id: 'shoot', src: ['s1'], confidence: 'verified', steps: [{ id: 'a' }] }],
  },
});

test('parseRef: full and pack-relative refs', () => {
  assert.deepEqual(parseRef('core/actions:dash'), { packId: 'core', collection: 'actions', id: 'dash' });
  assert.deepEqual(parseRef('actions:dash', 'core'), { packId: 'core', collection: 'actions', id: 'dash' });
  assert.deepEqual(parseRef('weaponRules:piercing-crits', 'core'), { packId: 'core', collection: 'weaponRules', id: 'piercing-crits' });
  assert.equal(parseRef('actions:dash'), null);
  assert.equal(parseRef('garbage'), null);
});

test('mergePacks: shallow entity merge, import wins, new ids added, inputs untouched', () => {
  const base = shipped();
  const imp = {
    id: 'core',
    version: '2',
    sources: [{ id: 's2', title: 'Update' }],
    collections: {
      actions: [
        { id: 'dash', ap: 2, changed: '2027-01', src: ['s2'] },
        { id: 'new-act', src: ['s2'], confidence: 'uncertain', ap: 0 },
      ],
      markers: [{ id: 'tok', src: ['s2'], confidence: 'verified' }],
    },
  };
  const [core] = mergePacks([base], [imp]);
  const dash = core.collections.actions.find((e) => e.id === 'dash');
  assert.equal(dash.ap, 2);
  assert.deepEqual(dash.move, { base: 3 }, 'untouched fields kept (shallow merge)');
  assert.deepEqual(dash.src, ['s2']);
  assert.equal(dash.confidence, 'verified');
  assert.ok(core.collections.actions.some((e) => e.id === 'new-act'));
  assert.equal(core.collections.markers.length, 1);
  assert.equal(core.overridden, true);
  assert.equal(core.importVersion, '2');
  assert.deepEqual(core.sources.map((s) => s.id).sort(), ['s1', 's2']);
  assert.equal(base.collections.actions[0].ap, 1, 'shipped input not mutated');
});

test('mergePacks: retired hides from lists but still resolves; new pack ids are added', () => {
  const packs = mergePacks(
    [shipped()],
    [
      { id: 'core', collections: { actions: [{ id: 'dash', retired: true }] } },
      { id: 'my-pack', kind: 'mission', sources: [{ id: 'x', title: 'x' }], collections: { missions: [{ id: 'm1', src: ['x'], confidence: 'unverified' }] } },
      { id: 'ov', kind: 'overlay', target: 'core', i18n: { de: {} } },
    ],
  );
  assert.deepEqual(packs.map((p) => p.id), ['core', 'my-pack']);
  const cat = buildCatalog(packs);
  assert.deepEqual(cat.list('core', 'actions').map((e) => e.id), ['shoot']);
  assert.equal(cat.get('core/actions:dash').retired, true);
  assert.equal(cat.list('core', 'actions', { includeRetired: true }).length, 2);
  assert.equal(cat.pack('my-pack').origin, 'imported');
  assert.ok(!cat.entries().some((e) => e.id === 'dash'));
});

test('catalog: resolve, collections, source lookup', () => {
  const cat = buildCatalog(mergePacks([shipped()]));
  const r = cat.resolve('procedures:shoot', 'core');
  assert.equal(r.entity.id, 'shoot');
  assert.equal(r.pack.id, 'core');
  assert.equal(cat.resolve('core/actions:nope'), null);
  assert.deepEqual(cat.collections('core'), ['actions', 'procedures']);
  const s = cat.source('core', 's1#p12');
  assert.equal(s.source.title, 'Fixture source');
  assert.equal(s.locator, 'p12');
});

test('mergeTexts: per-entity shallow merge, steps merged per step', () => {
  const a = { procedures: { shoot: { name: 'A', text: 'T', steps: { x: { name: 'X', text: 'XT' }, y: { name: 'Y' } } } } };
  const b = { procedures: { shoot: { name: 'B', steps: { x: { text: 'XT2' } } }, other: { name: 'O' } } };
  const m = mergeTexts(a, b);
  assert.equal(m.procedures.shoot.name, 'B');
  assert.equal(m.procedures.shoot.text, 'T');
  assert.deepEqual(m.procedures.shoot.steps.x, { name: 'X', text: 'XT2' });
  assert.deepEqual(m.procedures.shoot.steps.y, { name: 'Y' });
  assert.equal(m.procedures.other.name, 'O');
  assert.equal(a.procedures.shoot.name, 'A');
});

test('validatePack: accepts good packs, rejects bad shapes, warns on policy gaps', () => {
  assert.equal(validatePack(shipped()).ok, true);
  assert.equal(validatePack(null).ok, false);
  assert.equal(validatePack([]).ok, false);
  assert.equal(validatePack({ id: 'Bad Id', collections: {} }).ok, false);
  assert.equal(validatePack({ id: 'x' }).ok, false);
  assert.equal(validatePack({ id: 'x', collections: { a: {} } }).ok, false);
  const dup = validatePack({ id: 'x', collections: { a: [{ id: 'q' }, { id: 'q' }] } });
  assert.equal(dup.ok, false);
  assert.equal(dup.errors[0].key, 'import.err.duplicate');
  const warn = validatePack({ id: 'x', sources: [{ id: 's' }], collections: { a: [{ id: 'q', confidence: 'maybe', src: ['zzz'] }] } });
  assert.equal(warn.ok, true);
  assert.deepEqual(warn.warnings.map((w) => w.key).sort(), ['import.warn.confidence', 'import.warn.unknownSource']);
  assert.equal(validatePack({ id: 'ov', kind: 'overlay', target: 'core', i18n: { de: { actions: {} } } }).ok, true);
  assert.equal(validatePack({ id: 'ov', kind: 'overlay', i18n: {} }).ok, false);
});

test('overlayTexts: groups overlay texts by locale and target pack', () => {
  const o = overlayTexts([{ id: 'ov', kind: 'overlay', target: 'core', i18n: { de: { actions: { dash: { text: 'X' } } } } }, { id: 'nope', kind: 'rules' }]);
  assert.deepEqual(o, { de: { core: { actions: { dash: { text: 'X' } } } } });
});

test('loadData: fetches manifest/packs/i18n, merges imports and inline texts, feeds i18n', async () => {
  const files = {
    'manifest.json': { schema: 1, defaultLocale: 'de', locales: ['de', 'en'], packs: ['core'] },
    'packs/core.json': shipped(),
    'i18n/de/ui.json': { hi: 'Hallo' },
    'i18n/de/core.json': { actions: { dash: { name: 'Sprinten' }, shoot: { name: 'Schießen' } } },
    'i18n/en/ui.json': { hi: 'Hi' },
  };
  const fetched = [];
  const fetchJson = async (p) => {
    fetched.push(p);
    if (!(p in files)) throw new Error('404 ' + p);
    return structuredClone(files[p]);
  };
  const imported = [{ id: 'extra', kind: 'mission', sources: [{ id: 'x', title: 'x' }], collections: { missions: [{ id: 'm1', src: ['x'], confidence: 'verified' }] }, i18n: { de: { missions: { m1: { name: 'Mission Eins' } } } } }];
  const overlays = [{ id: 'mine', kind: 'overlay', target: 'core', i18n: { de: { actions: { dash: { text: 'Mein Text' } } } } }];
  const data = await loadData({ fetchJson, imported, overlays });
  assert.deepEqual(Object.keys(data.texts), ['de']);
  assert.ok(!fetched.includes('i18n/de/extra.json'), 'imported packs only use inline texts');
  await data.loadLocale('en');
  assert.ok(fetched.includes('i18n/en/core.json'));
  const i = createI18n({ defaultLocale: 'de', locale: 'en' });
  applyToI18n(i, data);
  assert.equal(i.t('hi'), 'Hi');
  assert.equal(i.text('core', 'actions', 'dash'), 'Sprinten', 'missing en core text falls back to de');
  assert.equal(i.text('extra', 'missions', 'm1'), 'Mission Eins');
  assert.equal(i.textInfo('core', 'actions', 'dash', 'text').overlay, true);
  assert.equal(data.catalog.resolve('extra/missions:m1').pack.origin, 'imported');
});

test('loadData: startLocale is the language before the user picks one, defaultLocale stays the fallback', async () => {
  const files = {
    'packs/core.json': shipped(),
    'i18n/de/ui.json': { hi: 'Hallo' },
    'i18n/en/ui.json': { hi: 'Hi' },
  };
  const load = (manifest, opts = {}) => loadData({ ...opts, fetchJson: async (p) => {
    if (p === 'manifest.json') return manifest;
    if (!(p in files)) throw new Error('404 ' + p);
    return structuredClone(files[p]);
  } });
  const base = { schema: 1, defaultLocale: 'de', locales: ['de', 'en'], packs: ['core'] };
  const en = await load({ ...base, startLocale: 'en' });
  assert.equal(en.startLocale, 'en');
  assert.equal(en.defaultLocale, 'de');
  assert.deepEqual(Object.keys(en.texts).sort(), ['de', 'en'], 'start and fallback locale are both loaded');
  assert.equal((await load(base)).startLocale, 'de', 'without startLocale the default locale starts');
  assert.equal((await load({ ...base, startLocale: 'fr' })).startLocale, 'de', 'an unlisted startLocale is ignored');
  const picked = await load({ ...base, startLocale: 'en' }, { locales: ['de'] });
  assert.deepEqual(Object.keys(picked.texts), ['de'], 'a stored choice does not load the start locale');
});
