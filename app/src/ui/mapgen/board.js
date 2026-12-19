// Map generator: SVG board and legend swatches. DOM-free string building; geometry comes from engine/mapgen.js.
// y grows upwards on the table grid, so every y is flipped (Y = H - y) for SVG.
// Pieces are drawn by their `look` (building, floor, crate, rubble, pad, pylon, hazard, barricade) so a map reads like
// the terrain it stands for; walls are a dark line with the piece colour on top, doors white dashes as on GW's maps.
import { escapeHtml } from '../../core/util.js';
import { MARKER, pieceLabel } from '../../engine/mapgen.js';

// map colours (zones use the player tokens; markers bone; overlays blood red = "danger: seen")
export const COLORS = Object.freeze({
  floor: '#34322e',
  grid: 'rgba(232, 226, 212, 0.13)',
  grid5: 'rgba(232, 226, 212, 0.34)',
  cell: 'rgba(232, 226, 212, 0.4)',
  zoneA: 'rgba(212, 171, 82, 0.26)',
  zoneAEdge: '#d4ab52',
  zoneB: 'rgba(127, 168, 207, 0.26)',
  zoneBEdge: '#7fa8cf',
  marker: '#e8e2d4',
  markerInk: '#1a1712',
  wallInk: '#140d07',
  door: '#f2eee4',
  visible: 'rgba(194, 44, 35, 0.5)',
  visibleRgb: '194, 44, 35', // overlay cells are shaded by exposure: open strongest, obscured, in cover weakest
  vantage: '#e6c25e',
  lane: 'rgba(255, 120, 108, 0.6)',
  defaultWall: '#9c5f35',
  omitted: 'rgba(232, 226, 212, 0.55)',
});

const f = (v) => +(+v).toFixed(3);
const COLS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** One palette for every terrain set, by what the terrain does (so MDF, killzones and tournament maps read alike):
 *  Heavy = brass-tan, Light = muted grey-green, hazards = warning yellow, Exposed platforms = teal. */
export const ROLE_COLORS = Object.freeze({ heavy: '#b98f58', light: '#8d9a8f', hazard: '#d6bd4a', exposed: '#5fc79c' });

/** Colour of a terrain piece definition: by its traits; a piece without traits keeps its own colour. */
export function pieceColor(def) {
  const tr = def?.traits || [];
  if (tr.includes('electrified') || tr.includes('obscuring')) return ROLE_COLORS.hazard;
  if (tr.includes('exposed')) return ROLE_COLORS.exposed;
  if (tr.includes('heavy') || tr.includes('wall')) return ROLE_COLORS.heavy;
  if (tr.includes('light')) return ROLE_COLORS.light;
  return def && /^#[0-9a-f]{3,8}$/i.test(def.color || '') ? def.color : COLORS.defaultWall;
}

/** How a piece is drawn: its own `look`, else from its geometry (solid footprint = crate, footprint = floor). */
export function lookOf(def) {
  if (def?.look) return def.look;
  if (def?.shape === 'rect' || def?.shape === 'disc' || (!def?.walls?.length && def?.footprint)) return def?.solid ? 'crate' : 'floor';
  return 'wall';
}

/** Grid cell name for a column / row index (A1 = bottom-left). */
export const cellName = (i, j) => `${COLS[i] || '?'}${j + 1}`;

function centroid(poly) {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p[0];
    y += p[1];
  }
  return [x / poly.length, y / poly.length];
}

/** Label position: footprint centre; else beside the first wall (outside the L corner); else the anchor. */
function labelPos(p, def) {
  if (p.footprint) return centroid(p.footprint);
  const m = p.walls[0];
  if (!m) return [p.x, p.y + 0.5];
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
 * @param map    result of engine generate() or layoutToMap()
 * @param defs   { [pieceId]: normalized piece definition } (codes, colours, shapes, looks)
 * @param opts   { overlay: '' | 'A' | 'B' | 'L', cells: [[x,y]], lanes: [[[x,y],[x,y]]], aria: string }
 */
export function boardSvg(map, defs, { overlay = '', cells = [], lanes = [], areas = [], aria = '' } = {}) {
  const { w: W, h: H } = map.board;
  const Y = (y) => f(H - y);
  const pts = (poly) => poly.map(([x, y]) => `${f(x)},${Y(y)}`).join(' ');
  const line = (g, attrs) => `<line x1="${f(g[0])}" y1="${Y(g[1])}" x2="${f(g[2])}" y2="${Y(g[3])}" ${attrs}/>`;
  const out = [];
  // patterns: rubble stones and hazard stripes (ids unique per board; only one board is on screen)
  out.push(
    '<defs>',
    '<pattern id="mg-pat-rubble" width="0.9" height="0.9" patternUnits="userSpaceOnUse" patternTransform="rotate(17)"><rect x=".08" y=".1" width=".34" height=".26" fill="rgba(20,13,7,.55)"/><rect x=".52" y=".5" width=".28" height=".3" fill="rgba(20,13,7,.45)"/><rect x=".55" y=".08" width=".18" height=".16" fill="rgba(255,250,240,.28)"/><rect x=".12" y=".58" width=".16" height=".18" fill="rgba(255,250,240,.22)"/></pattern>',
    '<pattern id="mg-pat-hazard" width=".6" height=".6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width=".3" height=".6" fill="rgba(20,13,7,.55)"/></pattern>',
    '<pattern id="mg-pat-upper" width=".35" height=".35" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width=".07" height=".35" fill="rgba(255,250,240,.35)"/></pattern>',
    '</defs>',
  );
  out.push(`<rect width="${W}" height="${H}" fill="${COLORS.floor}"/>`);
  const zone = (r, fill, edge) => {
    const [x1, y1, x2, y2] = r;
    out.push(`<rect x="${x1}" y="${Y(y2)}" width="${f(x2 - x1)}" height="${f(y2 - y1)}" fill="${fill}"/>`);
    // a strong line on the sides that face the board
    const lines = [];
    if (x1 > 0) lines.push([x1, y1, x1, y2]);
    if (x2 < W) lines.push([x2, y1, x2, y2]);
    if (y1 > 0) lines.push([x1, y1, x2, y1]);
    if (y2 < H) lines.push([x1, y2, x2, y2]);
    for (const g of lines) out.push(line(g, `stroke="${edge}" stroke-width=".08"`));
  };
  zone(map.zones.A, COLORS.zoneA, COLORS.zoneAEdge);
  zone(map.zones.B, COLORS.zoneB, COLORS.zoneBEdge);
  // cells: [x, y] (seen) or [x, y, exposure] with exposure 1 = open, 0.5 = obscured, 0.3 = in cover
  if (overlay === 'A' || overlay === 'B' || overlay === 'V') for (const [x, y, e = 1] of cells) out.push(`<rect x="${x - 0.5}" y="${Y(y + 0.5)}" width="1" height="1" fill="rgba(${COLORS.visibleRgb}, ${f(0.1 + 0.42 * e)})"/>`);
  const g = map.grid;
  if (g) {
    // grid board: the printed cells, plus a faint 1" grid for measuring scatter
    for (let i = 1; i < W; i++) out.push(`<line x1="${i}" y1="0" x2="${i}" y2="${H}" stroke="${COLORS.grid}" stroke-width=".015"/>`);
    for (let j = 1; j < H; j++) out.push(`<line x1="0" y1="${j}" x2="${W}" y2="${j}" stroke="${COLORS.grid}" stroke-width=".015"/>`);
    for (let i = 0; i <= g.cols; i++) out.push(line([g.x0 + i * g.cell, g.y0, g.x0 + i * g.cell, g.y0 + g.rows * g.cell], `stroke="${COLORS.cell}" stroke-width=".06"`));
    for (let j = 0; j <= g.rows; j++) out.push(line([g.x0, g.y0 + j * g.cell, g.x0 + g.cols * g.cell, g.y0 + j * g.cell], `stroke="${COLORS.cell}" stroke-width=".06"`));
  } else {
    for (let i = 1; i < W; i++) out.push(`<line x1="${i}" y1="0" x2="${i}" y2="${H}" stroke="${i % 5 ? COLORS.grid : COLORS.grid5}" stroke-width="${i % 5 ? 0.025 : 0.05}"/>`);
    for (let j = 1; j < H; j++) out.push(`<line x1="0" y1="${j}" x2="${W}" y2="${j}" stroke="${j % 5 ? COLORS.grid : COLORS.grid5}" stroke-width="${j % 5 ? 0.025 : 0.05}"/>`);
  }
  const zl = (r, label, cls) => out.push(`<text class="mg-zone ${cls}" x="${f((r[0] + r[2]) / 2)}" y="${Y((r[1] + r[3]) / 2)}" text-anchor="middle" dominant-baseline="central">${label}</text>`);
  zl(map.zones.A, 'A', 'mg-zone--a');
  zl(map.zones.B, 'B', 'mg-zone--b');
  if (overlay === 'V') for (const poly of areas) out.push(`<polygon points="${poly.map(([x, y]) => `${f(x)},${f(Y(y))}`).join(' ')}" fill="rgba(230, 194, 94, 0.22)" stroke="${COLORS.vantage}" stroke-width=".12" stroke-dasharray=".35 .2"/>`);
  if (overlay === 'L') for (const [p, q] of lanes) out.push(`<line x1="${p[0]}" y1="${Y(p[1])}" x2="${q[0]}" y2="${Y(q[1])}" stroke="${COLORS.lane}" stroke-width=".05"/>`);
  // terrain on an official map that the set does not model: placeholder outline only
  for (const o of map.omitted || []) {
    const t = `translate(${f(o.x)} ${Y(o.y)}) rotate(${-(o.rot || 0)})`;
    out.push(`<rect class="mg-omitted" transform="${t}" x="${f(-o.w / 2)}" y="${f(-o.d / 2)}" width="${f(o.w)}" height="${f(o.d)}" fill="rgba(232,226,212,.06)" stroke="${COLORS.omitted}" stroke-width=".05" stroke-dasharray=".18 .14"/>`);
    out.push(`<text class="mg-om" x="${f(o.x)}" y="${Y(o.y)}" text-anchor="middle" dominant-baseline="central">${escapeHtml(o.key || '?')}</text>`);
  }
  for (const o of map.objectives) {
    out.push(`<circle cx="${o[0]}" cy="${Y(o[1])}" r="${MARKER.ring}" fill="none" stroke="${COLORS.marker}" stroke-width=".06" stroke-dasharray=".25 .18"/>`);
  }
  const labels = [];
  for (const p of map.pieces) {
    const def = defs[p.type];
    const col = pieceColor(def);
    const look = lookOf(def);
    if (p.footprint) {
      const P = pts(p.footprint);
      if (look === 'building') out.push(`<polygon points="${P}" fill="${col}" fill-opacity=".55" stroke="${COLORS.wallInk}" stroke-width=".09"/>`);
      else if (look === 'crate') out.push(`<polygon points="${P}" fill="${col}" fill-opacity=".9" stroke="${COLORS.wallInk}" stroke-width=".1"/>`);
      else if (look === 'rubble') out.push(`<polygon points="${P}" fill="${col}" fill-opacity="${p.solid ? 0.8 : 0.5}" stroke="${p.solid ? COLORS.wallInk : col}" stroke-width="${p.solid ? 0.08 : 0.06}" stroke-linejoin="round"/><polygon points="${P}" fill="url(#mg-pat-rubble)"/>`);
      else if (look === 'pad') {
        const [cx, cy] = centroid(p.footprint);
        const r = Math.hypot(p.footprint[0][0] - cx, p.footprint[0][1] - cy);
        out.push(`<circle cx="${f(cx)}" cy="${Y(cy)}" r="${f(r)}" fill="${col}" fill-opacity=".25" stroke="${col}" stroke-width=".1"/><circle cx="${f(cx)}" cy="${Y(cy)}" r="${f(r * 0.55)}" fill="none" stroke="${col}" stroke-width=".06"/>`);
      } else if (look === 'hazard') out.push(`<polygon points="${P}" fill="${col}" fill-opacity=".45" stroke="${col}" stroke-width=".07"/><polygon points="${P}" fill="url(#mg-pat-hazard)"/>`);
      else if (look === 'pylon') {
        // two pylons at the short ends, the cable between them
        const fp = p.footprint;
        const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const e1 = mid(fp[0], fp[3]);
        const e2 = mid(fp[1], fp[2]);
        const u = [(e2[0] - e1[0]), (e2[1] - e1[1])];
        const L = Math.hypot(u[0], u[1]) || 1;
        const k = Math.min(0.55, L / 4) / L;
        const c1 = [e1[0] + u[0] * k, e1[1] + u[1] * k];
        const c2 = [e2[0] - u[0] * k, e2[1] - u[1] * k];
        out.push(`<polygon points="${P}" fill="${col}" fill-opacity=".1" stroke="${col}" stroke-width=".04" stroke-dasharray=".2 .15"/>`);
        out.push(line([...c1, ...c2], `stroke="${col}" stroke-width=".08" stroke-dasharray=".12 .08"`));
        for (const c of [c1, c2]) out.push(`<circle cx="${f(c[0])}" cy="${Y(c[1])}" r=".42" fill="${col}" stroke="${COLORS.wallInk}" stroke-width=".07"/>`);
      } else if (look === 'barricade') out.push(`<polygon points="${P}" fill="${col}" fill-opacity=".3" stroke="${col}" stroke-width=".07"/>`);
      else out.push(p.solid ? `<polygon points="${P}" fill="${col}" fill-opacity=".85" stroke="${COLORS.wallInk}" stroke-width=".1"/>` : `<polygon points="${P}" fill="${col}" fill-opacity=".22" stroke="${col}" stroke-width=".07" stroke-dasharray=".3 .2"/>`);
    }
    if (p.upper) out.push(`<polygon points="${pts(p.upper)}" fill="url(#mg-pat-upper)" stroke="rgba(255,250,240,.5)" stroke-width=".04"/>`);
    // walls: barricade-like walls (no sight block) thinner and lighter
    const thin = look === 'barricade' || def?.blocksLos === false;
    for (const w of p.walls) out.push(line(w, `stroke="${COLORS.wallInk}" stroke-width="${thin ? '.24' : '.34'}" stroke-linecap="square"`));
    for (const w of p.walls) out.push(line(w, `stroke="${col}" stroke-width="${thin ? '.12' : '.2'}" stroke-linecap="square"${thin ? ' stroke-dasharray=".35 .12"' : ''}`));
    for (const d of p.doors || []) out.push(line(d, `stroke="${COLORS.door}" stroke-width=".16" stroke-dasharray=".22 .14"`));
    if (def?.access && p.walls[0]) {
      const w = p.walls[0];
      const mx = (w[0] + w[2]) / 2;
      const my = (w[1] + w[3]) / 2;
      const vert = Math.abs(w[0] - w[2]) < 1e-3;
      const hw = 0.45;
      const seg = vert ? [mx, my - hw, mx, my + hw] : [mx - hw, my, mx + hw, my];
      out.push(line(seg, `stroke="${COLORS.door}" stroke-width=".14"${def.access === 'breach' ? ' stroke-dasharray=".1 .08"' : ''}`));
    }
    out.push(`<circle cx="${f(p.x)}" cy="${Y(p.y)}" r=".15" fill="#fff" stroke="${COLORS.wallInk}" stroke-width=".05"/>`);
    const [lx, ly] = labelPos(p, def);
    labels.push(`<text class="mg-pl" x="${f(lx)}" y="${Y(ly)}" text-anchor="middle" dominant-baseline="central">${escapeHtml(pieceLabel(def?.code || p.type, p.n))}</text>`);
  }
  // markers above terrain (official maps put some inside ruins), labels on top of everything
  for (const o of map.objectives) out.push(`<circle cx="${o[0]}" cy="${Y(o[1])}" r="${MARKER.r}" fill="${COLORS.marker}" stroke="${COLORS.markerInk}" stroke-width=".07"/>`);
  out.push(...labels);
  if (g) {
    for (let i = 0; i < g.cols; i++) out.push(`<text class="mg-ax" x="${f(g.x0 + (i + 0.5) * g.cell)}" y="${f(H + 0.75)}" text-anchor="middle">${COLS[i]}</text>`);
    for (let j = 0; j < g.rows; j++) out.push(`<text class="mg-ax" x="-.35" y="${Y(g.y0 + (j + 0.5) * g.cell)}" text-anchor="end" dominant-baseline="central">${j + 1}</text>`);
  } else {
    for (let i = 0; i <= W; i++) out.push(`<text class="mg-ax${i % 5 ? ' mg-ax--odd' : ''}" x="${i}" y="${f(H + 0.75)}" text-anchor="middle">${i}</text>`);
    for (let j = 0; j <= H; j++) out.push(`<text class="mg-ax${j % 5 ? ' mg-ax--odd' : ''}" x="-.35" y="${Y(j)}" text-anchor="end" dominant-baseline="central">${j}</text>`);
  }
  return `<svg class="mg-svg" viewBox="-1.25 -.5 ${f(W + 1.75)} ${f(H + 1.6)}" role="img" aria-label="${escapeHtml(aria)}">${out.join('')}</svg>`;
}

// ───── legend swatches (24 × 24 px) ─────
const sw = (body) => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">${body}</svg>`;
const BG = `<rect width="24" height="24" fill="${COLORS.floor}"/>`;
const STONES = '<rect x="6" y="9" width="4" height="3" fill="rgba(20,13,7,.55)"/><rect x="13" y="13" width="4" height="3" fill="rgba(20,13,7,.45)"/><rect x="14" y="8" width="2" height="2" fill="rgba(255,250,240,.3)"/>';

export const swatch = {
  vantage: () => sw(`${BG}<rect x="4" y="4" width="16" height="16" fill="rgba(230, 194, 94, 0.22)" stroke="${COLORS.vantage}" stroke-width="1.5" stroke-dasharray="3 2"/>`),
  wall: (color) => sw(`${BG}<line x1="4" y1="12" x2="20" y2="12" stroke="${COLORS.wallInk}" stroke-width="7"/><line x1="4" y1="12" x2="20" y2="12" stroke="${color}" stroke-width="4"/>`),
  barricadeWall: (color) => sw(`${BG}<line x1="4" y1="12" x2="20" y2="12" stroke="${COLORS.wallInk}" stroke-width="5"/><line x1="4" y1="12" x2="20" y2="12" stroke="${color}" stroke-width="2.5" stroke-dasharray="5 1.5"/>`),
  lShape: (color) => sw(`${BG}<path d="M6 4v14h14" fill="none" stroke="${COLORS.wallInk}" stroke-width="6"/><path d="M6 4v14h14" fill="none" stroke="${color}" stroke-width="3.5"/>`),
  tShape: (color) => sw(`${BG}<path d="M4 12h16M9 5v14" fill="none" stroke="${COLORS.wallInk}" stroke-width="6"/><path d="M4 12h16M9 5v14" fill="none" stroke="${color}" stroke-width="3.5"/>`),
  footprint: (color, solid) => sw(`${BG}${solid ? `<rect x="4" y="7" width="16" height="10" fill="${color}" fill-opacity=".85" stroke="${COLORS.wallInk}" stroke-width="1.5"/>` : `<rect x="4" y="7" width="16" height="10" fill="${color}" fill-opacity=".22" stroke="${color}" stroke-width="1.2" stroke-dasharray="3 2"/>`}`),
  ruin: (color, building) => sw(`${BG}<rect x="6" y="4" width="14" height="14" fill="${color}" fill-opacity="${building ? 0.55 : 0.22}" ${building ? `stroke="${COLORS.wallInk}" stroke-width="1"` : `stroke="${color}" stroke-width="1" stroke-dasharray="3 2"`}/><path d="M4 4v16h16" fill="none" stroke="${COLORS.wallInk}" stroke-width="5"/><path d="M4 4v16h16" fill="none" stroke="${color}" stroke-width="2.6"/>`),
  building: (color) => sw(`${BG}<rect x="4" y="5" width="16" height="14" fill="${color}" fill-opacity=".55" stroke="${COLORS.wallInk}" stroke-width="1.2"/>`),
  crate: (color) => sw(`${BG}<rect x="4" y="7" width="16" height="10" fill="${color}" fill-opacity=".9" stroke="${COLORS.wallInk}" stroke-width="1.5"/>`),
  rubble: (color, solid) => sw(`${BG}<rect x="4" y="6" width="16" height="12" rx="2" fill="${color}" fill-opacity="${solid ? 0.8 : 0.5}" stroke="${solid ? COLORS.wallInk : color}" stroke-width="1.2"/>${STONES}`),
  pad: (color) => sw(`${BG}<circle cx="12" cy="12" r="8" fill="${color}" fill-opacity=".25" stroke="${color}" stroke-width="1.6"/><circle cx="12" cy="12" r="4.4" fill="none" stroke="${color}" stroke-width="1"/>`),
  hazard: (color) => sw(`${BG}<rect x="3" y="8" width="18" height="8" fill="${color}" fill-opacity=".6" stroke="${color}" stroke-width="1"/><path d="M5 16l6-8M10 16l6-8M15 16l5-7" stroke="rgba(20,13,7,.6)" stroke-width="2"/>`),
  pylon: (color) => sw(`${BG}<line x1="6" y1="12" x2="18" y2="12" stroke="${color}" stroke-width="1.5" stroke-dasharray="2 1.5"/><circle cx="6" cy="12" r="3.4" fill="${color}" stroke="${COLORS.wallInk}" stroke-width="1"/><circle cx="18" cy="12" r="3.4" fill="${color}" stroke="${COLORS.wallInk}" stroke-width="1"/>`),
  barricade: (color) => sw(`${BG}<rect x="3" y="9" width="18" height="6" fill="${color}" fill-opacity=".35" stroke="${color}" stroke-width="1.2"/>`),
  door: () => sw(`${BG}<line x1="4" y1="12" x2="20" y2="12" stroke="${COLORS.door}" stroke-width="3" stroke-dasharray="4 2.5"/>`),
  access: () => sw(`${BG}<line x1="2" y1="12" x2="22" y2="12" stroke="${COLORS.wallInk}" stroke-width="7"/><line x1="2" y1="12" x2="22" y2="12" stroke="#7fa08f" stroke-width="4"/><line x1="8" y1="12" x2="16" y2="12" stroke="${COLORS.door}" stroke-width="3"/>`),
  upper: () => sw(`${BG}<rect x="4" y="4" width="16" height="16" fill="#a8997a" fill-opacity=".55"/><path d="M4 12l8-8M4 20L20 4M12 20l8-8" stroke="rgba(255,250,240,.5)" stroke-width="1.4"/>`),
  omitted: () => sw(`${BG}<rect x="4" y="6" width="16" height="12" fill="none" stroke="${COLORS.omitted}" stroke-width="1.2" stroke-dasharray="3 2"/><text x="12" y="15.5" font-size="9" font-weight="700" text-anchor="middle" fill="${COLORS.omitted}">?</text>`),
  cells: () => sw(`${BG}<path d="M1 1h22v22H1zM12 1v22M1 12h22" fill="none" stroke="${COLORS.cell}" stroke-width="1.5"/><text x="6.5" y="9" font-size="6" text-anchor="middle" fill="#e8e2d4">A</text>`),
  marker: () => sw(`${BG}<circle cx="12" cy="12" r="5" fill="${COLORS.marker}" stroke="${COLORS.markerInk}" stroke-width="1"/>`),
  ring: () => sw(`${BG}<circle cx="12" cy="12" r="9" fill="none" stroke="${COLORS.marker}" stroke-width="1.2" stroke-dasharray="3 2"/><circle cx="12" cy="12" r="4" fill="${COLORS.marker}"/>`),
  zoneA: () => sw(`${BG}<rect width="24" height="24" fill="${COLORS.zoneA}"/><line x1="0" y1="2" x2="24" y2="2" stroke="${COLORS.zoneAEdge}" stroke-width="2"/>`),
  zoneB: () => sw(`${BG}<rect width="24" height="24" fill="${COLORS.zoneB}"/><line x1="0" y1="2" x2="24" y2="2" stroke="${COLORS.zoneBEdge}" stroke-width="2"/>`),
  grid: () => sw(`${BG}<path d="M6 0v24M12 0v24M18 0v24M0 6h24M0 18h24" stroke="${COLORS.grid}" stroke-width="1"/><path d="M0 12h24" stroke="${COLORS.grid5}" stroke-width="2"/>`),
  anchor: () => sw(`${BG}<circle cx="12" cy="12" r="4" fill="#fff" stroke="${COLORS.wallInk}" stroke-width="1.2"/>`),
  arrow: () => sw(`${BG}<path d="M5 19L18 6M10 6h8v8" fill="none" stroke="#e8e2d4" stroke-width="2"/>`),
  visible: () => sw(`${BG}<rect x="3" y="3" width="18" height="18" fill="${COLORS.visible}"/>`),
  lane: () => sw(`${BG}<path d="M3 21L21 3M3 14L14 3" stroke="${COLORS.lane}" stroke-width="1.5"/>`),
};

/** Legend swatch for a piece definition, by look and shape. */
export function pieceSwatch(def) {
  const c = pieceColor(def);
  const look = lookOf(def);
  if (def.shape === 'L') return swatch.lShape(c);
  if (def.shape === 'T') return swatch.tShape(c);
  if (def.walls?.length && def.footprint) return swatch.ruin(c, look === 'building');
  if (look === 'barricade' && def.shape === 'I') return swatch.barricadeWall(c);
  if (swatch[look] && look !== 'wall' && look !== 'floor') return swatch[look](c, def.solid);
  if (def.shape === 'rect' || def.shape === 'disc' || (!def.walls?.length && def.footprint)) return swatch.footprint(c, def.solid);
  return swatch.wall(c);
}
