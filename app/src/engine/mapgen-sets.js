// Official killzone terrain sets for the map generator (pure data, no DOM). Format: see the header of mapgen.js.
// Every number here is our own measurement from the vector geometry of GW's map PDFs
// (docs/research/killzone-terrain.md §2 and §7): piece outlines ±0.1", and GW states that its map
// diagrams may not match real measurements exactly. Hence confidence 'uncertain' on every set. No GW text or images.
// Heights (`h`, `levels`, `heightSrc`): docs/research/killzone-terrain-heights.md. GW prints none; the few values here are
// community measurements of the upper floors (Volkus strongholds and large ruins, Hivesprawl manufactorum ruins). Every
// other Vantage counts as 2" high (lowest band), and pieces without `h` cannot be seen over.
//
// Custom pieces keep the coordinates exactly as written in the research doc ("research frame": origin = lower-left of
// the piece as drawn on the measured map). `frame` moves the anchor to a physical point of the piece (a wall corner or
// a wall end) and turns the local +x axis onto the main wall, so the set-up table can say "corner here, wall that way":
//   local = rotate(research - origin, -rot)        research = rotate(local, rot) + origin
// Official map layouts (mapgen-layouts.js) are stored in the research frame and converted with the same `frame`.

import { ARMAGEDDON_SET } from './mapgen-layouts-ao2026.js'; // measured from the AO 2026 map pictures

export { ARMAGEDDON_SET };

const r2 = (v) => Math.round(v * 1000) / 1000 || 0; // || 0: no -0

function toLocal([x, y], [ox, oy], rot) {
  const a = (-rot * Math.PI) / 180;
  const dx = x - ox;
  const dy = y - oy;
  return [r2(dx * Math.cos(a) - dy * Math.sin(a)), r2(dx * Math.sin(a) + dy * Math.cos(a))];
}

/** Research-frame geometry → local frame of the piece (walls, footprint, doors, upper level). */
export function reframeGeometry(g, frame) {
  if (!frame) return g;
  const { origin, rot } = frame;
  const seg = (s) => [...toLocal([s[0], s[1]], origin, rot), ...toLocal([s[2], s[3]], origin, rot)];
  const out = { ...g };
  if (g.walls) out.walls = g.walls.map(seg);
  if (g.doors) out.doors = g.doors.map(seg);
  if (g.footprint) out.footprint = g.footprint.map((p) => toLocal(p, origin, rot));
  if (g.upper) out.upper = g.upper.map((p) => toLocal(p, origin, rot));
  return out;
}

const custom = (p) => ({ shape: 'custom', ...reframeGeometry(p, p.frame) });

// confidence + source ids shared by the measured sets (ids as in killzone-terrain.md §1)
const MEASURED = { confidence: 'uncertain', measured: true };

// ───── Killzone: Volkus (30" × 22"), §2.1 / §7.2. Traits: Wahapedia only (core book pages not in the project). ─────
export const VOLKUS_SET = Object.freeze({
  id: 'volkus',
  name: { de: 'Killzone: Volkus', en: 'Killzone: Volkus' },
  ...MEASURED,
  src: ['TYPH-EN#adversary-map-01', 'VOLK-EN#map-2'],
  note: {
    de: 'Stützpunkte und Ruinen mit Mauern, Türen (weiße Striche) und Obergeschoss; Stützpunkt-Gelände L, M, N steht in den Innenhöfen und fehlt hier. Sicht: Mauern, Türen, Stützpunkt-Gebäude und schwere Trümmer blockieren, leichte Trümmer und Ruinenböden nicht.',
    en: 'Strongholds and ruins with walls, doors (white dashes) and upper floor; stronghold terrain L, M, N sits in the courtyards and is left out. Sight: walls, doors, stronghold buildings and heavy rubble block it, light rubble and ruin floors do not.',
  },
  defaults: { symmetric: false, gap: 1.5, edge: 1 },
  pieces: [
    custom({
      id: 'stronghold-a', code: 'A', name: { de: 'Stützpunkt A', en: 'Stronghold A' }, count: 1, pair: 'stronghold-b',
      walls: [[0.11, 7.81, 0.11, 0], [0.11, 0, 5.9, 0], [5.9, 0, 5.9, 7.81]],
      footprint: [[6.01, 7.91], [0, 7.91], [0, 5.43], [1.17, 5.43], [1.98, 4.54], [3.18, 4.54], [4.23, 3.52], [4.23, 2.94], [4.7, 2.43], [6.01, 2.43]],
      doors: [[3.89, 7.81, 5.78, 7.81]],
      frame: { origin: [0.11, 0], rot: 0 }, anchor: 'corner', secondDir: 90,
      blocksLos: true, solid: true, walkable: true, look: 'building', color: '#a8997a', traits: ['heavy', 'vantage', 'ceiling'], h: 5.91, levels: [3], heightSrc: 'community',
    }),
    custom({
      id: 'stronghold-b', code: 'B', name: { de: 'Stützpunkt B', en: 'Stronghold B' }, count: 1,
      walls: [[7.91, 0, 7.91, 7.89], [7.91, 7.89, 0.11, 7.89], [0.11, 7.89, 0.11, 0]],
      footprint: [[2.73, 3.19], [2.73, 4.01], [3.79, 6.1], [3.79, 8], [0, 8], [0, 0], [3.79, 0], [3.79, 2]],
      doors: [[0.11, 2.38, 0.11, 4.27]], upper: [[0, 0], [2.35, 0], [2.35, 2.13], [0, 2.13]],
      frame: { origin: [7.91, 7.89], rot: 180 }, anchor: 'corner', secondDir: 90,
      blocksLos: true, solid: true, walkable: true, look: 'building', color: '#a8997a', traits: ['heavy', 'vantage', 'ceiling'], h: 7.48, levels: [3, 6], heightSrc: 'community',
    }),
    custom({
      id: 'large-ruin-c', code: 'C', name: { de: 'Große Ruine C', en: 'Large ruin C' }, count: 1, pair: 'large-ruin-d',
      walls: [[6.48, 4.24, 0.11, 4.24], [0.11, 4.24, 0.11, 0]],
      footprint: [[0, 4.35], [0, 0.75], [1.23, 0.75], [1.46, 1.03], [3.24, 0.42], [3.48, 0.8], [4.27, 0.21], [4.72, 0.21], [4.89, 0.77], [5.99, 0.39], [5.99, 1.58], [5.59, 2.11], [5.99, 2.86], [5.99, 4.35]],
      doors: [[0.11, 2.1, 0.11, 4.0]],
      frame: { origin: [0.11, 4.24], rot: 270 }, anchor: 'corner', secondDir: 90,
      blocksLos: true, solid: false, look: 'floor', color: '#8f9488', traits: ['heavy', 'vantage', 'ceiling'], levels: [3], heightSrc: 'community',
    }),
    custom({
      id: 'large-ruin-d', code: 'D', name: { de: 'Große Ruine D', en: 'Large ruin D' }, count: 1,
      walls: [[0, 3.75, 5.63, 3.75], [5.63, 3.75, 5.63, 0]],
      footprint: [[3.11, 0.37], [3.47, 0.79], [4.32, 0.37], [5.74, 0.37], [5.74, 3.85], [0, 3.85], [0, 3.41], [0.68, 2.77], [0.92, 3.07], [1.34, 3.07], [1.84, 2.25], [1.84, 1.84], [2.39, 1.65], [2.04, 0.55], [2.2, 0.37]],
      doors: [[3.09, 3.75, 4.99, 3.75]],
      frame: { origin: [5.63, 3.75], rot: 180 }, anchor: 'corner', secondDir: 90,
      blocksLos: true, solid: false, look: 'floor', color: '#8f9488', traits: ['heavy', 'vantage', 'ceiling'], levels: [3], heightSrc: 'community',
    }),
    // E: legs a = 2.79 along +x, b = 5.42 at +90° (the §7.2 table lists them swapped; only this order matches the maps
    // without mirroring, checked on Typhon Adversary 01–06).
    { id: 'small-ruin-e', code: 'E', name: { de: 'Kleine Ruine E', en: 'Small ruin E' }, shape: 'L', params: { a: 2.79, b: 5.42 }, count: 1, pair: 'small-ruin-f', blocksLos: true, color: '#8f9488', traits: ['heavy'] },
    { id: 'small-ruin-f', code: 'F', name: { de: 'Kleine Ruine F', en: 'Small ruin F' }, shape: 'L', params: { a: 4.55, b: 1.44 }, count: 1, blocksLos: true, color: '#8f9488', traits: ['heavy'] },
    { id: 'heavy-rubble-g', code: 'G', name: { de: 'Schwere Trümmer G', en: 'Heavy rubble G' }, shape: 'rect', params: { w: 3.03, d: 1.07 }, count: 1, pair: 'heavy-rubble-h', solid: true, look: 'rubble', color: '#7c6f5e', traits: ['heavy'] },
    { id: 'heavy-rubble-h', code: 'H', name: { de: 'Schwere Trümmer H', en: 'Heavy rubble H' }, shape: 'rect', params: { w: 2.74, d: 0.97 }, count: 1, solid: true, look: 'rubble', color: '#7c6f5e', traits: ['heavy'] },
    { id: 'light-rubble-i', code: 'I', name: { de: 'Leichte Trümmer I', en: 'Light rubble I' }, shape: 'rect', params: { w: 3.56, d: 2.06 }, count: 1, pair: 'light-rubble-j', solid: false, look: 'rubble', color: '#a39377', traits: ['light'] },
    { id: 'light-rubble-j', code: 'J', name: { de: 'Leichte Trümmer J', en: 'Light rubble J' }, shape: 'rect', params: { w: 2.43, d: 0.73 }, count: 1, solid: false, look: 'rubble', color: '#a39377', traits: ['light'] },
    { id: 'light-rubble-k', code: 'K', name: { de: 'Leichte Trümmer K', en: 'Light rubble K' }, shape: 'rect', params: { w: 2.07, d: 0.76 }, count: 1, solid: false, look: 'rubble', color: '#a39377', traits: ['light'] },
  ],
});

// ───── Killzone: Makropolweite / Hivesprawl (30" × 22"), §2.2 / §7.3. Traits official (AO 2026 Tournament Companion).
// Pieces are only known as the bounding rectangle of their map art (no wall lines): coarse.
export const HIVESPRAWL_SET = Object.freeze({
  id: 'hivesprawl',
  name: { de: 'Killzone: Makropolweite', en: 'Killzone: Hivesprawl' },
  ...MEASURED,
  src: ['AOTC-EN#p10-12'],
  note: {
    de: 'Grob: Jedes Teil ist nur als Rechteck seiner Kartengrafik bekannt, ohne Wandlinien. Sicht: Manufactorum-Ruinen, Kondensatorblock und Generatorschrein blockieren als Ganzes (Ruinen sind begehbar), alles andere nicht.',
    en: 'Coarse: every piece is only known as the rectangle of its map art, without wall lines. Sight: manufactorum ruins, capacitor cluster and generator shrine block as a whole (ruins can be entered), everything else does not.',
  },
  defaults: { symmetric: false, gap: 1, edge: 0.75 }, // the full box does not fit reliably with 1.5 / 1
  pieces: [
    { id: 'manufactorum-ruin-a', code: 'A', name: { de: 'Manufactorum-Ruine A', en: 'Manufactorum ruin A' }, shape: 'rect', params: { w: 6.18, d: 4.77 }, count: 1, pair: 'manufactorum-ruin-b', solid: true, walkable: true, look: 'building', color: '#9a8c7a', traits: ['heavy', 'vantage', 'ceiling'], levels: [3], heightSrc: 'community' },
    { id: 'manufactorum-ruin-b', code: 'B', name: { de: 'Manufactorum-Ruine B', en: 'Manufactorum ruin B' }, shape: 'rect', params: { w: 4.84, d: 4.38 }, count: 1, solid: true, walkable: true, look: 'building', color: '#9a8c7a', traits: ['heavy', 'vantage', 'ceiling'], levels: [3], heightSrc: 'community' },
    { id: 'manufactorum-ruin-c', code: 'C', name: { de: 'Manufactorum-Ruine C', en: 'Manufactorum ruin C' }, shape: 'rect', params: { w: 6.18, d: 3.06 }, count: 1, pair: 'manufactorum-ruin-d', solid: true, walkable: true, look: 'building', color: '#9a8c7a', traits: ['heavy', 'vantage', 'ceiling'], levels: [3], heightSrc: 'community' },
    { id: 'manufactorum-ruin-d', code: 'D', name: { de: 'Manufactorum-Ruine D', en: 'Manufactorum ruin D' }, shape: 'rect', params: { w: 6.35, d: 3.17 }, count: 1, solid: true, walkable: true, look: 'building', color: '#9a8c7a', traits: ['heavy', 'vantage', 'ceiling'], levels: [3], heightSrc: 'community' },
    { id: 'ruin-corner-e', code: 'E', name: { de: 'Ruineneck E', en: 'Ruin corner E' }, shape: 'rect', params: { w: 2.88, d: 1.79 }, count: 1, pair: 'ruin-corner-f', solid: false, look: 'floor', color: '#b49a74', traits: ['light'] },
    { id: 'ruin-corner-f', code: 'F', name: { de: 'Ruineneck F', en: 'Ruin corner F' }, shape: 'rect', params: { w: 2.82, d: 1.8 }, count: 1, solid: false, look: 'floor', color: '#b49a74', traits: ['light'] },
    { id: 'ruin-corner-g', code: 'G', name: { de: 'Ruineneck G', en: 'Ruin corner G' }, shape: 'rect', params: { w: 3.01, d: 1.67 }, count: 1, pair: 'ruin-corner-h', solid: false, look: 'floor', color: '#b49a74', traits: ['light'] },
    { id: 'ruin-corner-h', code: 'H', name: { de: 'Ruineneck H', en: 'Ruin corner H' }, shape: 'rect', params: { w: 1.8, d: 1.6 }, count: 1, solid: false, look: 'floor', color: '#b49a74', traits: ['light'] },
    // two art parts: 4.15 × 1.70 (anchor = its centre) and 2.63 × 1.37 whose centre sits 1.32" to one side (same offset on all 6 maps)
    {
      id: 'capacitor-cluster', code: 'I', name: { de: 'Kondensatorblock', en: 'Capacitor cluster' }, shape: 'custom', count: 1, anchor: 'centre',
      footprint: [[-2.075, 0.85], [-2.075, -0.85], [-1.315, -0.85], [-1.315, -2.005], [1.315, -2.005], [1.315, -0.85], [2.075, -0.85], [2.075, 0.85]],
      solid: true, look: 'crate', color: '#6d8794', traits: ['heavy'],
    },
    { id: 'generator-shrine', code: 'J', name: { de: 'Generatorschrein', en: 'Generator shrine' }, shape: 'rect', params: { w: 3.38, d: 2.58 }, count: 1, solid: true, look: 'crate', color: '#b5793f', traits: ['heavy', 'electrified'] },
    // pylon pair incl. cable: 1.88 wide, 3.46–4.56 long depending on the map (4.0 here; layouts use the drawn length)
    { id: 'galvanic-pylon', code: 'K', name: { de: 'Galvanikpylon', en: 'Galvanic pylon' }, shape: 'rect', params: { w: 4, d: 1.88 }, count: 2, solid: false, look: 'pylon', color: '#79a3bf', traits: ['heavy', 'ceiling'] },
    { id: 'shock-array', code: 'L', name: { de: 'Entladungsgitter', en: 'Shock array' }, shape: 'rect', params: { w: 4.83, d: 1.59 }, count: 1, solid: false, look: 'hazard', color: '#d6bd4a', traits: ['electrified', 'obscuring'] },
    { id: 'rockcrete-barricade', code: 'M', name: { de: 'Felsbetonbarrikade', en: 'Rockcrete barricade' }, shape: 'rect', params: { w: 3.7, d: 1.24 }, count: 2, solid: false, look: 'barricade', color: '#9a9a92', traits: ['light'] },
  ],
});

// ───── Killzone: Octarius (legacy, 30" × 22"), §2.5 / §7.5. Walls from AO 2025 map 1. Floor plates of the walls, oil pump
// and scrap piles: clip outlines of the plate art on AO 2025 maps 1–6 (same outline on every map within 0.02"); C, G, H, I
// in a frame centred on the plate, w along +x. These outlines are not symmetric under 180°, so layouts keep 0–360°.
// German piece names: own descriptive names (the German AO 2025 companion was not checked).
export const OCTARIUS_SET = Object.freeze({
  id: 'octarius',
  name: { de: 'Killzone: Octarius', en: 'Killzone: Octarius' },
  ...MEASURED,
  legacy: true,
  src: ['AOTC25#p9'],
  note: {
    de: 'Ältere Killzone (Approved Ops 2025). Schrottmauern mit Türen und Bodenplatte, Ölpumpe und Schrotthaufen als Umriss gemessen. Sicht: Mauern, Türen und Ölpumpe blockieren, Barrikaden und Schrotthaufen nicht; unter die Ölpumpe (Obergeschoss) kann man gehen. Teilenamen sind eigene Namen.',
    en: 'Legacy killzone (Approved Ops 2025). Ramshackle walls with doors and floor plate, oil pump and scrap piles measured as outlines. Sight: walls, doors and the oil pump block it, barricades and scrap piles do not; the oil pump (upper level) can be entered. Piece names are our own.',
  },
  defaults: { symmetric: false, gap: 1.2, edge: 1 }, // asymmetric with 1.5" gaps left few valid candidates
  pieces: [
    custom({
      id: 'ramshackle-wall-a', code: 'A', name: { de: 'Schrottmauer A', en: 'Ramshackle wall A' }, count: 2,
      walls: [[0, 0.66, 0.77, 0.66], [0.77, 0.66, 0.95, 0.31], [0.95, 0.31, 1.31, 0], [1.31, 0, 1.81, 0], [1.81, 0, 2.27, 0.33], [2.27, 0.33, 2.58, 0.33], [2.58, 0.33, 3.66, 0.47], [3.66, 0.47, 3.66, 1.98], [3.66, 1.98, 3.04, 2.53], [3.04, 2.53, 3.04, 4.28], [3.04, 4.28, 3.46, 4.73], [3.46, 4.73, 3.46, 6.57]],
      doors: [[3.04, 2.58, 3.04, 4.24]],
      footprint: [[1.82, 6.24], [1.82, 6.02], [1.35, 5.79], [1.13, 5.79], [1.13, 5.9], [0.87, 5.9], [0.87, 5.63], [0.44, 5.24], [0, 5.24], [0, 3.63], [0.26, 3.63], [0.26, 2.8], [0, 2.8], [0, 0.72], [0.8, 0.72], [0.99, 0.33], [1.38, 0.08], [1.83, 0.08], [2.24, 0.38], [2.57, 0.36], [3.64, 0.53], [3.64, 1.97], [2.95, 2.54], [2.95, 4.31], [3.41, 4.8], [3.41, 6.24]],
      frame: { origin: [0, 0.66], rot: 0 }, anchor: 'end',
      blocksLos: true, solid: false, look: 'floor', color: '#9b6b43', traits: ['heavy', 'vantage', 'ceiling'],
    }),
    custom({
      id: 'ramshackle-wall-b', code: 'B', name: { de: 'Schrottmauer B', en: 'Ramshackle wall B' }, count: 2,
      walls: [[0.23, 6.81, 0.23, 2.56], [0.23, 2.56, 0, 2.56], [0, 2.56, 0, 0], [0, 0, 1.27, 0], [1.27, 0, 1.81, 0.28], [1.81, 0.28, 3.15, 0.28]],
      doors: [[0.23, 2.66, 0.23, 5.11]],
      footprint: [[0.21, 6.81], [0.22, 2.55], [0.05, 2.55], [0.05, 0.06], [1.27, 0.06], [1.81, 0.34], [2.85, 0.35], [2.85, 1.89], [3.14, 2.17], [3.14, 3.21], [2.85, 3.53], [2.84, 4.74], [2.45, 5.4], [2.44, 6.29], [2.24, 6.29], [1.71, 6.82]],
      frame: { origin: [0.23, 6.81], rot: 270 }, anchor: 'end',
      blocksLos: true, solid: false, look: 'floor', color: '#9b6b43', traits: ['heavy', 'vantage', 'ceiling'],
    }),
    { id: 'oil-pump', code: 'C', name: { de: 'Ölpumpe', en: 'Oil pump' }, shape: 'custom', anchor: 'centre', count: 1,
      footprint: [[-2.99, -0.73], [-2.68, -0.73], [-2.25, -1.29], [-2.25, -1.58], [-0.84, -1.58], [-0.84, -2.15], [-0.22, -2.15], [-0.22, -1.58], [-0.22, -1.32], [0.25, -0.84], [0.47, -0.84], [0.47, -0.38], [0.26, -0.38], [0.12, -0.11], [0.12, 1.37], [1.09, 1.37], [1.09, 1.54], [1.82, 1.54], [1.82, 1.37], [2.99, 1.37], [2.99, 2.03], [1.82, 2.03], [1.82, 1.86], [1.09, 1.86], [1.09, 2.03], [0.12, 2.03], [0.12, 2.15], [-2.71, 2.15], [-2.71, 1.39], [-2.52, 1.39], [-2.52, -0.11], [-2.68, -0.49], [-2.99, -0.49]],
      solid: true, walkable: true, look: 'building', color: '#73736a', traits: ['heavy', 'vantage', 'ceiling'] },
    { id: 'barricade-d', code: 'D', name: { de: 'Schrottbarrikade D', en: 'Ramshackle barricade D' }, shape: 'I', params: { l: 6.8 }, count: 1, pair: 'barricade-e', blocksLos: false, look: 'barricade', color: '#b98d4f', traits: ['light'] },
    { id: 'barricade-e', code: 'E', name: { de: 'Schrottbarrikade E', en: 'Ramshackle barricade E' }, shape: 'I', params: { l: 4.99 }, count: 1, blocksLos: false, look: 'barricade', color: '#b98d4f', traits: ['light'] },
    { id: 'barricade-f', code: 'F', name: { de: 'Schrottbarrikade F', en: 'Ramshackle barricade F' }, shape: 'I', params: { l: 5.81 }, count: 1, blocksLos: false, look: 'barricade', color: '#b98d4f', traits: ['light'] },
    { id: 'scrap-pile-g', code: 'G', name: { de: 'Schrotthaufen G', en: 'Scrap pile G' }, shape: 'custom', anchor: 'centre', count: 1,
      footprint: [[2.48, 0.69], [1.84, 1.38], [1.69, 1.45], [0.97, 1.41], [0.29, 1.71], [-2.03, 1.6], [-2.03, 1.35], [-2.32, 1.35], [-2.21, 0.89], [-2.4, 0.67], [-2.54, 0.33], [-2.54, -0.22], [-2.44, -0.52], [-2.08, -1.12], [-1.7, -1.5], [-1.23, -1.71], [-0.66, -1.62], [0.07, -1.37], [0.19, -1.25], [0.22, -1.2], [0.46, -1.18], [0.49, -1.22], [0.74, -1.41], [1.12, -1.6], [1.17, -1.61], [1.76, -1.61], [1.9, -1.46], [1.9, -1.37], [2.27, -1.37], [2.35, -0.1], [2.51, 0.07], [2.55, 0.54]],
      pair: 'scrap-pile-h', solid: false, look: 'rubble', color: '#8a7456', traits: ['light'] },
    { id: 'scrap-pile-h', code: 'H', name: { de: 'Schrotthaufen H', en: 'Scrap pile H' }, shape: 'custom', anchor: 'centre', count: 1,
      footprint: [[-1.99, -1.07], [-1.56, -1.33], [-1.11, -1.33], [-0.74, -1.73], [0.07, -1.7], [0.25, -1.56], [0.76, -1.53], [0.96, -1.64], [1.94, -1.05], [1.75, -0.6], [1.89, -0.23], [1.87, -0.08], [2, -0.02], [1.75, 0.57], [1.52, 0.65], [1.75, 1.23], [1.47, 1.35], [1.55, 1.53], [1.07, 1.73], [0.44, 1.65], [0.36, 1.48], [-0.11, 1.59], [-0.16, 1.6], [-0.31, 1.5], [-0.33, 1.34], [-0.6, 1.39], [-0.83, 1.28], [-1, 1.29], [-1.36, 0.72], [-1.26, 0.6], [-1.48, 0.43], [-1.77, 0.14], [-1.84, 0.06], [-1.96, -0.2], [-1.96, -0.76], [-2, -0.99]],
      solid: false, look: 'rubble', color: '#8a7456', traits: ['light'] },
    { id: 'scrap-pile-i', code: 'I', name: { de: 'Schrotthaufen I', en: 'Scrap pile I' }, shape: 'custom', anchor: 'centre', count: 1,
      footprint: [[-1.23, -0.15], [-1.14, -0.21], [-1.14, -1.24], [-0.29, -1.24], [-0.29, -1.17], [-0.14, -1.19], [0.03, -1.06], [0.87, -1.26], [1.02, -0.66], [1.05, -0.66], [1.31, -0.41], [1.09, -0.16], [1.39, 0.36], [0.82, 0.93], [0.74, 0.92], [0.7, 1.03], [0.63, 1.1], [-0.16, 0.95], [-0.57, 1.26], [-0.73, 1.18], [-1.37, 0.41], [-1.39, 0.13]],
      solid: false, look: 'rubble', color: '#8a7456', traits: ['light'] },
  ],
});

// ───── Killzone: Gruftwelt / Tomb World (606 × 703 mm), §2.3 / §7.4. Grid 7 × 6 cells of 3.81" (96.7 mm), first grid line
// 0.52" from the left and 0.49" from the bottom edge. Walls lie on grid edges: long wall = 2 cells, short wall = 1 cell.
// Wall codes and traits: official (Killzone: Gruftwelt legend); scatter sizes as drawn on the mission maps.
const TOMB_WALL = { shape: 'I', count: 2, blocksLos: true, color: '#7fa08f', traits: ['heavy', 'wall'] };
export const TOMB_WORLD_SET = Object.freeze({
  id: 'tomb-world',
  name: { de: 'Killzone: Gruftwelt', en: 'Killzone: Tomb World' },
  ...MEASURED,
  src: ['TOMBMP#missionskarten-1-6', 'TOMBKZ#p1'],
  board: { w: 27.68, h: 23.86 },
  grid: { cols: 7, rows: 6, cell: 3.81, x0: 0.52, y0: 0.49 },
  note: {
    de: 'Rasterplatte: Wände stehen nur auf Feldkanten (lang = 2 Felder, kurz = 1 Feld). Schotts und Durchbruchspunkte blockieren hier die Sicht (geschlossen). Für Laufwege zählen sie als Durchgang mit Aufschlag: Schott +6 Zoll, Durchbruchspunkt +12 Zoll (Schätzwert für die nötige Aktion). Landezonen und Missionszielmarker sind frei einstellbar, nicht aus den Regeln.',
    en: 'Grid board: walls stand on cell edges only (long = 2 cells, short = 1 cell). Hatchways and breach points block sight here (closed). For paths they count as a way through at extra cost: hatchway +6", breach point +12" (an estimate for the action needed). Drop zones and objective markers are free settings, not taken from the rules.',
  },
  zonesUnverified: true,
  // depth 4.3 = board edge to the first grid line (the one drop zone drawn on the co-op mission maps has this depth)
  defaults: { symmetric: false, gap: 0.5, edge: 0.75, depth: 4.3 },
  pieces: [
    { ...TOMB_WALL, id: 'A1', code: 'A1', name: { de: 'Lange Wand mit Durchbruchspunkt', en: 'Long wall with breach point' }, cells: 2, access: 'breach' },
    { ...TOMB_WALL, id: 'A2', code: 'A2', name: { de: 'Lange Wand mit Säulen', en: 'Long wall with pillars' }, cells: 2 },
    { ...TOMB_WALL, id: 'A3', code: 'A3', name: { de: 'Lange Wand mit Schott', en: 'Long wall with hatchway' }, cells: 2, access: 'hatch' },
    { ...TOMB_WALL, id: 'A4', code: 'A4', name: { de: 'Lange Wand mit Schott und Säulen', en: 'Long wall with hatchway and pillars' }, cells: 2, access: 'hatch' },
    { ...TOMB_WALL, id: 'B1', code: 'B1', name: { de: 'Kurze Wand', en: 'Short wall' }, cells: 1 },
    { ...TOMB_WALL, id: 'B2', code: 'B2', name: { de: 'Kurze Wand mit Durchbruchspunkt', en: 'Short wall with breach point' }, cells: 1, access: 'breach' },
    { ...TOMB_WALL, id: 'B3', code: 'B3', name: { de: 'Kurze Wand mit Schott und Säulen', en: 'Short wall with hatchway and pillars' }, cells: 1, access: 'hatch' },
    { ...TOMB_WALL, id: 'B4', code: 'B4', name: { de: 'Kurze Wand mit Säulen', en: 'Short wall with pillars' }, cells: 1 },
    { id: 'teleport-pad', code: 'T', name: { de: 'Teleporterplattform', en: 'Teleport pad' }, shape: 'disc', params: { r: 1.18 }, count: 2, solid: false, look: 'pad', color: '#5fc79c', traits: ['exposed', 'insignificant', 'vantage'] },
    { id: 'sarcophagus', code: 'C1', name: { de: 'Sarkophag', en: 'Sarcophagus' }, shape: 'rect', params: { w: 3.15, d: 2.44 }, count: 1, solid: false, look: 'crate', color: '#b09358', traits: ['light'] },
    { id: 'debris-c2', code: 'C2', name: { de: 'Trümmer C2', en: 'Debris C2' }, shape: 'rect', params: { w: 2.36, d: 1.77 }, count: 1, pair: 'debris-c3', solid: false, look: 'rubble', color: '#8c867a', traits: ['light'] },
    { id: 'debris-c3', code: 'C3', name: { de: 'Trümmer C3', en: 'Debris C3' }, shape: 'rect', params: { w: 1.85, d: 1.85 }, count: 1, solid: false, look: 'rubble', color: '#8c867a', traits: ['light'] },
    { id: 'debris-c4', code: 'C4', name: { de: 'Trümmer C4', en: 'Debris C4' }, shape: 'rect', params: { w: 1.69, d: 1.69 }, count: 1, pair: 'debris-c5', solid: false, look: 'rubble', color: '#8c867a', traits: ['light'] },
    { id: 'debris-c5', code: 'C5', name: { de: 'Trümmer C5', en: 'Debris C5' }, shape: 'rect', params: { w: 1.5, d: 1.5 }, count: 1, solid: false, look: 'rubble', color: '#8c867a', traits: ['light'] },
  ],
});

/** Official killzone sets in menu order (the MDF set comes first, see mapgen.js). */
export const OFFICIAL_SETS = [VOLKUS_SET, HIVESPRAWL_SET, TOMB_WORLD_SET, ARMAGEDDON_SET, OCTARIUS_SET];
