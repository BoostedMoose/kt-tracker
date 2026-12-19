// Map generator sight classes: Light / Heavy terrain, cover, obscured, Vantage (core/concepts:cover,
// core/concepts:obscured, core/terrain:vantage, core/terrain:exposed as paraphrased in the core pack).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPOSURE, ACCURATE, climbCost, sightModel, sightClass, vantages, hasTraits, evaluate, normalizeConfig, generate, assessMetrics, visibleFrom, vantageView, MDF_SET, TERRAIN_SETS, layoutToMap,
} from '../../app/src/engine/mapgen.js';
import { LAYOUTS } from '../../app/src/engine/mapgen-layouts.js';

const R = 0.63; // base radius used by the model: "within 1 inch of the base" = 1.63 from the centre
const wall = (x1, y1, x2, y2, extra = {}) => ({ type: 'w', walls: [[x1, y1, x2, y2]], footprint: null, blocksLos: true, solid: false, traits: ['heavy'], ...extra });
const rect = (x1, y1, x2, y2, extra = {}) => ({ type: 'r', walls: [], footprint: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], blocksLos: true, solid: false, ...extra });
const cls = (pieces, a, b, from, high) => sightClass(sightModel(pieces, R), a[0], a[1], b[0], b[1], from, high);

describe('sight classes', () => {
  test('a blocking wall between two operatives blocks the line; nothing in between is open', () => {
    assert.equal(cls([wall(10, 0, 10, 10)], [0, 5], [20, 5]), EXPOSURE.blocked);
    assert.equal(cls([wall(10, 6, 10, 10)], [0, 2], [20, 2]), EXPOSURE.open);
  });

  test('Light terrain: cover only when it is intervening within 1" of the target, never obscured', () => {
    const barricade = rect(17, 4, 18, 6, { traits: ['light'] });
    assert.equal(cls([barricade], [0, 5], [19, 5]), EXPOSURE.cover); // 1" behind it
    assert.equal(cls([barricade], [19, 5], [0, 5]), EXPOSURE.open); // the other way: far from that target
    const far = rect(9, 4, 10, 6, { traits: ['light'] });
    assert.equal(cls([far], [0, 5], [19, 5]), EXPOSURE.open); // Light terrain in the open does nothing
  });

  test('Heavy terrain that does not block: obscured when more than 1" from both, cover next to the target', () => {
    const pylon = rect(9, 4, 11, 6, { traits: ['heavy'] });
    assert.equal(cls([pylon], [0, 5], [20, 5]), EXPOSURE.obscured);
    assert.equal(cls([pylon], [0, 5], [12, 5]), EXPOSURE.cover); // target 1" behind it
    // only the part within 1" of an operative is ignored: a thin piece next to the shooter does not obscure, a deep one does
    assert.equal(cls([rect(9, 4, 9.5, 6, { traits: ['heavy'] })], [8, 5], [20, 5]), EXPOSURE.open);
    assert.equal(cls([pylon], [8, 5], [20, 5]), EXPOSURE.obscured);
    assert.equal(cls([rect(9, 4, 11, 6, { traits: ['obscuring'] })], [0, 5], [20, 5]), EXPOSURE.obscured);
  });

  test('never in cover within 2" of the shooter; Exposed terrain is never intervening', () => {
    const barricade = rect(17, 4, 18, 6, { traits: ['light'] });
    assert.equal(cls([barricade], [16, 5], [19, 5]), EXPOSURE.open); // 3" centre to centre = 1.74" base to base
    assert.equal(cls([rect(9, 4, 11, 6, { traits: ['exposed', 'heavy'] })], [0, 5], [20, 5]), EXPOSURE.open);
  });

  test('a base partly behind the end of a blocking wall is in cover', () => {
    const w = wall(10, 5.3, 10, 12);
    assert.equal(cls([w], [0, 5], [11, 5]), EXPOSURE.cover); // line passes 0.3" from the wall end, target 1" behind
    assert.equal(cls([w], [0, 3], [11, 3]), EXPOSURE.open); // 2.3" clear of the wall end
  });

  test('from a Vantage point Light terrain gives no cover, Heavy still does, the own feature is ignored', () => {
    const light = rect(17, 4, 18, 6, { traits: ['light'] });
    const heavy = rect(17, 4, 18, 6, { traits: ['heavy'] });
    assert.equal(cls([light], [0, 5], [19, 5], -1, true), EXPOSURE.open);
    assert.equal(cls([heavy], [0, 5], [19, 5], -1, true), EXPOSURE.cover * ACCURATE[1]); // cover stays, Accurate 1 applies
    const tower = rect(0, 3, 4, 7, { solid: true, walkable: true, traits: ['heavy', 'vantage'] });
    assert.equal(cls([tower], [2, 5], [20, 5]), EXPOSURE.blocked); // from inside on the ground: its own walls
    assert.equal(cls([tower], [2, 5], [20, 5], 0, true), EXPOSURE.open); // from its upper level
  });

  test('vantages: the upper polygon, else the footprint of a piece with the Vantage trait; not Insignificant pads', () => {
    const a = rect(0, 0, 4, 4, { traits: ['heavy', 'vantage'] });
    const b = rect(10, 0, 14, 4, { traits: ['heavy'], upper: [[10, 0], [12, 0], [12, 2], [10, 2]] });
    const pad = rect(20, 0, 22, 2, { traits: ['vantage', 'insignificant', 'exposed'] });
    const v = vantages([a, b, pad, rect(5, 5, 6, 6, { traits: ['light'] })]);
    assert.deepEqual(v.map((x) => x.i), [0, 1]);
    assert.equal(v[1].poly.length, 4);
    assert.ok(v.every((x) => x.pts.length >= 1));
  });
});

describe('trait-aware metrics', () => {
  test('MDF: the low small T is Light and does not block sight, L and large T are Heavy and block', () => {
    const by = Object.fromEntries(MDF_SET.pieces.map((p) => [p.id, p]));
    assert.deepEqual([by.L.traits, by.T.traits, by.t.traits], [['heavy'], ['heavy'], ['light']]);
    assert.equal(by.t.blocksLos, false);
    assert.ok(by.L.blocksLos && by.T.blocksLos);
    const m = generate(normalizeConfig({ candidates: 30 }), 5);
    assert.ok(hasTraits(m.pieces));
    assert.ok(m.metrics.objExp && m.metrics.vantage.n === 0);
  });

  test('a one-sided Vantage point shows up as an unfair vantage rating', () => {
    const cfg = normalizeConfig({});
    const Z = { A: [0, 0, 30, 4], B: [0, 18, 30, 22] };
    // a tower next to zone A that A reaches first; cover walls protect zone B from the ground only
    const tower = rect(13, 5, 17, 8, { solid: true, walkable: true, traits: ['heavy', 'vantage'], doors: [] });
    tower.doors = [[14, 5, 16, 5]];
    const m = evaluate(cfg, Z, [[15, 11]], [tower]);
    assert.equal(m.vantage.n, 1);
    assert.ok(m.vantage.b > 0.5, 'zone B is overlooked from the tower');
    assert.equal(m.vantage.a, 0, 'B cannot take a Vantage point first');
    const row = assessMetrics(m).find((r) => r.id === 'vantage');
    assert.equal(row.ok, false);
  });

  test('every shipped set with traits generates a map with exposure ratings; overlays carry exposure levels', () => {
    for (const set of TERRAIN_SETS) {
      const m = generate(normalizeConfig({ terrain: set, candidates: 40 }), 11);
      assert.ok(m, set.id);
      assert.ok(m.metrics.objExp, set.id);
      const cells = visibleFrom(m, 'A');
      assert.ok(cells.length > 0 && cells.every((c) => c.length === 3 && c[2] > 0 && c[2] <= 1), set.id);
      const v = vantageView(m);
      assert.equal(v.areas.length, m.metrics.vantage.n, set.id);
    }
  });

  test('official layouts get vantage and marker-fire ratings', () => {
    for (const l of LAYOUTS) {
      const m = layoutToMap(l, TERRAIN_SETS.find((s) => s.id === l.set));
      const ids = assessMetrics(m.metrics).map((r) => r.id);
      assert.ok(ids.includes('objExp'), l.id);
      for (const v of [m.metrics.vantage.a, m.metrics.vantage.b, m.metrics.objExp.a, m.metrics.objExp.b]) assert.ok(v >= 0 && v <= 1, l.id);
    }
  });
});

describe('heights: seeing over terrain, Accurate bands, climbing (core/terrain:vantage, core/movement:climb, :drop)', () => {
  test('a shooter high enough sees over a blocking piece of known height; unknown heights always block', () => {
    const low = wall(10, 0, 10, 10, { h: 2 });
    assert.equal(cls([low], [0, 5], [20, 5]), EXPOSURE.blocked); // from the floor
    // from 6": line height at the wall (half way) = 6 × 0.5 + 0.5 × 0.5 = 3.25 > 2
    assert.equal(cls([low], [0, 5], [20, 5], -1, 6), Math.min(1, EXPOSURE.open * ACCURATE[2]));
    assert.equal(cls([wall(10, 0, 10, 10, { h: 4 })], [0, 5], [20, 5], -1, 6), EXPOSURE.blocked); // 3.25 < 4
    assert.equal(cls([wall(10, 0, 10, 10)], [0, 5], [20, 5], -1, 6), EXPOSURE.blocked); // height unknown
  });

  test('Accurate bands raise the exposure of covered targets: 2" = Accurate 1, 4" = Accurate 2', () => {
    const heavy = rect(17, 4, 18, 6, { traits: ['heavy'] });
    const e0 = cls([heavy], [0, 5], [19, 5]);
    assert.equal(e0, EXPOSURE.cover);
    assert.equal(cls([heavy], [0, 5], [19, 5], -1, 2), EXPOSURE.cover * ACCURATE[1]);
    assert.equal(cls([heavy], [0, 5], [19, 5], -1, 4), EXPOSURE.cover * ACCURATE[2]);
    assert.equal(cls([heavy], [0, 5], [19, 5], -1, 1.5), EXPOSURE.cover); // below 2": no Vantage effect
    assert.equal(cls([heavy], [0, 5], [19, 5], -1, true), EXPOSURE.cover * ACCURATE[1]); // unknown height counts as 2"
  });

  test('vantage height: highest level, 2" when the piece gives none', () => {
    const v = vantages([rect(0, 0, 4, 4, { traits: ['vantage'], levels: [2.5, 5] }), rect(10, 0, 14, 4, { traits: ['vantage'] })]);
    assert.deepEqual(v.map((x) => [x.h, x.assumed]), [[5, false], [2, true]]);
  });

  test('climb cost of walls: Insignificant 0, known height up to 3" = up (min 2") + drop beyond 2", else impassable', () => {
    assert.equal(climbCost({ traits: ['insignificant'], walls: [] }), 0);
    assert.equal(climbCost({ traits: ['light'], h: 1 }), 2);
    assert.equal(climbCost({ traits: ['heavy'], h: 3 }), 4); // 3 up + 1 of the drop
    assert.equal(climbCost({ traits: ['heavy'], h: 5 }), Infinity);
    assert.equal(climbCost({ traits: ['light'], blocksLos: false }), 2); // low Light wall, height not given
    assert.equal(climbCost({ traits: ['heavy'], blocksLos: true }), Infinity);
    assert.equal(climbCost({ blocksLos: true }), Infinity); // no traits: a plain wall
  });

  test('a low wall across the board is crossed at its climb cost; a tall one cuts the board', () => {
    const cfg = normalizeConfig({});
    const Z = { A: [0, 0, 30, 4], B: [0, 18, 30, 22] };
    const across = (extra) => ({ type: 'w', walls: [[0, 11, 30, 11]], footprint: null, solid: false, ...extra });
    const open = evaluate(cfg, Z, [[15, 15]], [across({ blocksLos: false, traits: ['exposed', 'insignificant'] })]);
    const low = evaluate(cfg, Z, [[15, 15]], [across({ blocksLos: false, traits: ['light'] })]);
    const tall = evaluate(cfg, Z, [[15, 15]], [across({ blocksLos: true, traits: ['heavy'] })]);
    assert.ok(open.oA[0] < 1e8 && low.oA[0] < 1e8);
    assert.ok(Math.abs(low.oA[0] - open.oA[0] - 2) < 0.6, `climbing adds about 2": ${open.oA[0]} → ${low.oA[0]}`);
    assert.ok(tall.oA[0] > 1e8, 'no way past a tall wall');
    assert.equal(low.oB[0], open.oB[0]); // B does not have to cross
  });

  test('reaching a Vantage level costs its height on top of the walk', () => {
    const cfg = normalizeConfig({});
    const Z = { A: [0, 0, 30, 4], B: [0, 18, 30, 22] };
    // tower in the middle: equally far for both, so both can take it and each zone is overlooked
    const tower = (levels) => rect(13, 9.5, 17, 12.5, { solid: false, blocksLos: false, traits: ['heavy', 'vantage'], ...(levels ? { levels } : {}) });
    const a = evaluate(cfg, Z, [[5, 11]], [tower()]);
    const b = evaluate(cfg, Z, [[5, 11]], [tower([5])]);
    assert.equal(a.vantage.assumed, true);
    assert.equal(b.vantage.assumed, false);
    assert.ok(a.vantage.a > 0 && Math.abs(a.vantage.a - a.vantage.b) < 0.05);
    assert.ok(b.vantage.a >= a.vantage.a, 'a higher level is at least as dangerous (Accurate 2)');
  });
});

describe('climbing tall walls is the players\' choice', () => {
  test('MDF: L and large T are 3" high and not climbed by default; the option makes them climbable at 4"', () => {
    const cfg = normalizeConfig({});
    assert.equal(cfg.climbWalls, false);
    assert.equal(normalizeConfig({ climbWalls: true }).climbWalls, true);
    assert.equal(normalizeConfig({ terrain: TERRAIN_SETS[1] }).climbWalls, true); // rules as written elsewhere
    const L = { traits: ['heavy'], blocksLos: true, h: 3 };
    assert.equal(climbCost(L, false), Infinity);
    assert.equal(climbCost(L, true), 4);
    assert.equal(climbCost({ traits: ['light'], blocksLos: false, h: 1.5 }, false), 2); // the low small T stays climbable
  });
});
