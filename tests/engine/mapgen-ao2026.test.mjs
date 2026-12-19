// The 18 maps of the Approved Ops 2026 card pack (Volkus, Tomb World, Armageddon), measured from the map pictures on
// Wahapedia's "Approved Ops 2026" page (WP-AO26). These tests pin the transcription: every map converts, stays on the
// board, keeps the drop zones and the 3 objective markers as recorded, and Tomb World walls sit on grid edges.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { layoutToMap, normalizeConfig, setDefaults, generate, TERRAIN_SETS, OFFICIAL_SETS, edgeKeys, gridEdge } from '../../app/src/engine/mapgen.js';
import { LAYOUTS, PACKS, layoutsFor } from '../../app/src/engine/mapgen-layouts.js';
import { AO26_LAYOUTS, AO26_PACKS, ARMAGEDDON_SET } from '../../app/src/engine/mapgen-layouts-ao2026.js';

const KZ = ['volkus', 'tomb-world', 'armageddon'];
const setOf = (id) => TERRAIN_SETS.find((s) => s.id === id);
const pts = (p) => p.walls.flatMap((s) => [[s[0], s[1]], [s[2], s[3]]]).concat(p.footprint || []);
const inside = (m, tol) => m.pieces.every((p) => pts(p).every(([x, y]) => x >= -tol && y >= -tol && x <= m.board.w + tol && y <= m.board.h + tol));
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const onGridLine = (v, o, cell) => near(((v - o) / cell) - Math.round((v - o) / cell), 0, 1e-6);

// Drop zones as measured on the pictures (A = the orange zone). Volkus and Armageddon: 3" on the long edges (maps 1–3),
// 4" on the short edges (maps 4–6). Tomb World: board edge to the first grid line.
const ZONES = {
  volkus: { long: { A: [0, 0, 30, 3], B: [0, 19, 30, 22] }, short: { A: [26, 0, 30, 22], B: [0, 0, 4, 22] } },
  armageddon: { long: { A: [0, 0, 30, 3], B: [0, 19, 30, 22] }, short: { A: [26, 0, 30, 22], B: [0, 0, 4, 22] } },
  'tomb-world': { long: { A: [0, 0, 4.33, 23.86], B: [23.38, 0, 27.68, 23.86] }, short: { A: [0, 19.54, 27.68, 23.86], B: [0, 0, 27.68, 4.3] } },
};
// Tomb World wall count per map (gridded walls plus the two off-grid short walls on map 2).
const TOMB_WALLS = { 1: 15, 2: 16, 3: 16, 4: 16, 5: 16, 6: 16 };
const isWall = (def) => def.cells > 0;

describe('mapgen: AO 2026 card-pack maps', () => {
  test('18 maps, "Map 1"–"Map 6" per killzone, registered in LAYOUTS with their pack', () => {
    assert.equal(AO26_LAYOUTS.length, 18);
    for (const kz of KZ) {
      const ls = AO26_LAYOUTS.filter((l) => l.set === kz);
      assert.deepEqual(ls.map((l) => l.n), [1, 2, 3, 4, 5, 6], kz);
      for (const l of ls) {
        assert.equal(l.id, `${kz}-ao26-${l.n}`);
        assert.deepEqual(l.name, { de: `Karte ${l.n}`, en: `Map ${l.n}` });
        assert.equal(l.src, `WP-AO26#${kz}-map-${l.n}`);
        assert.equal(l.pack, 'ao26cards');
        assert.equal(l.confidence, 'uncertain');
        assert.ok(LAYOUTS.includes(l), l.id);
        assert.ok(layoutsFor(kz).includes(l), l.id);
      }
    }
    assert.ok(AO26_PACKS.ao26cards.de && AO26_PACKS.ao26cards.en);
    assert.deepEqual(PACKS.ao26cards, AO26_PACKS.ao26cards);
    assert.equal(new Set(LAYOUTS.map((l) => l.id)).size, LAYOUTS.length);
  });

  for (const l of AO26_LAYOUTS) {
    test(`${l.id}: converts deterministically, inside the board, zones and markers as recorded`, () => {
      const set = setOf(l.set);
      assert.ok(set, l.set);
      const m = layoutToMap(l, set);
      assert.deepEqual(layoutToMap(l, set), m);
      assert.doesNotThrow(() => JSON.stringify(m));
      assert.equal(m.layout, l.id);
      assert.equal(m.pieces.length, l.pieces.length + (l.gridWalls || []).length);
      assert.ok(inside(m, 0.15), 'inside the board within the ±0.1" measurement');
      assert.deepEqual(m.objectives, l.objectives);
      assert.equal(m.objectives.length, 3);
      for (const [x, y] of m.objectives) assert.ok(x > 0 && y > 0 && x < m.board.w && y < m.board.h);
      assert.deepEqual(m.zones, ZONES[l.set][l.n <= 3 ? 'long' : 'short']);
      for (const z of Object.values(m.zones)) assert.ok(z[0] >= 0 && z[1] >= 0 && z[2] <= m.board.w && z[3] <= m.board.h && z[0] < z[2] && z[1] < z[3]);
      // never more of a piece than the box holds; scatter and buildings: exactly the box (walls on Tomb World vary)
      const used = {};
      for (const p of m.pieces) used[p.type] = (used[p.type] || 0) + 1;
      for (const d of set.pieces) {
        assert.ok((used[d.id] || 0) <= d.count, `${d.id} ≤ ${d.count}`);
        if (!isWall(d)) assert.equal(used[d.id] || 0, d.count, d.id);
      }
      for (const o of l.omitted || []) assert.ok(o.x - o.w / 2 >= -0.15 && o.x + o.w / 2 <= m.board.w + 0.15, o.key);
      assert.equal(typeof m.metrics.reach, 'number');
    });
  }

  test('Volkus: strongholds closed on all four sides, stronghold terrain L, M, N kept as placeholders', () => {
    for (const l of AO26_LAYOUTS.filter((x) => x.set === 'volkus')) {
      for (const id of ['stronghold-a', 'stronghold-b']) assert.equal(l.pieces.find((p) => p.piece === id).walls.length, 4, `${l.id}/${id}`);
      assert.deepEqual(l.omitted.map((o) => [o.kind, o.key]), [['stronghold-terrain', 'L'], ['stronghold-terrain', 'M'], ['stronghold-terrain', 'N']]);
    }
  });

  test('Tomb World: walls on grid edges, no two walls on the same cell edge, wall count per map', () => {
    const set = setOf('tomb-world');
    const g = set.grid;
    for (const l of AO26_LAYOUTS.filter((x) => x.set === 'tomb-world')) {
      for (const gw of l.gridWalls) {
        const [i, j, o] = gw.edge;
        const n = set.pieces.find((d) => d.id === gw.piece).cells;
        assert.ok(Number.isInteger(i) && Number.isInteger(j) && (o === 'h' || o === 'v'), l.id);
        if (o === 'h') assert.ok(i >= 0 && i + n <= g.cols && j >= 0 && j <= g.rows, `${l.id} ${gw.piece} h ${i},${j}`);
        else assert.ok(j >= 0 && j + n <= g.rows && i >= 0 && i <= g.cols, `${l.id} ${gw.piece} v ${i},${j}`);
      }
      const m = layoutToMap(l, set);
      const walls = m.pieces.filter((p) => isWall(set.pieces.find((d) => d.id === p.type)));
      assert.equal(walls.length, TOMB_WALLS[l.n], l.id);
      const keys = [];
      let offGrid = 0;
      for (const p of walls) {
        const [x1, y1, x2, y2] = p.walls[0];
        const horiz = near(y1, y2);
        assert.ok(horiz || near(x1, x2), `${l.id}: walls are straight along the grid`);
        // the wall always stands on a grid line …
        assert.ok(horiz ? onGridLine(y1, g.y0, g.cell) : onGridLine(x1, g.x0, g.cell), `${l.id} ${p.type} on a grid line`);
        // … and its ends sit on grid corners, except the two short walls on map 2 that run from cell middle to cell middle
        const ends = horiz ? [x1, x2].map((v) => onGridLine(v, g.x0, g.cell)) : [y1, y2].map((v) => onGridLine(v, g.y0, g.cell));
        if (ends.every(Boolean)) {
          const e = gridEdge(p.walls[0], g);
          assert.ok(l.gridWalls.some((gw) => gw.piece === p.type && gw.edge.join() === e.slice(0, 3).join()), `${l.id} ${p.type} at ${e}`);
        } else offGrid++;
      }
      for (const gw of l.gridWalls) {
        const n = set.pieces.find((d) => d.id === gw.piece).cells;
        keys.push(...edgeKeys([...gw.edge, n]));
      }
      assert.equal(new Set(keys).size, keys.length, `${l.id}: one wall per cell edge`);
      assert.equal(offGrid, l.n === 2 ? 2 : 0, l.id);
    }
  });

  test('Tomb World map 2: the off-grid short walls are B1 on grid line 1, half a cell off the corners', () => {
    const set = setOf('tomb-world');
    const l = AO26_LAYOUTS.find((x) => x.id === 'tomb-world-ao26-2');
    const m = layoutToMap(l, set);
    const b1 = m.pieces.filter((p) => p.type === 'B1');
    assert.equal(b1.length, 2);
    for (const p of b1) {
      const [x1, y1, x2] = p.walls[0];
      assert.ok(near(y1, set.grid.y0 + set.grid.cell, 0.02));
      assert.ok(near(Math.abs(x2 - x1), set.grid.cell, 0.02));
    }
  });

  test('Armageddon: a measured, uncertain set with the box contents, board 30" × 22"', () => {
    assert.ok(OFFICIAL_SETS.includes(ARMAGEDDON_SET));
    assert.equal(ARMAGEDDON_SET.id, 'armageddon');
    assert.equal(ARMAGEDDON_SET.confidence, 'uncertain');
    assert.ok(ARMAGEDDON_SET.measured && ARMAGEDDON_SET.src.length);
    assert.ok(ARMAGEDDON_SET.name.de && ARMAGEDDON_SET.name.en && ARMAGEDDON_SET.note.de && ARMAGEDDON_SET.note.en);
    // no board of its own: the default 30" × 22" (the maps carry the 30 × 22 one-inch grid)
    assert.deepEqual(layoutToMap(AO26_LAYOUTS.find((l) => l.set === 'armageddon'), ARMAGEDDON_SET).board, { w: 30, h: 22 });
    const count = (pre) => ARMAGEDDON_SET.pieces.filter((p) => p.id.startsWith(pre)).reduce((n, p) => n + p.count, 0);
    // box (ARMKZ p.1): 2 bunkers, 1 large ruin, 2 small ruins, 3 heavy wrecks, 3 light wrecks, 4 light debris
    assert.deepEqual(['bunker', 'large-ruin', 'small-ruin', 'heavy-wreck', 'light-wreck', 'light-debris'].map(count), [2, 1, 2, 3, 3, 4]);
    for (const p of ARMAGEDDON_SET.pieces) {
      assert.ok(p.name.de && p.name.en && p.code, p.id);
      assert.ok(p.footprint?.length >= 3 || p.walls?.length, p.id);
    }
  });

  test('Armageddon: the generator places the full box from a seed', () => {
    const c = normalizeConfig({ terrain: ARMAGEDDON_SET, ...setDefaults(ARMAGEDDON_SET), candidates: 40 });
    const m = generate(c, 21);
    assert.ok(m);
    assert.deepEqual(generate(c, 21), m);
    assert.equal(m.pieces.length, 15);
    assert.ok(inside(m, 1e-6));
  });
});
