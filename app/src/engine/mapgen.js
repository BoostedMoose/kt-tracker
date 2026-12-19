// Map generator: random, fair Kill Team boards for the player's own terrain. Pure: no DOM, no Math.random.
// A helper for setting up a table before a game; it does not model any official killzone or mission layout.
//
//   import { generate, normalizeConfig, TERRAIN_SETS } from './mapgen.js';
//   const cfg = normalizeConfig({ terrain: TERRAIN_SETS[0], deploy: 'long', objectives: 3 });
//   const map = generate(cfg, 12345);   // best of cfg.candidates candidates, or null if none fits
//   assessMetrics(map.metrics, cfg);     // [{ id, ok, … }] for the UI
//   visibleFrom(map, 'A');  fireLanes(map);   // overlay data
//
// Coordinates are inches, x from the left board edge, y from the BOTTOM edge (as on the 1" grid).
// Same seed + same config → same map (seeded mulberry32 RNG; candidates are drawn in a fixed order, so the
// search may also run in chunks via createSearch() without changing the result).
//
// ───────────────────────────── Terrain set format (extension point) ─────────────────────────────
// A terrain set is plain JSON:
//   {
//     id: 'mdf-walls',                       // kebab-case, unique
//     name: { de: '…', en: '…' },            // localized display name (string allowed too)
//     note?: { de, en },                     // optional one-line hint shown with the set
//     board?: { w: 30, h: 22 },              // inches; default 30 × 22
//     pieces: [{
//       id: 'L',                             // unique within the set (also the stable key for counts)
//       code: 'L',                           // short label on the map / in the set-up table ("GT" → GT1, GT2 …)
//       name: { de, en },
//       shape: 'L' | 'T' | 'I' | 'rect' | 'custom',   // geometry builder, see SHAPES below
//       params: { … },                       // measures in inches for the shape (SHAPES[shape].params)
//       walls?: [[x1, y1, x2, y2], …],       // shape 'custom' only: wall segments in local inches, anchor = (0, 0)
//       footprint?: [[x, y], …],             // shape 'custom' only: footprint polygon in local inches
//       count: 2,                            // how many to place (with point symmetry: pairs, an odd one is left out)
//       blocksLos?: true,                    // walls block line of sight (default true)
//       solid?: false,                       // footprint is solid (container, crate stack): its outline blocks
//                                            // line of sight and its inside is not walkable. false = walkable
//                                            // floor (ruins); the footprint then only counts for spacing.
//       color?: '#8a5532',                   // wall colour on the map
//     }],
//   }
// Every piece has an anchor at local (0, 0) and a main direction along local +x; the generator rotates it
// (45° or 90° steps) and reports anchor x|y and angle for set-up. Walls and footprints both count for the
// minimum gap, the board edge, the clearance to objective markers and the "empty mid-field" metric.
// To add terrain: push a set into TERRAIN_SETS (or pass any set object as config.terrain). A new shape
// family = one entry in SHAPES with build(params) → { walls, footprint|null } and its params list.
// ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Geometry builders. params: [name, default] in inches. anchor: where (0, 0) sits (for the set-up note). */
export const SHAPES = {
  // L: corner at the anchor, leg a along the main direction, leg b at +90°.
  L: {
    params: [['a', 5.5], ['b', 4.5]],
    anchor: 'corner',
    secondDir: 90,
    build: ({ a, b }) => ({ walls: [[0, 0, a, 0], [0, 0, 0, b]], footprint: null }),
  },
  // T: main wall of length m along the direction, starting e behind the crossing; cross wall c centred on it.
  T: {
    params: [['m', 5.5], ['c', 2.5], ['e', 1.3]],
    anchor: 'cross',
    build: ({ m, c, e }) => ({ walls: [[-e, 0, m - e, 0], [0, -c / 2, 0, c / 2]], footprint: null }),
  },
  // I: straight wall of length l, anchor in its middle.
  I: {
    params: [['l', 4]],
    anchor: 'middle',
    build: ({ l }) => ({ walls: [[-l / 2, 0, l / 2, 0]], footprint: null }),
  },
  // rect: footprint w (along the direction) × d, anchor in its centre. No walls of its own: use solid for
  // a container, or shape 'custom' for a ruin with walls on some sides.
  rect: {
    params: [['w', 6], ['d', 3]],
    anchor: 'centre',
    build: ({ w, d }) => ({ walls: [], footprint: [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] }),
  },
  // custom: walls and footprint given on the piece itself.
  custom: {
    params: [],
    anchor: 'origin',
    build: (_params, piece) => ({ walls: (piece.walls || []).map((s) => s.slice(0, 4)), footprint: piece.footprint?.length >= 3 ? piece.footprint.map((p) => p.slice(0, 2)) : null }),
  },
};

/** The user's MDF wall set (measures estimated from a photo; editable in the custom set). */
export const MDF_SET = Object.freeze({
  id: 'mdf-walls',
  name: { de: 'MDF-Wände (L und T)', en: 'MDF walls (L and T)' },
  note: { de: 'Alle Wände gelten als vollständig sichtblockierend.', en: 'All walls count as fully blocking line of sight.' },
  board: { w: 30, h: 22 },
  pieces: [
    { id: 'L', code: 'L', name: { de: 'Großes L', en: 'Large L' }, shape: 'L', params: { a: 5.5, b: 4.5 }, count: 2, blocksLos: true, color: '#9a5c34' },
    { id: 'T', code: 'GT', name: { de: 'Großes T', en: 'Large T' }, shape: 'T', params: { m: 5.5, c: 2.5, e: 1.3 }, count: 4, blocksLos: true, color: '#8a5532' },
    { id: 't', code: 'KT', name: { de: 'Kleines T', en: 'Small T' }, shape: 'T', params: { m: 3.5, c: 2.2, e: 0 }, count: 4, blocksLos: true, color: '#b07a4a' },
  ],
});

/** Shipped terrain sets. Other sets (official killzones, …) are added here; see the format above. */
export const TERRAIN_SETS = [MDF_SET];

export const DEPLOYS = ['long', 'short', 'corner'];
export const OBJECTIVE_COUNTS = [1, 3, 5];
export const ANGLE_STEPS = [45, 90];

export const DEFAULTS = Object.freeze({
  deploy: 'long', // long board edges | short edges | corners
  depth: 4, // drop zone depth (long/short)
  objectives: 3,
  symmetric: true, // point symmetric layout
  angleStep: 45,
  gap: 2, // min distance between pieces
  edge: 1.5, // min distance to the board edge
  baseR: 0.63, // base radius for reachability (32 mm base ≈ 0.63")
  objClear: 1.8, // min distance wall ↔ objective marker centre
  candidates: 200,
});

/** Marker geometry for drawing: 40 mm marker (radius 0.787"), control range ring 1" beyond its edge. */
export const MARKER = Object.freeze({ r: 0.787, ring: 1.787 });

const num = (v, d, lo, hi) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

/** Fill in defaults and clamp numbers. Returns a new JSON object (never mutates the input). */
export function normalizeConfig(c = {}) {
  const set = c.terrain || MDF_SET;
  const board = { w: num(set.board?.w, 30, 6, 60), h: num(set.board?.h, 22, 6, 60) };
  const pieces = (set.pieces || []).map((p) => {
    const shape = SHAPES[p.shape] ? p.shape : 'custom';
    const params = {};
    for (const [k, d] of SHAPES[shape].params) params[k] = num(p.params?.[k], d, 0, 40);
    return {
      ...p,
      shape,
      params,
      count: Math.round(num(p.count, 0, 0, 12)),
      blocksLos: p.blocksLos !== false,
      solid: p.solid === true,
    };
  });
  return {
    terrain: { ...set, board, pieces },
    deploy: DEPLOYS.includes(c.deploy) ? c.deploy : DEFAULTS.deploy,
    depth: num(c.depth, DEFAULTS.depth, 1, Math.floor(board.h / 2) - 1),
    objectives: OBJECTIVE_COUNTS.includes(+c.objectives) ? +c.objectives : DEFAULTS.objectives,
    symmetric: c.symmetric === undefined ? DEFAULTS.symmetric : !!c.symmetric && c.symmetric !== '0',
    angleStep: +c.angleStep === 90 ? 90 : 45,
    gap: num(c.gap, DEFAULTS.gap, 0, 10),
    edge: num(c.edge, DEFAULTS.edge, 0, 10),
    baseR: num(c.baseR, DEFAULTS.baseR, 0.2, 2),
    objClear: num(c.objClear, DEFAULTS.objClear, 0, 10),
    candidates: Math.round(num(c.candidates, DEFAULTS.candidates, 1, 2000)),
  };
}

/** Pieces that point symmetry cannot place (one of each odd count). */
export function droppedBySymmetry(cfg) {
  if (!cfg.symmetric) return [];
  return cfg.terrain.pieces.filter((p) => p.count % 2).map((p) => p.id);
}

// ───────────── RNG and geometry ─────────────

/** mulberry32: deterministic [0, 1) stream for a 32-bit seed. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (v) => Math.round(v * 2) / 2;
const round6 = (v) => Math.round(v * 1e6) / 1e6;
const EPS = 1e-6;

function rotate(x, y, ang) {
  const r = (ang * Math.PI) / 180;
  const co = Math.cos(r);
  const si = Math.sin(r);
  return [x * co - y * si, x * si + y * co];
}

/** Local geometry of a (normalized) piece. */
export function pieceGeometry(piece) {
  return SHAPES[piece.shape].build(piece.params, piece);
}

function placeGeometry(geo, x, y, ang) {
  const tr = (px, py) => {
    const [rx, ry] = rotate(px, py, ang);
    return [round6(x + rx), round6(y + ry)]; // drop float noise (cos 90° ≠ 0) so saved maps stay readable
  };
  const walls = geo.walls.map(([a, b, c, d]) => [...tr(a, b), ...tr(c, d)]);
  const footprint = geo.footprint ? geo.footprint.map(([a, b]) => tr(a, b)) : null;
  return { walls, footprint };
}

const polyEdges = (poly) => poly.map((p, i) => [p[0], p[1], poly[(i + 1) % poly.length][0], poly[(i + 1) % poly.length][1]]);

export function ptSeg(px, py, s) {
  const x1 = s[0];
  const y1 = s[1];
  const dx = s[2] - x1;
  const dy = s[3] - y1;
  const l = dx * dx + dy * dy;
  let t = l ? ((px - x1) * dx + (py - y1) * dy) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = x1 + t * dx - px;
  const ey = y1 + t * dy - py;
  return Math.sqrt(ex * ex + ey * ey);
}

const cross = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);

function properCross(s, q) {
  const d1 = cross(q[0], q[1], q[2], q[3], s[0], s[1]);
  const d2 = cross(q[0], q[1], q[2], q[3], s[2], s[3]);
  const d3 = cross(s[0], s[1], s[2], s[3], q[0], q[1]);
  const d4 = cross(s[0], s[1], s[2], s[3], q[2], q[3]);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

export function segDist(s, q) {
  if (properCross(s, q)) return 0;
  return Math.min(ptSeg(s[0], s[1], q), ptSeg(s[2], s[3], q), ptSeg(q[0], q[1], s), ptSeg(q[2], q[3], s));
}

export function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const rectDist = (x, y, r) => {
  const dx = Math.max(r[0] - x, 0, x - r[2]);
  const dy = Math.max(r[1] - y, 0, y - r[3]);
  return Math.sqrt(dx * dx + dy * dy);
};

/** Drop zones as [x1, y1, x2, y2] rectangles (y from the bottom edge). */
export function dropZones(cfg) {
  const { w: W, h: H } = cfg.terrain.board;
  const d = cfg.depth;
  if (cfg.deploy === 'short') return { A: [0, 0, d, H], B: [W - d, 0, W, H] };
  if (cfg.deploy === 'corner') return { A: [0, 0, 12, 8], B: [W - 12, H - 8, W, H] };
  return { A: [0, 0, W, d], B: [0, H - d, W, H] };
}

function samples(r, s) {
  const p = [];
  for (let x = r[0] + s / 2; x < r[2]; x += s) for (let y = r[1] + s / 2; y < r[3]; y += s) p.push([x, y]);
  return p;
}

/** Outline segments of a placed piece (walls + footprint edges), used for spacing. */
const outline = (p) => (p.footprint ? p.walls.concat(polyEdges(p.footprint)) : p.walls);
const points = (p) => p.walls.flatMap((s) => [[s[0], s[1]], [s[2], s[3]]]).concat(p.footprint || []);

/** Segments that block line of sight: walls of LoS-blocking pieces and the outline of solid footprints. */
export function losSegments(pieces) {
  const out = [];
  for (const p of pieces) {
    if (p.blocksLos) out.push(...p.walls);
    if (p.solid && p.footprint) out.push(...polyEdges(p.footprint));
  }
  return out;
}

/** Segments that block movement: every wall plus the outline of solid footprints. */
function moveSegments(pieces) {
  const out = [];
  for (const p of pieces) {
    out.push(...p.walls);
    if (p.solid && p.footprint) out.push(...polyEdges(p.footprint));
  }
  return out;
}

function pieceDist(p, q) {
  let d = Infinity;
  for (const s of outline(p)) for (const t of outline(q)) d = Math.min(d, segDist(s, t));
  if (d > 0 && ((q.footprint && points(p).some(([x, y]) => pointInPoly(x, y, q.footprint))) || (p.footprint && points(q).some(([x, y]) => pointInPoly(x, y, p.footprint))))) d = 0;
  return d;
}

function clearOf(p, o) {
  if (p.footprint && pointInPoly(o[0], o[1], p.footprint)) return 0;
  let d = Infinity;
  for (const s of outline(p)) d = Math.min(d, ptSeg(o[0], o[1], s));
  return d;
}

function fits(p, list, objectives, cfg) {
  const { w: W, h: H } = cfg.terrain.board;
  for (const [x, y] of points(p)) if (x < cfg.edge - EPS || x > W - cfg.edge + EPS || y < cfg.edge - EPS || y > H - cfg.edge + EPS) return false;
  for (const o of objectives) if (clearOf(p, o) < cfg.objClear) return false;
  for (const q of list) if (pieceDist(p, q) < cfg.gap) return false;
  return true;
}

// ───────────── candidate generation ─────────────

function genObjectives(cfg, R, Z) {
  const { w: W, h: H } = cfg.terrain.board;
  const o = [];
  if (cfg.objectives % 2) o.push([W / 2, H / 2]);
  let n = 0;
  while (o.length < cfg.objectives) {
    if (++n > 600) return null;
    const p = [snap(2.5 + R() * (W - 5)), snap(2.5 + R() * (H - 5))];
    const m = [W - p[0], H - p[1]];
    if (Math.hypot(p[0] - m[0], p[1] - m[1]) < 6) continue;
    if ([p, m].some((q) => rectDist(q[0], q[1], Z.A) < 3 || rectDist(q[0], q[1], Z.B) < 3 || o.some((e) => Math.hypot(e[0] - q[0], e[1] - q[1]) < 6))) continue;
    o.push(p, m);
  }
  return o;
}

function makePiece(def, geo, x, y, a) {
  const g = placeGeometry(geo, x, y, a);
  return { type: def.id, x, y, a, walls: g.walls, footprint: g.footprint, blocksLos: def.blocksLos, solid: def.solid };
}

function genPieces(cfg, R, objectives) {
  const { w: W, h: H } = cfg.terrain.board;
  const list = [];
  const angs = cfg.angleStep === 90 ? [0, 90, 180, 270] : [0, 45, 90, 135, 180, 225, 270, 315];
  for (const def of cfg.terrain.pieces) {
    const geo = pieceGeometry(def);
    if (!geo.walls.length && !geo.footprint) continue;
    const reps = cfg.symmetric ? Math.floor(def.count / 2) : def.count;
    for (let i = 0; i < reps; i++) {
      let ok = false;
      for (let t = 0; t < 80 && !ok; t++) {
        const x = snap(cfg.edge + R() * (W - 2 * cfg.edge));
        const y = snap(cfg.edge + R() * (H - 2 * cfg.edge));
        const a = angs[(R() * angs.length) | 0];
        const add = [makePiece(def, geo, x, y, a)];
        if (cfg.symmetric) add.push(makePiece(def, geo, W - x, H - y, (a + 180) % 360));
        if (add.every((p, j) => fits(p, list.concat(add.slice(0, j)), objectives, cfg))) {
          list.push(...add);
          ok = true;
        }
      }
      if (!ok) return null;
    }
  }
  return list;
}

// ───────────── evaluation ─────────────

export function losBlocked(l, segs) {
  for (const s of segs) if (properCross(l, s) || ptSeg(s[0], s[1], l) < 0.07 || ptSeg(s[2], s[3], l) < 0.07) return true;
  return false;
}

function dijkstra(free, nx, ny, src) {
  const N = nx * ny;
  const d = new Float64Array(N).fill(1e9);
  const h = [];
  const push = (k, v) => {
    h.push([v, k]);
    let i = h.length - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (h[p][0] <= h[i][0]) break;
      [h[p], h[i]] = [h[i], h[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = h[0];
    const e = h.pop();
    if (h.length) {
      h[0] = e;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < h.length && h[l][0] < h[m][0]) m = l;
        if (r < h.length && h[r][0] < h[m][0]) m = r;
        if (m === i) break;
        [h[m], h[i]] = [h[i], h[m]];
        i = m;
      }
    }
    return top;
  };
  for (const k of src) {
    d[k] = 0;
    push(k, 0);
  }
  while (h.length) {
    const [v, k] = pop();
    if (v > d[k]) continue;
    const i = k % nx;
    const j = (k / nx) | 0;
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        if (!a && !b) continue;
        const ii = i + a;
        const jj = j + b;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
        const kk = jj * nx + ii;
        if (!free[kk]) continue;
        if (a && b && (!free[j * nx + ii] || !free[jj * nx + i])) continue;
        const nv = v + (a && b ? 0.7071 : 0.5);
        if (nv < d[kk]) {
          d[kk] = nv;
          push(kk, nv);
        }
      }
    }
  }
  return d;
}

const sum = (a) => a.reduce((x, y) => x + y, 0);

/**
 * Metrics of one layout (lower score = better):
 *   dzVis   share of drop-zone position pairs (2" grid) with a clear line A ↔ B
 *   hidA/B  share of each drop zone that no enemy drop-zone position sees
 *   emptyR  radius of the largest terrain-free circle outside the drop zones (capped by edge distance + 2")
 *   reach   share of the free floor a base of radius baseR can reach from drop zone A
 *   oA/oB   shortest walking distance from each drop zone to within 1.5" of each marker
 *   cover   distance from each marker to the nearest terrain
 *   centre  terrain within 5" of the board centre
 */
export function evaluate(cfg, Z, objectives, pieces) {
  const { w: W, h: H } = cfg.terrain.board;
  const segs = losSegments(pieces);
  const mseg = moveSegments(pieces);
  const allSeg = pieces.flatMap(outline);
  const feet = pieces.filter((p) => p.footprint);
  const solids = feet.filter((p) => p.solid);
  const m = {};
  const pa = samples(Z.A, 2);
  const pb = samples(Z.B, 2);
  const sa = new Uint8Array(pa.length);
  const sb = new Uint8Array(pb.length);
  let vis = 0;
  for (let i = 0; i < pa.length; i++) {
    for (let j = 0; j < pb.length; j++) {
      if (!losBlocked([pa[i][0], pa[i][1], pb[j][0], pb[j][1]], segs)) {
        vis++;
        sa[i] = 1;
        sb[j] = 1;
      }
    }
  }
  m.dzVis = vis / (pa.length * pb.length);
  m.hidA = 1 - sum(sa) / pa.length;
  m.hidB = 1 - sum(sb) / pb.length;

  const g = 0.5;
  const nx = Math.round(W / g);
  const ny = Math.round(H / g);
  const N = nx * ny;
  const free = new Uint8Array(N);
  const srcA = [];
  const srcB = [];
  let emptyR = 0;
  let nf = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * g;
      const y = (j + 0.5) * g;
      const k = j * nx + i;
      let d = 1e9;
      for (const s of mseg) {
        const v = ptSeg(x, y, s);
        if (v < d) d = v;
      }
      let dAny = d;
      if (feet.length) {
        for (const s of allSeg) dAny = Math.min(dAny, ptSeg(x, y, s));
        if (feet.some((p) => pointInPoly(x, y, p.footprint))) dAny = 0;
      }
      const inSolid = solids.some((p) => pointInPoly(x, y, p.footprint));
      const ed = Math.min(x, y, W - x, H - y);
      free[k] = !inSolid && d >= cfg.baseR + 0.06 && ed >= cfg.baseR - 0.01 ? 1 : 0;
      if (!free[k]) continue;
      nf++;
      const inA = rectDist(x, y, Z.A) === 0;
      const inB = rectDist(x, y, Z.B) === 0;
      if (inA) srcA.push(k);
      if (inB) srcB.push(k);
      if (!inA && !inB) emptyR = Math.max(emptyR, Math.min(dAny, ed + 2));
    }
  }
  m.emptyR = emptyR;
  const dA = dijkstra(free, nx, ny, srcA);
  const dB = dijkstra(free, nx, ny, srcB);
  let ra = 0;
  for (let k = 0; k < N; k++) if (free[k] && dA[k] < 1e8) ra++;
  m.reach = nf ? ra / nf : 0;
  const od = (d) =>
    objectives.map((o) => {
      let b = 1e9;
      for (let k = 0; k < N; k++) {
        if (!free[k]) continue;
        const x = ((k % nx) + 0.5) * g;
        const y = (((k / nx) | 0) + 0.5) * g;
        if (Math.hypot(x - o[0], y - o[1]) <= 1.5 && d[k] < b) b = d[k];
      }
      return b;
    });
  m.oA = od(dA);
  m.oB = od(dB);
  m.cover = objectives.map((o) => {
    let d = 1e9;
    for (const s of allSeg) d = Math.min(d, ptSeg(o[0], o[1], s));
    return d;
  });
  m.centre = allSeg.some((s) => ptSeg(W / 2, H / 2, s) < 5) || feet.some((p) => pointInPoly(W / 2, H / 2, p.footprint));
  m.ok = m.reach > 0.97 && m.oA.every((v) => v < 1e8) && m.oB.every((v) => v < 1e8);
  let sc = 150 * m.dzVis + 60 * Math.max(0, 0.45 - m.hidA) + 60 * Math.max(0, 0.45 - m.hidB) + 8 * Math.max(0, m.emptyR - 4.5) + 10 * m.cover.filter((d) => d > 4).length + (m.centre ? 0 : 15);
  sc += 80 * Math.abs(m.hidA - m.hidB) + 1.5 * Math.abs(sum(m.oA) - sum(m.oB));
  m.score = sc;
  return m;
}

// ───────────── search ─────────────

/**
 * Incremental search: run(k) checks up to k more candidates (so a UI can yield between chunks).
 * The candidate sequence depends only on config + seed, never on the chunk size.
 */
export function createSearch(config, seed) {
  const cfg = normalizeConfig(config); // idempotent
  const R = rng(seed);
  const Z = dropZones(cfg);
  let best = null;
  let tried = 0;
  let valid = 0;
  return {
    get done() {
      return tried >= cfg.candidates;
    },
    get tried() {
      return tried;
    },
    get total() {
      return cfg.candidates;
    },
    run(k = Infinity) {
      for (let i = 0; i < k && tried < cfg.candidates; i++) {
        tried++;
        const O = genObjectives(cfg, R, Z);
        if (!O) continue;
        const P = genPieces(cfg, R, O);
        if (!P) continue;
        const m = evaluate(cfg, Z, O, P);
        if (!m.ok) continue;
        valid++;
        if (!best || m.score < best.metrics.score) best = { objectives: O, pieces: P, metrics: m };
      }
      return this.done;
    },
    result() {
      if (!best) return null;
      const counter = {};
      const pieces = best.pieces.map((p) => ({ ...p, n: (counter[p.type] = (counter[p.type] || 0) + 1) }));
      return { seed: seed >>> 0, board: { ...cfg.terrain.board }, zones: Z, objectives: best.objectives, pieces, metrics: best.metrics, tried, valid, dropped: droppedBySymmetry(cfg) };
    },
  };
}

/** Best of config.candidates candidates for this seed, or null when no candidate fits / is fully reachable. */
export function generate(config, seed) {
  const s = createSearch(config, seed);
  s.run();
  return s.result();
}

// ───────────── assessment and overlays ─────────────

/** Targets per metric (UI shows ok / warn). Values in inches or shares 0..1. */
export const TARGETS = Object.freeze({ dzVis: 0.08, hidden: 0.35, hiddenDiff: 0.1, emptyR: 5, cover: 4, pathDiff: 1, reach: 0.97 });

export function assessMetrics(m) {
  const T = TARGETS;
  const cov = m.cover.filter((d) => d <= T.cover).length;
  const sa = sum(m.oA);
  const sb = sum(m.oB);
  return [
    { id: 'dzVis', ok: m.dzVis <= T.dzVis, value: m.dzVis },
    { id: 'hidden', ok: m.hidA >= T.hidden && m.hidB >= T.hidden && Math.abs(m.hidA - m.hidB) <= T.hiddenDiff, a: m.hidA, b: m.hidB },
    { id: 'empty', ok: m.emptyR <= T.emptyR, value: m.emptyR },
    { id: 'cover', ok: cov === m.cover.length, value: cov, total: m.cover.length },
    { id: 'paths', ok: Math.abs(sa - sb) <= T.pathDiff, a: sa, b: sb },
    { id: 'reach', ok: m.reach >= T.reach, value: m.reach },
  ];
}

/** 1" cells (centres) outside zone `side` that some position in that zone (1" grid) can see. */
export function visibleFrom(map, side) {
  const { w: W, h: H } = map.board;
  const segs = losSegments(map.pieces);
  const src = samples(map.zones[side], 1);
  const out = [];
  for (let x = 0.5; x < W; x++) {
    for (let y = 0.5; y < H; y++) {
      if (rectDist(x, y, map.zones[side]) === 0) continue;
      for (const p of src) {
        if (!losBlocked([p[0], p[1], x, y], segs)) {
          out.push([x, y]);
          break;
        }
      }
    }
  }
  return out;
}

/** Clear lines between drop-zone positions (2" grid) of A and B: [[ax, ay], [bx, by]][]. */
export function fireLanes(map) {
  const segs = losSegments(map.pieces);
  const a = samples(map.zones.A, 2);
  const b = samples(map.zones.B, 2);
  const out = [];
  for (const p of a) for (const q of b) if (!losBlocked([p[0], p[1], q[0], q[1]], segs)) out.push([p, q]);
  return out;
}

/** Direction(s) of a placed piece for the set-up table: main angle and, for L, the second leg. */
export function pieceDirections(piece, def) {
  const second = SHAPES[def?.shape]?.secondDir;
  return second === undefined ? [piece.a] : [piece.a, (piece.a + second) % 360];
}

/** Where the anchor sits for a shape ('corner' | 'cross' | 'middle' | 'centre' | 'origin'). */
export const anchorOf = (shape) => SHAPES[shape]?.anchor || 'origin';
