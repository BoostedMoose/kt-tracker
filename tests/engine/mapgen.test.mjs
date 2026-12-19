import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  generate, createSearch, normalizeConfig, assessMetrics, visibleFrom, fireLanes, pieceGeometry, pieceDirections,
  segDist, ptSeg, pointInPoly, dropZones, droppedBySymmetry, rng, MDF_SET, TERRAIN_SETS, SHAPES, MARKER,
} from '../../app/src/engine/mapgen.js';

// Few candidates keep the suite fast; generation is deterministic either way.
const cfg = (over = {}) => normalizeConfig({ candidates: 40, ...over });
const outline = (p) => (p.footprint ? p.walls.concat(p.footprint.map((q, i, a) => [q[0], q[1], a[(i + 1) % a.length][0], a[(i + 1) % a.length][1]])) : p.walls);
const pts = (p) => p.walls.flatMap((s) => [[s[0], s[1]], [s[2], s[3]]]).concat(p.footprint || []);
const minDist = (p, q) => Math.min(...outline(p).flatMap((s) => outline(q).map((t) => segDist(s, t))));

describe('mapgen: config', () => {
  test('normalizeConfig fills defaults, clamps and is idempotent', () => {
    const c = normalizeConfig({ deploy: 'nope', objectives: 4, candidates: -5, gap: 'x' });
    assert.equal(c.deploy, 'long');
    assert.equal(c.objectives, 3);
    assert.equal(c.candidates, 1);
    assert.equal(c.gap, 2);
    assert.equal(c.terrain.id, 'mdf-walls');
    assert.deepEqual(normalizeConfig(c), c);
    assert.doesNotThrow(() => JSON.stringify(c));
  });

  test('the MDF set ships with the artifact measures', () => {
    assert.equal(TERRAIN_SETS[0], MDF_SET);
    const by = Object.fromEntries(MDF_SET.pieces.map((p) => [p.id, p]));
    assert.deepEqual([by.L.count, by.L.params], [2, { a: 5.5, b: 4.5 }]);
    assert.deepEqual([by.T.count, by.T.params], [4, { m: 5.5, c: 2.5, e: 1.3 }]);
    assert.deepEqual([by.t.count, by.t.params], [4, { m: 3.5, c: 2.2, e: 0 }]);
  });

  test('shape builders: L corner at the anchor, T crossing at the anchor, rect footprint centred', () => {
    assert.deepEqual(pieceGeometry({ shape: 'L', params: { a: 5, b: 3 } }).walls, [[0, 0, 5, 0], [0, 0, 0, 3]]);
    assert.deepEqual(pieceGeometry({ shape: 'T', params: { m: 5, c: 2, e: 1 } }).walls, [[-1, 0, 4, 0], [0, -1, 0, 1]]);
    const r = pieceGeometry({ shape: 'rect', params: { w: 4, d: 2 } });
    assert.deepEqual(r.walls, []);
    assert.deepEqual(r.footprint, [[-2, -1], [2, -1], [2, 1], [-2, 1]]);
    for (const k of Object.keys(SHAPES)) assert.equal(typeof SHAPES[k].build, 'function');
  });

  test('drop zones per deployment', () => {
    assert.deepEqual(dropZones(cfg()), { A: [0, 0, 30, 4], B: [0, 18, 30, 22] });
    assert.deepEqual(dropZones(cfg({ deploy: 'short', depth: 6 })), { A: [0, 0, 6, 22], B: [24, 0, 30, 22] });
    assert.deepEqual(dropZones(cfg({ deploy: 'corner' })), { A: [0, 0, 12, 8], B: [18, 14, 30, 22] });
  });

  test('geometry helpers', () => {
    assert.equal(ptSeg(0, 1, [-1, 0, 1, 0]), 1);
    assert.equal(segDist([0, -1, 0, 1], [-1, 0, 1, 0]), 0);
    assert.ok(pointInPoly(0, 0, [[-1, -1], [1, -1], [1, 1], [-1, 1]]));
    assert.ok(!pointInPoly(2, 0, [[-1, -1], [1, -1], [1, 1], [-1, 1]]));
    const a = rng(5);
    const b = rng(5);
    for (let i = 0; i < 5; i++) assert.equal(a(), b());
  });
});

describe('mapgen: generate', () => {
  test('is deterministic for a seed and independent of the chunk size', () => {
    const c = cfg();
    const m1 = generate(c, 4242);
    const m2 = generate(c, 4242);
    assert.ok(m1);
    assert.deepEqual(m1, m2);
    const s = createSearch(c, 4242);
    while (!s.run(7));
    assert.deepEqual(s.result(), m1);
    assert.deepEqual(JSON.parse(JSON.stringify(m1)), m1, 'result is JSON-serializable');
    const other = generate(c, 4243);
    assert.notDeepEqual(other.pieces, m1.pieces);
  });

  test('places every piece inside the board edge distance and at least gap apart', () => {
    for (const seed of [1, 99, 31337]) {
      const c = cfg();
      const m = generate(c, seed);
      assert.ok(m, `seed ${seed}`);
      assert.equal(m.pieces.length, 10);
      for (const p of m.pieces) {
        for (const [x, y] of pts(p)) {
          assert.ok(x >= c.edge - 1e-6 && x <= 30 - c.edge + 1e-6, `x ${x}`);
          assert.ok(y >= c.edge - 1e-6 && y <= 22 - c.edge + 1e-6, `y ${y}`);
        }
        for (const o of m.objectives) assert.ok(Math.min(...outline(p).map((s) => ptSeg(o[0], o[1], s))) >= c.objClear - 1e-9);
      }
      for (let i = 0; i < m.pieces.length; i++) for (let j = i + 1; j < m.pieces.length; j++) assert.ok(minDist(m.pieces[i], m.pieces[j]) >= c.gap - 1e-9);
    }
  });

  test('point symmetry: every piece has a partner rotated by 180° about the centre', () => {
    const m = generate(cfg({ symmetric: true }), 777);
    assert.ok(m);
    for (const p of m.pieces) {
      const q = m.pieces.find((o) => o !== p && o.type === p.type && Math.abs(o.x - (30 - p.x)) < 1e-9 && Math.abs(o.y - (22 - p.y)) < 1e-9 && o.a === (p.a + 180) % 360);
      assert.ok(q, `partner of ${p.type}@${p.x}|${p.y}`);
    }
    for (const o of m.objectives) assert.ok(m.objectives.some((q) => q[0] === 30 - o[0] && q[1] === 22 - o[1]));
  });

  test('odd counts with point symmetry leave one piece of that type out (and say so)', () => {
    const terrain = { ...MDF_SET, pieces: MDF_SET.pieces.map((p) => (p.id === 'L' ? { ...p, count: 3 } : p)) };
    const c = cfg({ terrain, symmetric: true });
    assert.deepEqual(droppedBySymmetry(c), ['L']);
    const m = generate(c, 5);
    assert.equal(m.pieces.filter((p) => p.type === 'L').length, 2);
    assert.deepEqual(m.dropped, ['L']);
    const a = generate(cfg({ terrain, symmetric: false }), 5);
    assert.equal(a.pieces.filter((p) => p.type === 'L').length, 3);
  });

  test('objective count follows the config (odd counts put one in the centre)', () => {
    for (const n of [1, 3, 5]) {
      const m = generate(cfg({ objectives: n }), 2024);
      assert.ok(m, `n=${n}`);
      assert.equal(m.objectives.length, n);
      if (n % 2) assert.deepEqual(m.objectives[0], [15, 11]);
    }
  });

  test('the chosen map is reachable: flag set, ≥97 % of the floor, every marker reachable from both zones', () => {
    for (const deploy of ['long', 'short', 'corner']) {
      const m = generate(cfg({ deploy }), 11);
      assert.ok(m, deploy);
      assert.equal(m.metrics.ok, true);
      assert.ok(m.metrics.reach > 0.97);
      assert.ok(m.metrics.oA.every((v) => v < 1e8) && m.metrics.oB.every((v) => v < 1e8));
      assert.ok(m.valid >= 1 && m.tried === 40);
    }
  });

  test('a config that cannot fit returns null', () => {
    const terrain = { ...MDF_SET, pieces: [{ id: 'X', code: 'X', name: 'X', shape: 'I', params: { l: 20 }, count: 12 }] };
    assert.equal(generate(cfg({ terrain, gap: 4, candidates: 10 }), 1), null);
  });

  test('rect footprints: solid pieces block movement and sight, spacing uses the footprint', () => {
    const terrain = { id: 'boxes', name: 'boxes', pieces: [{ id: 'C', code: 'C', name: 'C', shape: 'rect', params: { w: 5, d: 2.5 }, count: 4, solid: true }] };
    const c = cfg({ terrain, angleStep: 90 });
    const m = generate(c, 3);
    assert.ok(m);
    assert.equal(m.pieces.length, 4);
    for (const p of m.pieces) {
      assert.equal(p.footprint.length, 4);
      for (const o of m.objectives) assert.ok(!pointInPoly(o[0], o[1], p.footprint));
    }
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(minDist(m.pieces[i], m.pieces[j]) >= c.gap - 1e-9);
    // no clear line between the drop zones passes through a solid box
    const lanes = fireLanes(m);
    for (const [a, b] of lanes) {
      for (let k = 1; k < 50; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / 50;
        const y = a[1] + ((b[1] - a[1]) * k) / 50;
        assert.ok(!m.pieces.some((p) => pointInPoly(x, y, p.footprint)), 'lane passes through a solid box');
      }
    }
  });
});

describe('mapgen: metrics and overlays', () => {
  test('assessMetrics returns the six checks (plus fire onto the markers for terrain with traits) with ok flags', () => {
    const m = generate(cfg(), 8);
    const rows = assessMetrics(m.metrics);
    assert.deepEqual(rows.map((r) => r.id), ['dzVis', 'hidden', 'empty', 'cover', 'paths', 'reach', 'objExp']);
    for (const r of rows) assert.equal(typeof r.ok, 'boolean');
    assert.equal(rows.find((r) => r.id === 'cover').total, 3);
  });

  test('overlays: visible cells lie outside the own zone, fire lanes connect A to B', () => {
    const m = generate(cfg(), 8);
    const vis = visibleFrom(m, 'A');
    assert.ok(vis.length > 0);
    for (const [, y] of vis) assert.ok(y > 4);
    const lanes = fireLanes(m);
    for (const [a, b] of lanes) {
      assert.ok(a[1] < 4 && b[1] > 18);
    }
    // with no terrain everything is visible
    const open = { ...m, pieces: [] };
    assert.equal(fireLanes(open).length, 15 * 2 * 15 * 2);
  });

  test('pieceDirections: L reports both legs, T only the main wall', () => {
    assert.deepEqual(pieceDirections({ a: 315 }, { shape: 'L' }), [315, 45]);
    assert.deepEqual(pieceDirections({ a: 90 }, { shape: 'T' }), [90]);
    assert.ok(Math.abs(MARKER.ring - MARKER.r - 1) < 1e-9, 'ring = 1" beyond the marker edge');
  });
});

// ───────────── official killzone sets, grid mode, layouts ─────────────
import { createHash } from 'node:crypto';
import { layoutToMap, symmetryPlan, cutDoors, gridEdge, edgeKeys, centreOf, setDefaults, pieceLabel, anchorOf, OFFICIAL_SETS } from '../../app/src/engine/mapgen.js';
import { LAYOUTS, PACKS, layoutsFor } from '../../app/src/engine/mapgen-layouts.js';
import { VOLKUS_SET, TOMB_WORLD_SET, HIVESPRAWL_SET } from '../../app/src/engine/mapgen-sets.js';

const inside = (m, tol = 1e-6) => m.pieces.every((p) => pts(p).every(([x, y]) => x >= -tol && y >= -tol && x <= m.board.w + tol && y <= m.board.h + tol));

describe('mapgen: MDF results stay the same', () => {
  // Hashes recorded 2026-12-19 after the MDF set got its traits (small T = Light, L and large T = Heavy, as the user
  // plays them): they pin RNG order, geometry and the trait-aware score.
  const core = (m) => createHash('sha256').update(JSON.stringify({ o: m.objectives, p: m.pieces.map((p) => [p.type, p.x, p.y, p.a]), s: m.metrics.score })).digest('hex').slice(0, 16);
  test('seed 4242 default, seed 1, asymmetric seed 77, short/90° seed 9', () => {
    assert.equal(core(generate(normalizeConfig({}), 4242)), '86956a7653992a9a');
    assert.equal(core(generate(normalizeConfig({ candidates: 40 }), 1)), '26e6ca45308d5942');
    assert.equal(core(generate(normalizeConfig({ symmetric: false, candidates: 40 }), 77)), '384f3a91778f78c1');
    assert.equal(core(generate(normalizeConfig({ deploy: 'short', angleStep: 90, candidates: 40 }), 9)), 'c2bbc2327170c29a');
  });
});

describe('mapgen: official killzone sets', () => {
  test('every official set is uncertain, measured and named in German and English', () => {
    assert.deepEqual(OFFICIAL_SETS.map((s) => s.id), ['volkus', 'hivesprawl', 'tomb-world', 'armageddon', 'octarius']);
    assert.deepEqual(TERRAIN_SETS.slice(1), OFFICIAL_SETS);
    for (const s of OFFICIAL_SETS) {
      assert.equal(s.confidence, 'uncertain', s.id);
      assert.ok(s.measured && s.src.length, s.id);
      assert.ok(s.name.de && s.name.en && s.note.de && s.note.en, s.id);
      for (const p of s.pieces) assert.ok(p.name.de && p.name.en && p.code, `${s.id}/${p.id}`);
    }
    assert.equal(MDF_SET.confidence, undefined);
    assert.equal(VOLKUS_SET.name.de, 'Killzone: Volkus');
    assert.equal(HIVESPRAWL_SET.name.de, 'Killzone: Makropolweite');
    assert.equal(TOMB_WORLD_SET.name.de, 'Killzone: Gruftwelt');
  });

  test('custom pieces are re-anchored on a wall corner with the main wall along +x', () => {
    const a = VOLKUS_SET.pieces.find((p) => p.id === 'stronghold-a');
    assert.deepEqual(a.walls[1], [0, 0, 5.79, 0]);
    const b = VOLKUS_SET.pieces.find((p) => p.id === 'stronghold-b');
    assert.deepEqual(b.walls[1], [0, 0, 7.8, 0]);
    assert.equal(anchorOf(a), 'corner');
    assert.equal(anchorOf('rect'), 'centre');
  });

  for (const set of OFFICIAL_SETS) {
    test(`${set.id}: a valid, deterministic map with the full box from a seed, inside the board`, () => {
      const c = normalizeConfig({ terrain: set, ...setDefaults(set), candidates: 80 });
      const m1 = generate(c, 21);
      assert.ok(m1, set.id);
      assert.deepEqual(generate(c, 21), m1);
      assert.equal(m1.metrics.ok, true);
      assert.equal(m1.pieces.length, set.pieces.reduce((n, p) => n + p.count, 0), 'asymmetric default places every piece');
      assert.ok(inside(m1));
      for (const p of m1.pieces) for (const o of m1.objectives) if (!p.edge) assert.ok(Math.min(...outline(p).map((s) => ptSeg(o[0], o[1], s))) >= c.objClear - 1e-9);
      assert.deepEqual(JSON.parse(JSON.stringify(m1)), m1);
    });
  }

  test('point symmetry pairs different pieces (stronghold A ↔ B) and reports leftovers', () => {
    const c = normalizeConfig({ terrain: VOLKUS_SET, symmetric: true, candidates: 60 });
    const plan = symmetryPlan(c);
    assert.deepEqual(plan.units.slice(0, 1).map(([a, b]) => [a.id, b.id]), [['stronghold-a', 'stronghold-b']]);
    assert.deepEqual(plan.dropped, ['light-rubble-k']);
    const m = generate(c, 5);
    assert.ok(m);
    const a = m.pieces.find((p) => p.type === 'stronghold-a');
    const b = m.pieces.find((p) => p.type === 'stronghold-b');
    assert.ok(Math.abs(a.x + b.x - 30) < 1e-6 && Math.abs(a.y + b.y - 22) < 1e-6 && b.a === (a.a + 180) % 360);
    assert.equal(m.pieces.length, 10);
  });

  test('doors are cut out of walls for movement; walkable buildings block sight, not movement', () => {
    assert.deepEqual(cutDoors([[0, 0, 10, 0]], [[3, 0.05, 5, 0.05]]), [[0, 0, 3, 0], [5, 0, 10, 0]]);
    assert.deepEqual(cutDoors([[0, 0, 10, 0]], [[3, 1, 5, 1]]), [[0, 0, 10, 0]], 'door off the wall line');
    const terrain = { id: 't', name: 't', pieces: [{ id: 'H', code: 'H', name: 'H', shape: 'rect', params: { w: 6, d: 4 }, count: 1, solid: true, walkable: true }] };
    const c = normalizeConfig({ terrain, symmetric: false, objectives: 1, candidates: 1 });
    const m = layoutToMap({ id: 'x', zones: { A: [0, 0, 30, 3], B: [0, 19, 30, 22] }, objectives: [[15, 11]], pieces: [{ piece: 'H', x: 15, y: 11, rot: 0 }] }, terrain);
    assert.ok(m.metrics.oA[0] < 1e8, 'marker inside a walkable building is reachable');
    assert.equal(fireLanes(m).filter(([a, b]) => Math.abs(a[0] - 15) < 2 && Math.abs(b[0] - 15) < 2).length, 0, 'no straight lane through the building');
    assert.equal(c.terrain.pieces[0].walkable, true);
  });
});

describe('mapgen: grid boards (Tomb World)', () => {
  const g = TOMB_WORLD_SET.grid;
  const onLine = (v, o) => Math.abs((v - o) / g.cell - Math.round((v - o) / g.cell)) < 1e-6;

  test('normalizeConfig: wall length from cells, 90° steps, grid centre', () => {
    const c = normalizeConfig({ terrain: TOMB_WORLD_SET, angleStep: 45 });
    assert.equal(c.angleStep, 90);
    assert.ok(Math.abs(c.terrain.pieces.find((p) => p.id === 'A1').params.l - 7.62) < 1e-9);
    assert.ok(Math.abs(c.terrain.pieces.find((p) => p.id === 'B1').params.l - 3.81) < 1e-9);
    assert.deepEqual(centreOf(c), [13.855, 11.92]);
    assert.deepEqual(normalizeConfig(c), c);
  });

  for (const symmetric of [false, true]) {
    test(`every wall stands on interior grid edges, no two share an edge (symmetric ${symmetric})`, () => {
      const c = normalizeConfig({ terrain: TOMB_WORLD_SET, symmetric, candidates: 60 });
      const m = generate(c, 8);
      assert.ok(m);
      assert.deepEqual(m.grid, g);
      const walls = m.pieces.filter((p) => p.edge);
      assert.equal(walls.length, 16);
      const keys = new Set();
      for (const p of walls) {
        const [x1, y1, x2, y2] = p.walls[0];
        for (const [x, y] of [[x1, y1], [x2, y2]]) assert.ok(onLine(x, g.x0) && onLine(y, g.y0), `${p.type} end ${x}|${y} on a grid point`);
        assert.ok(x1 === x2 || y1 === y2, 'axis-parallel');
        const len = Math.hypot(x2 - x1, y2 - y1) / g.cell;
        assert.ok(Math.abs(len - (p.type.startsWith('A') ? 2 : 1)) < 1e-6);
        assert.deepEqual(p.edge, gridEdge(p.walls[0], g));
        const [i, j, o] = p.edge;
        if (o === 'h') assert.ok(j >= 1 && j <= g.rows - 1);
        else assert.ok(i >= 1 && i <= g.cols - 1);
        for (const k of edgeKeys(p.edge)) {
          assert.ok(!keys.has(k), `edge ${k} used twice`);
          keys.add(k);
        }
      }
      assert.ok(inside(m));
      assert.equal(m.metrics.ok, true);
    });
  }

  test('labels: codes ending in a digit get a dot', () => {
    assert.equal(pieceLabel('A1', 2), 'A1.2');
    assert.equal(pieceLabel('GT', 2), 'GT2');
  });
});

describe('mapgen: official layouts', () => {
  test('the shipped layouts: Hivesprawl 1–6, Volkus Adversary 01–06, Octarius 1–6', () => {
    assert.deepEqual(layoutsFor('hivesprawl').map((l) => l.n), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(layoutsFor('volkus').filter((l) => l.pack === 'typhon').map((l) => l.n), [1, 2, 3, 4, 5, 6]);
    for (const set of ['volkus', 'tomb-world', 'armageddon']) assert.deepEqual(layoutsFor(set).filter((l) => l.pack === 'ao26cards').map((l) => l.n), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(layoutsFor('octarius').map((l) => l.n), [1, 2, 3, 4, 5, 6]);
    assert.equal(new Set(LAYOUTS.map((l) => l.id)).size, LAYOUTS.length);
  });

  // Volkus AO 2026 map 6: the picture shows a marker in the courtyard of stronghold B, walled on all four sides with
  // the only door on the board edge. It is reached by climbing, which the walking metric does not count.
  const CLIMB_ONLY = { 'volkus-ao26-6': 1 };
  for (const l of LAYOUTS) {
    test(`${l.id}: converts deterministically, pieces inside the board, zones and markers as in the layout`, () => {
      const set = TERRAIN_SETS.find((s) => s.id === l.set);
      assert.ok(set && PACKS[l.pack] && l.confidence === 'uncertain' && /#p\d+$|^WP-AO26#[a-z-]+-map-\d$/.test(l.src));
      const m = layoutToMap(l, set);
      assert.deepEqual(layoutToMap(l, set), m);
      assert.equal(m.layout, l.id);
      assert.equal(m.pieces.length, l.pieces.length + (l.gridWalls?.length || 0));
      assert.ok(inside(m, 0.15), 'inside the board within the ±0.1" measurement');
      assert.deepEqual(m.objectives, l.objectives);
      assert.equal(m.objectives.length, 3);
      assert.deepEqual(Object.keys(m.zones), ['A', 'B']);
      assert.deepEqual(m.zones, l.zones);
      for (const z of Object.values(m.zones)) assert.ok(z[0] >= 0 && z[1] >= 0 && z[2] <= m.board.w && z[3] <= m.board.h && z[0] < z[2] && z[1] < z[3]);
      assert.ok(assessMetrics(m.metrics).length >= 7, 'six base checks plus the trait checks');
      assert.ok(visibleFrom(m, 'A').length > 0);
      const lost = CLIMB_ONLY[l.id] || 0;
      assert.ok(m.metrics.reach > (lost ? 0.9 : 0.97), 'the whole floor is reachable');
      for (const o of [m.metrics.oA, m.metrics.oB]) assert.equal(o.filter((v) => v >= 1e8).length, lost, 'every marker reachable');
      assert.equal(assessMetrics(m.metrics).find((r) => r.id === 'paths').unreachable, lost || undefined);
      for (const p of [...l.pieces, ...(l.gridWalls || [])]) assert.ok(set.pieces.some((d) => d.id === p.piece), p.piece);
    });
  }

  test('frame conversion: a stronghold anchors on its wall corner', () => {
    const l = layoutsFor('volkus')[0];
    const m = layoutToMap(l, VOLKUS_SET);
    const a = m.pieces.find((p) => p.type === 'stronghold-a');
    // research frame: corner at local (0.11, 0); placed at (28, 18.87) rotated 180° → (27.89, 18.87), angle 180
    assert.deepEqual([a.x, a.y, a.a], [27.89, 18.87, 180]);
    assert.deepEqual(a.walls[1].slice(0, 2), [27.89, 18.87]);
  });
});
