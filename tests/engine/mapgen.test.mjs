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
  test('assessMetrics returns the six checks with ok flags', () => {
    const m = generate(cfg(), 8);
    const rows = assessMetrics(m.metrics);
    assert.deepEqual(rows.map((r) => r.id), ['dzVis', 'hidden', 'empty', 'cover', 'paths', 'reach']);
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
