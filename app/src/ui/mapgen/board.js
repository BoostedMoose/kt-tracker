// Map generator: SVG board and legend swatches. DOM-free string building; geometry comes from engine/mapgen.js.
// y grows upwards on the table grid, so every y is flipped (Y = H - y) for SVG.
import { escapeHtml } from '../../core/util.js';
import { MARKER } from '../../engine/mapgen.js';

// map colours (zones use the player tokens; markers bone; overlays blood red = "danger: seen")
export const COLORS = Object.freeze({
  floor: '#34322e',
  grid: 'rgba(232, 226, 212, 0.13)',
  grid5: 'rgba(232, 226, 212, 0.34)',
  zoneA: 'rgba(212, 171, 82, 0.26)',
  zoneAEdge: '#d4ab52',
  zoneB: 'rgba(127, 168, 207, 0.26)',
  zoneBEdge: '#7fa8cf',
  marker: '#e8e2d4',
  markerInk: '#1a1712',
  wallInk: '#140d07',
  visible: 'rgba(194, 44, 35, 0.5)',
  lane: 'rgba(255, 120, 108, 0.6)',
  defaultWall: '#9c5f35',
});

const f = (v) => +(+v).toFixed(3);

/** Colour of a terrain piece definition. */
export const pieceColor = (def) => (def && /^#[0-9a-f]{3,8}$/i.test(def.color || '') ? def.color : COLORS.defaultWall);

/** Label position: beside the first wall (outside the L corner), else the anchor. */
function labelPos(p, def) {
  const m = p.walls[0];
  if (!m) return [p.x, p.y];
  const mx = (m[0] + m[2]) / 2;
  const my = (m[1] + m[3]) / 2;
  const dx = m[2] - m[0];
  const dy = m[3] - m[1];
  const l = Math.hypot(dx, dy) || 1;
  let nx = -dy / l;
  let ny = dx / l;
  if (def?.shape === 'L') {
    nx = -nx;
    ny = -ny;
  }
  return [mx + nx * 0.62, my + ny * 0.62];
}

/**
 * @param map    result of engine generate()
 * @param defs   { [pieceId]: normalized piece definition } (codes, colours, shapes)
 * @param opts   { overlay: '' | 'A' | 'B' | 'L', cells: [[x,y]], lanes: [[[x,y],[x,y]]], aria: string }
 */
export function boardSvg(map, defs, { overlay = '', cells = [], lanes = [], aria = '' } = {}) {
  const { w: W, h: H } = map.board;
  const Y = (y) => f(H - y);
  const out = [];
  out.push(`<rect width="${W}" height="${H}" fill="${COLORS.floor}"/>`);
  const zone = (r, fill, edge) => {
    const [x1, y1, x2, y2] = r;
    out.push(`<rect x="${x1}" y="${Y(y2)}" width="${x2 - x1}" height="${y2 - y1}" fill="${fill}"/>`);
    // a strong line on the sides that face the board
    const lines = [];
    if (x1 > 0) lines.push([x1, y1, x1, y2]);
    if (x2 < W) lines.push([x2, y1, x2, y2]);
    if (y1 > 0) lines.push([x1, y1, x2, y1]);
    if (y2 < H) lines.push([x1, y2, x2, y2]);
    for (const [a, b, c, d] of lines) out.push(`<line x1="${a}" y1="${Y(b)}" x2="${c}" y2="${Y(d)}" stroke="${edge}" stroke-width=".08"/>`);
  };
  zone(map.zones.A, COLORS.zoneA, COLORS.zoneAEdge);
  zone(map.zones.B, COLORS.zoneB, COLORS.zoneBEdge);
  if (overlay === 'A' || overlay === 'B') for (const [x, y] of cells) out.push(`<rect x="${x - 0.5}" y="${Y(y + 0.5)}" width="1" height="1" fill="${COLORS.visible}"/>`);
  for (let i = 1; i < W; i++) out.push(`<line x1="${i}" y1="0" x2="${i}" y2="${H}" stroke="${i % 5 ? COLORS.grid : COLORS.grid5}" stroke-width="${i % 5 ? 0.025 : 0.05}"/>`);
  for (let j = 1; j < H; j++) out.push(`<line x1="0" y1="${j}" x2="${W}" y2="${j}" stroke="${j % 5 ? COLORS.grid : COLORS.grid5}" stroke-width="${j % 5 ? 0.025 : 0.05}"/>`);
  const zl = (r, label, cls) => out.push(`<text class="mg-zone ${cls}" x="${(r[0] + r[2]) / 2}" y="${Y((r[1] + r[3]) / 2)}" text-anchor="middle" dominant-baseline="central">${label}</text>`);
  zl(map.zones.A, 'A', 'mg-zone--a');
  zl(map.zones.B, 'B', 'mg-zone--b');
  if (overlay === 'L') for (const [p, q] of lanes) out.push(`<line x1="${p[0]}" y1="${Y(p[1])}" x2="${q[0]}" y2="${Y(q[1])}" stroke="${COLORS.lane}" stroke-width=".05"/>`);
  for (const o of map.objectives) {
    out.push(`<circle cx="${o[0]}" cy="${Y(o[1])}" r="${MARKER.ring}" fill="none" stroke="${COLORS.marker}" stroke-width=".06" stroke-dasharray=".25 .18"/>`);
    out.push(`<circle cx="${o[0]}" cy="${Y(o[1])}" r="${MARKER.r}" fill="${COLORS.marker}" stroke="${COLORS.markerInk}" stroke-width=".07"/>`);
  }
  for (const p of map.pieces) {
    const def = defs[p.type];
    const col = pieceColor(def);
    if (p.footprint) {
      const pts = p.footprint.map(([x, y]) => `${f(x)},${Y(y)}`).join(' ');
      out.push(p.solid ? `<polygon points="${pts}" fill="${col}" fill-opacity=".85" stroke="${COLORS.wallInk}" stroke-width=".1"/>` : `<polygon points="${pts}" fill="${col}" fill-opacity=".22" stroke="${col}" stroke-width=".07" stroke-dasharray=".3 .2"/>`);
    }
    for (const g of p.walls) out.push(`<line x1="${f(g[0])}" y1="${Y(g[1])}" x2="${f(g[2])}" y2="${Y(g[3])}" stroke="${COLORS.wallInk}" stroke-width=".34" stroke-linecap="square"/>`);
    for (const g of p.walls) out.push(`<line x1="${f(g[0])}" y1="${Y(g[1])}" x2="${f(g[2])}" y2="${Y(g[3])}" stroke="${col}" stroke-width=".2" stroke-linecap="square"/>`);
    out.push(`<circle cx="${f(p.x)}" cy="${Y(p.y)}" r=".15" fill="#fff" stroke="${COLORS.wallInk}" stroke-width=".05"/>`);
    const [lx, ly] = p.walls.length ? labelPos(p, def) : [p.x, p.y + 0.5];
    out.push(`<text class="mg-pl" x="${f(lx)}" y="${Y(ly)}" text-anchor="middle" dominant-baseline="central">${escapeHtml((def?.code || p.type) + p.n)}</text>`);
  }
  for (let i = 0; i <= W; i++) out.push(`<text class="mg-ax${i % 5 ? ' mg-ax--odd' : ''}" x="${i}" y="${f(H + 0.75)}" text-anchor="middle">${i}</text>`);
  for (let j = 0; j <= H; j++) out.push(`<text class="mg-ax${j % 5 ? ' mg-ax--odd' : ''}" x="-.35" y="${Y(j)}" text-anchor="end" dominant-baseline="central">${j}</text>`);
  return `<svg class="mg-svg" viewBox="-1.25 -.5 ${W + 1.75} ${H + 1.6}" role="img" aria-label="${escapeHtml(aria)}">${out.join('')}</svg>`;
}

// ───── legend swatches (24 × 24 px) ─────
const sw = (body) => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">${body}</svg>`;

export const swatch = {
  wall: (color) => sw(`<rect width="24" height="24" fill="${COLORS.floor}"/><line x1="4" y1="12" x2="20" y2="12" stroke="${COLORS.wallInk}" stroke-width="7"/><line x1="4" y1="12" x2="20" y2="12" stroke="${color}" stroke-width="4"/>`),
  lShape: (color) => sw(`<rect width="24" height="24" fill="${COLORS.floor}"/><path d="M6 4v14h14" fill="none" stroke="${COLORS.wallInk}" stroke-width="6"/><path d="M6 4v14h14" fill="none" stroke="${color}" stroke-width="3.5"/>`),
  tShape: (color) => sw(`<rect width="24" height="24" fill="${COLORS.floor}"/><path d="M4 12h16M9 5v14" fill="none" stroke="${COLORS.wallInk}" stroke-width="6"/><path d="M4 12h16M9 5v14" fill="none" stroke="${color}" stroke-width="3.5"/>`),
  footprint: (color, solid) => sw(`<rect width="24" height="24" fill="${COLORS.floor}"/>${solid ? `<rect x="4" y="7" width="16" height="10" fill="${color}" fill-opacity=".85" stroke="${COLORS.wallInk}" stroke-width="1.5"/>` : `<rect x="4" y="7" width="16" height="10" fill="${color}" fill-opacity=".22" stroke="${color}" stroke-width="1.2" stroke-dasharray="3 2"/>`}`),
  marker: () => sw(`<rect width="24" height="24" fill="${COLORS.floor}"/><circle cx="12" cy="12" r="5" fill="${COLORS.marker}" stroke="${COLORS.markerInk}" stroke-width="1"/>`),
  ring: () => sw(`<rect width="24" height="24" fill="${COLORS.floor}"/><circle cx="12" cy="12" r="9" fill="none" stroke="${COLORS.marker}" stroke-width="1.2" stroke-dasharray="3 2"/><circle cx="12" cy="12" r="4" fill="${COLORS.marker}"/>`),
  zoneA: () => sw(`<rect width="24" height="24" fill="${COLORS.floor}"/><rect width="24" height="24" fill="${COLORS.zoneA}"/><line x1="0" y1="2" x2="24" y2="2" stroke="${COLORS.zoneAEdge}" stroke-width="2"/>`),
  zoneB: () => sw(`<rect width="24" height="24" fill="${COLORS.floor}"/><rect width="24" height="24" fill="${COLORS.zoneB}"/><line x1="0" y1="2" x2="24" y2="2" stroke="${COLORS.zoneBEdge}" stroke-width="2"/>`),
  grid: () => sw(`<rect width="24" height="24" fill="${COLORS.floor}"/><path d="M6 0v24M12 0v24M18 0v24M0 6h24M0 18h24" stroke="${COLORS.grid}" stroke-width="1"/><path d="M0 12h24" stroke="${COLORS.grid5}" stroke-width="2"/>`),
  anchor: () => sw(`<rect width="24" height="24" fill="${COLORS.floor}"/><circle cx="12" cy="12" r="4" fill="#fff" stroke="${COLORS.wallInk}" stroke-width="1.2"/>`),
  arrow: () => sw(`<rect width="24" height="24" fill="${COLORS.floor}"/><path d="M5 19L18 6M10 6h8v8" fill="none" stroke="#e8e2d4" stroke-width="2"/>`),
  visible: () => sw(`<rect width="24" height="24" fill="${COLORS.floor}"/><rect x="3" y="3" width="18" height="18" fill="${COLORS.visible}"/>`),
  lane: () => sw(`<rect width="24" height="24" fill="${COLORS.floor}"/><path d="M3 21L21 3M3 14L14 3" stroke="${COLORS.lane}" stroke-width="1.5"/>`),
};

/** Legend swatch for a piece definition, by shape. */
export function pieceSwatch(def) {
  const c = pieceColor(def);
  if (def.shape === 'L') return swatch.lShape(c);
  if (def.shape === 'T') return swatch.tShape(c);
  if (def.shape === 'rect' || (!def.walls?.length && def.footprint)) return swatch.footprint(c, def.solid);
  return swatch.wall(c);
}
