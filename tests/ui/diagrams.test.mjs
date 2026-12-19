// Rule diagrams (DOM-free parts): scene data, geometry claims, texts, rendering, and the tappable-term matcher.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENES, scenesFor, sceneById } from '../../app/src/ui/diagrams/scenes.js';
import { renderScene, runCheck, edgeDist, radiusOf, closestOnTerrain, dist, fanCrossing, roundedLength, atStep, LEGEND_ORDER, legendSwatch } from '../../app/src/ui/diagrams/render.js';
import { buildTermIndex, findTerms } from '../../app/src/ui/diagrams/terms.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = path.join(ROOT, 'app', 'data');
const json = (...p) => JSON.parse(fs.readFileSync(path.join(DATA, ...p), 'utf8'));
const manifest = json('manifest.json');
const packs = Object.fromEntries(manifest.packs.map((id) => [id, json('packs', `${id}.json`)]));
const entity = (ref) => {
  const m = /^([^/]+)\/([^:]+):(.+)$/.exec(ref);
  return m ? packs[m[1]]?.collections?.[m[2]]?.find((e) => e.id === m[3]) : undefined;
};
const ui = Object.fromEntries(['de', 'en'].map((loc) => [loc, Object.assign({}, ...manifest.ui.map((f) => (fs.existsSync(path.join(DATA, 'i18n', loc, `${f}.json`)) ? json('i18n', loc, `${f}.json`) : {})))]));
const get = (o, k) => k.split('.').reduce((a, p) => (a && typeof a === 'object' ? a[p] : undefined), o);
const tFor = (loc) => (k, params) => {
  const v = get(ui[loc], k);
  if (typeof v !== 'string') throw new Error(`${loc}: missing ui string ${k}`);
  return v.replace(/\{(\w+)\}/g, (m, p) => (params?.[p] ?? m));
};
const ELEMENTS = new Set(['op', 'terrain', 'zone', 'marker', 'ring', 'sight', 'move', 'measure', 'level', 'pin', 'text', 'die', 'link']);
const stepsOf = (s) => Array.from({ length: s.steps || 1 }, (_, i) => i + 1);
const visible = (e, st) => !e.s || e.s.includes(st);

describe('diagram scenes: data', () => {
  test('ids are unique and there is a solid first set', () => {
    const ids = SCENES.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(SCENES.length >= 12, `only ${SCENES.length} scenes`);
  });

  test('every scene cites rule refs that exist in the shipped packs', () => {
    for (const s of SCENES) {
      assert.ok(Array.isArray(s.refs) && s.refs.length, `${s.id}: refs`);
      for (const ref of s.refs) assert.ok(entity(ref), `${s.id}: unknown ref ${ref}`);
    }
  });

  test('elements are known, ids unique, and every reference points to an element', () => {
    for (const s of SCENES) {
      assert.ok(s.w > 0 && s.h > 0, `${s.id}: size`);
      const ids = s.els.filter((e) => e.id).map((e) => e.id);
      assert.equal(new Set(ids).size, ids.length, `${s.id}: duplicate element id`);
      const has = (id) => ids.includes(id);
      for (const e of s.els) {
        assert.ok(ELEMENTS.has(e.t), `${s.id}: unknown element ${e.t}`);
        if (e.s) for (const st of e.s) assert.ok(st >= 1 && st <= (s.steps || 1), `${s.id}: step ${st} out of range`);
        for (const k of ['from', 'to', 'around', 'blockedBy']) if (typeof e[k] === 'string') assert.ok(has(e[k]), `${s.id}: ${e.t}.${k} → ${e[k]}`);
        if (e.t === 'pin' && typeof e.at === 'string') assert.ok(has(e.at), `${s.id}: pin at ${e.at}`);
        if (e.t === 'op') assert.ok(['a', 'b'].includes(e.p), `${s.id}: ${e.id} player`);
        if (e.t === 'terrain') assert.ok(['light', 'heavy', 'solid', 'vantage', 'exposed'].includes(e.kind), `${s.id}: terrain kind ${e.kind}`);
      }
      // numbered points ↔ pins
      const pins = s.els.filter((e) => e.t === 'pin').map((e) => e.n).sort((a, b) => a - b);
      assert.deepEqual([...new Set(pins)], Array.from({ length: s.points || 0 }, (_, i) => i + 1), `${s.id}: pins must be 1..points`);
    }
  });

  test('geometry claims hold (a moved token can never contradict its caption)', () => {
    for (const s of SCENES) for (const c of s.checks || []) assert.equal(runCheck(s, c), true, `${s.id}: ${JSON.stringify(c)}`);
  });

  test('top view: bases do not overlap each other or terrain and stay on the board', () => {
    for (const s of SCENES.filter((x) => !x.view || x.view === 'top')) {
      for (const st of stepsOf(s)) {
        const tokens = s.els.filter((e) => (e.t === 'op' || e.t === 'marker') && visible(e, st));
        const terrain = s.els.filter((e) => e.t === 'terrain' && visible(e, st));
        for (let i = 0; i < tokens.length; i++) {
          const a = tokens[i];
          const r = radiusOf(a);
          assert.ok(a.x - r >= 0 && a.y - r >= 0 && a.x + r <= s.w && a.y + r <= s.h, `${s.id}/${st}: ${a.id} off the board`);
          for (const b of tokens.slice(i + 1)) assert.ok(edgeDist(a, b) > 0.04, `${s.id}/${st}: ${a.id} overlaps ${b.id}`);
          for (const tr of terrain) assert.ok(dist([a.x, a.y], closestOnTerrain([a.x, a.y], tr)) - r > 0.05, `${s.id}/${st}: ${a.id} overlaps ${tr.id}`);
        }
      }
    }
  });

  test('scenesFor / sceneById', () => {
    assert.ok(scenesFor('core/concepts:cover').some((s) => s.id === 'cover'));
    assert.deepEqual(scenesFor('core/concepts:nope'), []);
    assert.equal(sceneById('cover').id, 'cover');
    assert.equal(sceneById('nope'), null);
  });
});

describe('diagram scenes: texts and rendering', () => {
  for (const loc of ['de', 'en']) {
    test(`${loc}: every scene has title, caption, alt, points, step captions and labels`, () => {
      const t = tFor(loc);
      for (const s of SCENES) {
        for (const k of ['title', 'caption', 'alt']) t(`help.scenes.${s.id}.${k}`);
        for (let n = 1; n <= (s.points || 0); n++) t(`help.scenes.${s.id}.points.${n}`);
        if ((s.steps || 1) > 1) for (const st of stepsOf(s)) t(`help.scenes.${s.id}.steps.${st}`);
        const labels = [
          ...s.els.filter((e) => e.t === 'text').map((e) => e.k),
          ...s.els.filter((e) => e.t === 'measure' && e.label).map((e) => e.label),
          ...s.els.filter((e) => e.t === 'move').flatMap((e) => e.path.map((p) => p[2]).filter((l) => l && l !== 'auto')),
        ];
        for (const k of labels) t(k.startsWith('@') ? `help.common.${k.slice(1)}` : `help.scenes.${s.id}.l.${k}`);
      }
    });

    test(`${loc}: every step renders a titled SVG without NaN/undefined, legend keys have texts`, () => {
      const t = tFor(loc);
      for (const s of SCENES) {
        for (const step of stepsOf(s)) {
          const { svg, legend } = renderScene(s, { step, t, dist: (n) => t('units.inch', { n }), title: t(`help.scenes.${s.id}.alt`) });
          assert.match(svg, /^<svg [^>]*role="img"/, s.id);
          assert.match(svg, /<title id="[^"]+">[^<]+<\/title>/, `${s.id}: title`);
          assert.doesNotMatch(svg, /NaN|undefined|\[object/, `${s.id}/${step}`);
          for (const k of legend) t(`help.legend.${k}`);
        }
      }
    });
  }

  test('legend swatches render for every legend key', () => {
    for (const k of LEGEND_ORDER) assert.doesNotMatch(legendSwatch(k), /NaN|undefined/, k);
  });

  test('pattern ids are unique per rendered SVG', () => {
    const a = renderScene(sceneById('cover'), { step: 1, idPrefix: 'x1' }).svg;
    const b = renderScene(sceneById('cover'), { step: 2, idPrefix: 'x1' }).svg;
    const ids = (s) => [...s.matchAll(/<pattern id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(ids(a).filter((i) => ids(b).includes(i)).length, 0);
  });

  test('scenes resting on non-verified rules are flagged through their refs', () => {
    // the view shows the "unbestätigt" badge for any ref that is not verified; the data must make that possible
    for (const s of SCENES) for (const ref of s.refs) assert.ok(['verified', 'uncertain', 'unverified'].includes(entity(ref).confidence), ref);
  });
});

describe('diagram geometry helpers', () => {
  test('edge distance is base to base (core/concepts:distances)', () => {
    const a = { t: 'op', x: 0, y: 0, base: 25.4 };
    const b = { t: 'op', x: 3, y: 0, base: 25.4 };
    assert.ok(Math.abs(edgeDist(a, b) - 2) < 1e-9);
    assert.equal(radiusOf({ t: 'marker', kind: 'objective' }), 40 / 25.4 / 2);
  });
  test('each increment is rounded up separately (core/movement:increments)', () => {
    assert.equal(roundedLength([[0, 0], [0, 0.5], [2.75, 0.5]]), 4);
    assert.equal(roundedLength([[0, 0], [3, 0]]), 3);
  });
  test('targeting-line fan: none / some / all', () => {
    const a = { t: 'op', x: 0, y: 0 };
    const b = { t: 'op', x: 8, y: 0, base: 40 };
    assert.equal(fanCrossing(a, b, { rect: [3, -2, 0.3, 4] }), 'all');
    assert.equal(fanCrossing(a, b, { rect: [6, 0.1, 0.3, 3] }), 'some');
    assert.equal(fanCrossing(a, b, { rect: [4, 2, 0.3, 1] }), 'none');
  });
  test('atStep picks the latest value at or before the step', () => {
    assert.equal(atStep({ 2: 'x', 4: 'y' }, 1), undefined);
    assert.equal(atStep({ 2: 'x', 4: 'y' }, 3), 'x');
    assert.equal(atStep({ 2: 'x', 4: 'y' }, 4), 'y');
    assert.equal(atStep('z', 9), 'z');
  });
});

describe('tappable terms', () => {
  const entries = [
    { packId: 'core', collection: 'glossary', id: 'cover', entity: { ref: 'core/concepts:cover' } },
    { packId: 'core', collection: 'glossary', id: 'cover-save', entity: { ref: 'core/concepts:cover' } },
    { packId: 'core', collection: 'glossary', id: 'valid-target', entity: { ref: 'core/concepts:valid-target' } },
    { packId: 'core', collection: 'glossary', id: 'injured', entity: { ref: 'core/concepts:injured' } },
    { packId: 'core', collection: 'glossary', id: 'operative', entity: {} },
    { packId: 'core', collection: 'glossary', id: 'primary-target', entity: {} },
    { packId: 'core', collection: 'glossary', id: 'wr-accurate', entity: { ref: 'core/weaponRules:accurate' } },
    { packId: 'core', collection: 'concepts', id: 'cover', entity: {} },
    { packId: 'core', collection: 'concepts', id: 'valid-target', entity: {} },
    { packId: 'core', collection: 'concepts', id: 'injured', entity: {} },
  ];
  const names = { cover: 'Deckung', 'cover-save': 'Deckungsschutz', 'valid-target': 'gültiges Ziel', injured: 'verletzt', operative: 'Kämpfer', 'primary-target': 'Primärziel', 'wr-accurate': 'Akkurat x' };
  const idx = buildTermIndex(entries, (e) => names[e.id], (ref) => {
    const m = /^([^/]+)\/([^:]+):(.+)$/.exec(ref);
    return { packId: m[1], collection: m[2], id: m[3] };
  });
  const find = (s, o) => findTerms(s, idx, o).map((m) => [m.term, m.target]);

  test('whole words only, longest match first', () => {
    assert.deepEqual(find('Der Deckungsschutz zählt.'), [['Deckungsschutz', 'core/concepts:cover']]);
    assert.deepEqual(find('Er ist in Deckung.'), [['Deckung', 'core/concepts:cover']]);
    assert.deepEqual(find('Ein Verletzt-Marker'), []);
    assert.deepEqual(find('Ein gültiges Ziel'), [['gültiges Ziel', 'core/concepts:valid-target']]);
  });
  test('each target only once per text; case-insensitive', () => {
    assert.deepEqual(find('Deckung und noch einmal Deckungsschutz'), [['Deckung', 'core/concepts:cover']]);
    assert.deepEqual(find('Verletzt: der Kämpfer ist verletzt'), [['Verletzt', 'core/concepts:injured']]);
  });
  test('excluded targets and generic terms are not linked; no-ref glossary terms open their own entry', () => {
    assert.deepEqual(find('Deckung', { exclude: new Set(['core/concepts:cover']) }), []);
    assert.deepEqual(find('Der Kämpfer'), []);
    assert.deepEqual(find('das Primärziel'), [['Primärziel', 'core/glossary:primary-target']]);
  });
  test('weapon rules written "Akkurat x" are found as "Akkurat 1"', () => {
    assert.deepEqual(find('erhalten Akkurat 1'), [['Akkurat', 'core/weaponRules:accurate']]);
  });
  test('a shared `used` set spans several text nodes of one block', () => {
    const used = new Set();
    assert.equal(findTerms('Deckung', idx, { used }).length, 1);
    assert.equal(findTerms('wieder Deckung', idx, { used }).length, 0);
  });
  test('real German glossary builds an index that finds core terms', () => {
    const core = packs.core;
    const de = json('i18n', 'de', 'core.json');
    const all = Object.entries(core.collections).flatMap(([collection, list]) => list.map((entity) => ({ packId: 'core', collection, id: entity.id, entity })));
    const real = buildTermIndex(all, (e) => de[e.collection]?.[e.id]?.name, (ref, pid) => {
      const m = /^(?:([^/]+)\/)?([^:]+):(.+)$/.exec(ref);
      const packId = m[1] || pid;
      return packs[packId]?.collections?.[m[2]]?.some((x) => x.id === m[3]) ? { packId, collection: m[2], id: m[3] } : null;
    });
    const hits = findTerms('Ziel mit Defensivbefehl: gültig, wenn es sichtbar und nicht in Deckung ist.', real).map((m) => m.target);
    assert.ok(hits.includes('core/orders:conceal'), hits.join());
    assert.ok(hits.includes('core/concepts:visible'), hits.join());
    assert.ok(hits.includes('core/concepts:cover'), hits.join());
  });
});
