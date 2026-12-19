// Rule diagrams: scene (plain data) → inline SVG string. DOM-free, so tests can render every scene in Node.
// Own token and marker set, drawn in the map generator's palette (COLORS from mapgen/board.js).
//
//   const { svg, legend, steps } = renderScene(scene, { step: 1, t, dist, num });
//     t(key, params)  → UI string (help.* keys);  dist(n) → "3 Zoll";  num(n) → "2,75"
//   runCheck(scene, check) → boolean            (geometry claims a scene makes; tests assert them)
//
// Scene format (see scenes.js for real examples):
//   { id, refs: ['core/concepts:cover', …], view: 'top' | 'side' | 'dice', w, h (inches), steps?: n,
//     confidence?: 'uncertain' (only if the drawing itself rests on an interpretation), points?: n (numbered pins),
//     checks?: [[kind, …args]], els: [element, …] }
// Coordinates are inches. Top view: x right, y down. Side view: x right, y = height above the killzone floor.
// Every element may carry s: [steps] (visible only in these steps). Values written as { 1: a, 3: b } change per step.
//   op      { id, p: 'a'|'b', x, y, base: 32 (mm), order: 'engage'|'conceal', expended, injured, incap, ghost, label, apl }
//   terrain { id, kind: 'light'|'heavy'|'solid'|'vantage'|'exposed', rect: [x, y, w, h] | line: [x1, y1, x2, y2] }
//           side view: rect = [x, bottom, w, height]
//   zone    { p, rect }                         drop zone tint
//   marker  { id, kind: 'objective'|'mission', x, y }
//   ring    { around: opOrMarkerId, d, style: 'control'|'blast'|'nocover', label: true }
//   sight   { from, to, style: 'valid'|'cover'|'obscured'|'invalid'|'blocked', fan, blockedBy: terrainId, part: 'head' }
//   move    { id, kind: 'move'|'dash'|'charge'|'fallback'|'forbidden'|'climb'|'drop'|'jump', path: [[x, y, label?, side?, [dx, dy]?], …] }
//           label 'auto' = "length → rounded up"; any other string = scene text key (l.<key>)
//   measure { from, to (op id | marker id | terrain id | [x, y]), centers, wrong, off, label }
//   level   { y, x1, x2 }                      side view: dashed reference height
//   pin     { n, at: id | [x, y], off: [dx, dy] }   numbered callout, explained in the points list under the diagram
//   text    { at: [x, y], k, anchor, size }    k = scene text key ("\n" = new line); '@x' = help.common.x; txt = literal (editor)
//   die     { at: [x, y], v, p, kind: 'crit'|'normal'|'fail'|'auto', state: 'discard'|'strike'|'block'|'blocked' }
//   link    { from: [x, y], to: [x, y] }        block pairing between dice

import { COLORS } from '../mapgen/board.js';
import { escapeHtml } from '../../core/util.js';

export const PAL = Object.freeze({
  floor: COLORS.floor,
  grid: COLORS.grid,
  ink: COLORS.wallInk,
  bone: COLORS.marker,
  boneDim: '#c9c2b2',
  markerInk: COLORS.markerInk,
  light: '#b0915c',
  heavy: '#80838c',
  solid: COLORS.defaultWall,
  vantage: COLORS.vantage,
  exposed: '#c9c2b2',
  valid: '#8fc48a',
  cover: '#e2bd63',
  obscured: '#9cbbdc',
  invalid: '#ff8a7f',
  damage: '#e0463c',
  halo: '#141311',
  muted: '#a39d8f',
  brass: '#e2bd63',
});

const SIGHT = {
  valid: { c: PAL.valid, dash: '', w: 0.07 },
  cover: { c: PAL.cover, dash: '.32 .16', w: 0.07 },
  obscured: { c: PAL.obscured, dash: '.06 .14', w: 0.08 },
  invalid: { c: PAL.invalid, dash: '.22 .14', w: 0.06 },
  blocked: { c: PAL.invalid, dash: '', w: 0.06 },
};
const MOVE = {
  move: { c: PAL.bone, dash: '' },
  dash: { c: PAL.bone, dash: '.25 .15' },
  charge: { c: PAL.brass, dash: '' },
  fallback: { c: PAL.obscured, dash: '' },
  forbidden: { c: PAL.invalid, dash: '.2 .14' },
  climb: { c: PAL.bone, dash: '' },
  drop: { c: PAL.bone, dash: '' },
  jump: { c: PAL.brass, dash: '' },
};

const f = (v) => +(+v).toFixed(3);
export const MM_PER_INCH = 25.4;
export const radiusOf = (el) => (el?.t === 'marker' ? (el.kind === 'objective' ? 40 : 20) : el?.base ?? 32) / MM_PER_INCH / 2;
export const FIG_H = 1.25; // side view: figure height in inches (head centre at FIG_H - 0.18)

/** Value at a step: plain values stay; { 1: a, 3: b } → value of the highest key ≤ step. */
export function atStep(v, step) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const keys = Object.keys(v).map(Number).filter((k) => Number.isFinite(k) && k <= step).sort((a, b) => a - b);
  return keys.length ? v[keys[keys.length - 1]] : undefined;
}
export const visibleAt = (el, step) => !el.s || el.s.includes(step);

// ───── geometry (pure, shared with tests) ─────
export const dist = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
const sub = (p, q) => [p[0] - q[0], p[1] - q[1]];
const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
const mul = (p, k) => [p[0] * k, p[1] * k];
const unit = (p) => {
  const l = Math.hypot(p[0], p[1]) || 1;
  return [p[0] / l, p[1] / l];
};
const lerp = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];

/** Edges of a rect [x, y, w, h] or a line [x1, y1, x2, y2] as segments. */
function edgesOf(tr) {
  if (tr.line) return [tr.line];
  const [x, y, w, h] = tr.rect;
  return [[x, y, x + w, y], [x + w, y, x + w, y + h], [x + w, y + h, x, y + h], [x, y + h, x, y]];
}
const inRect = (p, [x, y, w, h]) => p[0] >= x && p[0] <= x + w && p[1] >= y && p[1] <= y + h;

/** Parameter t (0..1) where segment p→q first meets segment a→b, or null. */
function segSeg(p, q, [ax, ay, bx, by]) {
  const r = sub(q, p);
  const s = [bx - ax, by - ay];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  const d = [ax - p[0], ay - p[1]];
  const tt = (d[0] * s[1] - d[1] * s[0]) / den;
  const u = (d[0] * r[1] - d[1] * r[0]) / den;
  return tt >= 0 && tt <= 1 && u >= 0 && u <= 1 ? tt : null;
}

/** First point (as parameter 0..1) where segment p→q touches terrain, or null. */
export function firstHit(p, q, tr) {
  if (tr.rect && inRect(p, tr.rect)) return 0;
  let best = null;
  for (const e of edgesOf(tr)) {
    const tt = segSeg(p, q, e);
    if (tt !== null && (best === null || tt < best)) best = tt;
  }
  return best;
}

function ptSeg(p, [ax, ay, bx, by]) {
  const ab = [bx - ax, by - ay];
  const l2 = ab[0] ** 2 + ab[1] ** 2 || 1;
  const k = Math.max(0, Math.min(1, ((p[0] - ax) * ab[0] + (p[1] - ay) * ab[1]) / l2));
  return [ax + ab[0] * k, ay + ab[1] * k];
}
/** Closest point of a terrain piece to p. */
export function closestOnTerrain(p, tr) {
  if (tr.rect && inRect(p, tr.rect)) return p;
  let best = null;
  for (const e of edgesOf(tr)) {
    const c = ptSeg(p, e);
    if (!best || dist(p, c) < dist(p, best)) best = c;
  }
  return best;
}
/** Farthest corner/end of a terrain piece from p. */
const farthestOnTerrain = (p, tr) => Math.max(...edgesOf(tr).flatMap((e) => [dist(p, [e[0], e[1]]), dist(p, [e[2], e[3]])]));

/** Base-to-base distance (closest points) between two round bases / markers. */
export const edgeDist = (a, b) => dist([a.x, a.y], [b.x, b.y]) - radiusOf(a) - radiusOf(b);

/**
 * Targeting lines (core/concepts:intervening): from one point of the attacker's base (here: the point facing the target)
 * to every facing part of the target's base (the arc between the two tangent points), sampled as n lines.
 */
export function fanLines(a, b, n = 9) {
  const A = [a.x, a.y];
  const B = [b.x, b.y];
  const P = add(A, mul(unit(sub(B, A)), radiusOf(a)));
  const d = dist(P, B);
  const r = radiusOf(b);
  const phi = Math.atan2(P[1] - B[1], P[0] - B[0]);
  const half = Math.acos(Math.min(1, r / d));
  const out = [];
  for (let i = 0; i < n; i++) {
    const ang = phi - half + (2 * half * i) / (n - 1);
    out.push([P, [B[0] + r * Math.cos(ang), B[1] + r * Math.sin(ang)]]);
  }
  return out;
}

/** 'none' | 'some' | 'all': how many targeting lines a terrain piece crosses. */
export function fanCrossing(a, b, tr) {
  const lines = fanLines(a, b, 15);
  const hits = lines.filter(([p, q]) => firstHit(p, q, tr) !== null).length;
  return hits === 0 ? 'none' : hits === lines.length ? 'all' : 'some';
}

/** Length of every segment of a move path. */
export const segLengths = (path) => path.slice(1).map((pt, i) => dist(path[i], pt));
/** Movement cost as the rules count it for straight increments: each increment rounded up to a whole inch. */
export const roundedLength = (path) => segLengths(path).reduce((s, l) => s + Math.ceil(l - 1e-9), 0);

const byId = (scene, id) => scene.els.find((e) => e.id === id);

/** Evaluate one geometry claim of a scene. */
export function runCheck(scene, [kind, ...args]) {
  const el = (id) => {
    const e = byId(scene, id);
    if (!e) throw new Error(`${scene.id}: check refers to unknown element "${id}"`);
    return e;
  };
  const centre = (e) => [e.x, e.y];
  switch (kind) {
    case 'within':
      return edgeDist(el(args[0]), el(args[1])) <= args[2] + 1e-9;
    case 'beyond':
      return edgeDist(el(args[0]), el(args[1])) > args[2] + 1e-9;
    case 'crosses':
      return firstHit(centre(el(args[0])), centre(el(args[1])), el(args[2])) !== null;
    case 'clear':
      return firstHit(centre(el(args[0])), centre(el(args[1])), el(args[2])) === null;
    case 'fan':
      return fanCrossing(el(args[0]), el(args[1]), el(args[2])) === args[3];
    case 'near': {
      const o = el(args[0]);
      return dist(centre(o), closestOnTerrain(centre(o), el(args[1]))) - radiusOf(o) <= args[2] + 1e-9;
    }
    case 'far': {
      const o = el(args[0]);
      return dist(centre(o), closestOnTerrain(centre(o), el(args[1]))) - radiusOf(o) > args[2] + 1e-9;
    }
    case 'whollyNear': {
      const o = el(args[0]);
      return farthestOnTerrain(centre(o), el(args[1])) - radiusOf(o) <= args[2] + 1e-9;
    }
    case 'moveMax':
      return roundedLength(el(args[0]).path) <= args[1];
    case 'moveCost':
      return roundedLength(el(args[0]).path) === args[1];
    case 'height':
      return Math.abs(el(args[0]).y - el(args[1]).y) >= args[2] - 1e-9;
    case 'taller': // side view: terrain height above the floor
      return el(args[0]).rect[3] > args[1];
    case 'whollyIn': {
      const o = el(args[0]);
      const [x, y, w, h] = args[1];
      const r = radiusOf(o);
      return o.x - r >= x && o.x + r <= x + w && o.y - r >= y && o.y + r <= y + h;
    }
    case 'partlyIn': {
      const o = el(args[0]);
      const [x, y, w, h] = args[1];
      const r = radiusOf(o);
      const inside = o.x - r >= x && o.x + r <= x + w && o.y - r >= y && o.y + r <= y + h;
      const touches = o.x + r > x && o.x - r < x + w && o.y + r > y && o.y - r < y + h;
      return touches && !inside;
    }
    default:
      throw new Error(`${scene.id}: unknown check "${kind}"`);
  }
}

// ───── drawing ─────
const halo = `paint-order="stroke" stroke="${PAL.halo}" stroke-width=".14" stroke-linejoin="round"`;
const txt = (x, y, s, { size = 0.36, anchor = 'middle', fill = PAL.bone, weight = 600, cls = 'dg-t' } = {}) => {
  const lines = String(s).split('\n');
  const y0 = y - ((lines.length - 1) * size * 1.15) / 2;
  const spans = lines.map((l, i) => `<tspan x="${f(x)}" y="${f(y0 + i * size * 1.15)}">${escapeHtml(l)}</tspan>`).join('');
  return `<text class="${cls}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" dominant-baseline="central" fill="${fill}" ${halo}>${spans}</text>`;
};
const line = (p, q, c, w, dash = '', extra = '') => `<line x1="${f(p[0])}" y1="${f(p[1])}" x2="${f(q[0])}" y2="${f(q[1])}" stroke="${c}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}${/stroke-linecap/.test(extra) ? '' : ' stroke-linecap="round"'}${extra}/>`;
function arrowHead(p, q, c, size = 0.3) {
  const u = unit(sub(q, p));
  const n = [-u[1], u[0]];
  const b = sub(q, mul(u, size));
  const l = add(b, mul(n, size * 0.55));
  const r = sub(b, mul(n, size * 0.55));
  return `<polygon points="${f(q[0])},${f(q[1])} ${f(l[0])},${f(l[1])} ${f(r[0])},${f(r[1])}" fill="${c}"/>`;
}
const cross = (p, c, s = 0.2, w = 0.08) => line([p[0] - s, p[1] - s], [p[0] + s, p[1] + s], c, w) + line([p[0] - s, p[1] + s], [p[0] + s, p[1] - s], c, w);

/** Order token (own design): ready = bone face, expended = dark face. Engage = triangle, Conceal = closed half-disc. */
export function orderToken(cx, cy, { order = 'engage', expended = false, s = 0.46 } = {}) {
  const face = expended ? '#2b2925' : PAL.bone;
  const ink = expended ? PAL.boneDim : PAL.markerInk;
  const k = s / 0.46;
  const sym =
    order === 'conceal'
      ? `<path d="M${f(cx - 0.14 * k)} ${f(cy - 0.03 * k)}A${f(0.14 * k)} ${f(0.14 * k)} 0 0 0 ${f(cx + 0.14 * k)} ${f(cy - 0.03 * k)}Z" fill="${ink}"/><line x1="${f(cx - 0.16 * k)}" y1="${f(cy - 0.075 * k)}" x2="${f(cx + 0.16 * k)}" y2="${f(cy - 0.075 * k)}" stroke="${ink}" stroke-width="${f(0.035 * k)}"/>`
      : `<path d="M${f(cx - 0.13 * k)} ${f(cy + 0.09 * k)}L${f(cx)} ${f(cy - 0.13 * k)}L${f(cx + 0.13 * k)} ${f(cy + 0.09 * k)}Z" fill="${ink}"/>`;
  return `<rect x="${f(cx - s / 2)}" y="${f(cy - s / 2)}" width="${f(s)}" height="${f(s)}" rx="${f(s * 0.18)}" fill="${face}" stroke="${PAL.ink}" stroke-width="${f(0.04 * k)}"/>${sym}`;
}
const injuredMark = (cx, cy, s = 0.3) => `<path d="M${f(cx)} ${f(cy - s / 2)}L${f(cx + s / 2)} ${f(cy)}L${f(cx)} ${f(cy + s / 2)}L${f(cx - s / 2)} ${f(cy)}Z" fill="${PAL.damage}" stroke="${PAL.ink}" stroke-width=".04"/>`;

function opTop(o, label, aplTag) {
  const r = radiusOf(o);
  const cls = `dg-op dg-op--${o.p === 'b' ? 'b' : 'a'}${o.ghost ? ' dg-op--ghost' : ''}`;
  const parts = [];
  parts.push(`<circle cx="${f(o.x)}" cy="${f(o.y)}" r="${f(r)}" fill="currentColor" fill-opacity="${o.ghost ? 0.08 : 0.26}" stroke="currentColor" stroke-width="${o.ghost ? 0.05 : 0.08}"${o.ghost ? ' stroke-dasharray=".14 .1"' : ''}/>`);
  if (!o.ghost) parts.push(`<circle cx="${f(o.x)}" cy="${f(o.y)}" r="${f(r * 0.66)}" fill="currentColor" fill-opacity=".55"/>`);
  if (label) parts.push(txt(o.x, o.y, label, { size: Math.min(0.36, r * 0.62), fill: o.ghost ? PAL.boneDim : '#fffaf0', weight: 700 }));
  if (!o.ghost && o.order) parts.push(orderToken(o.x + r * 0.78, o.y - r * 0.78, { order: o.order, expended: o.expended }));
  if (o.injured) parts.push(injuredMark(o.x - r * 0.8, o.y - r * 0.8));
  if (o.incap) parts.push(cross([o.x, o.y], PAL.damage, r * 0.7, 0.1));
  if (aplTag) parts.push(txt(o.x, o.y + r + 0.28, aplTag, { size: 0.3, fill: PAL.boneDim }));
  return `<g class="${cls}"${o.incap ? ' opacity=".55"' : ''}>${parts.join('')}</g>`;
}

/** Side view: base + body + head, standing on height y (already flipped to SVG y = Y). */
function opSide(o, Y, label) {
  const r = radiusOf(o);
  const yb = Y;
  const cls = `dg-op dg-op--${o.p === 'b' ? 'b' : 'a'}${o.ghost ? ' dg-op--ghost' : ''}`;
  const op = o.ghost ? 0.1 : 0.5;
  const sw = o.ghost ? ' stroke-dasharray=".12 .08"' : '';
  const body = `M${f(o.x - 0.28)} ${f(yb - 0.1)}L${f(o.x - 0.22)} ${f(yb - 0.86)}Q${f(o.x)} ${f(yb - 0.98)} ${f(o.x + 0.22)} ${f(yb - 0.86)}L${f(o.x + 0.28)} ${f(yb - 0.1)}Z`;
  const parts = [
    `<rect x="${f(o.x - r)}" y="${f(yb - 0.1)}" width="${f(2 * r)}" height=".1" fill="currentColor" fill-opacity="${o.ghost ? 0.15 : 0.6}" stroke="currentColor" stroke-width=".03"${sw}/>`,
    `<path d="${body}" fill="currentColor" fill-opacity="${op}" stroke="currentColor" stroke-width=".05"${sw}/>`,
    `<circle cx="${f(o.x)}" cy="${f(yb - FIG_H + 0.18)}" r=".17" fill="currentColor" fill-opacity="${op}" stroke="currentColor" stroke-width=".05"${sw}/>`,
  ];
  if (!o.ghost && o.order) parts.push(orderToken(o.x + 0.48, yb - FIG_H + 0.2, { order: o.order, expended: o.expended, s: 0.36 }));
  if (label && !o.ghost) parts.push(txt(o.x, yb - 0.48, label, { size: 0.26, fill: '#fffaf0', weight: 700 }));
  return `<g class="${cls}">${parts.join('')}</g>`;
}

function terrainShape(tr, P, side, pid = 'dg') {
  const c = PAL[tr.kind] || PAL.heavy;
  if (tr.line) {
    const p = P(tr.line[0], tr.line[1]);
    const q = P(tr.line[2], tr.line[3]);
    if (tr.kind === 'exposed') return line(p, q, PAL.exposed, 0.06, '.08 .1');
    return line(p, q, PAL.ink, 0.32, '', ' stroke-linecap="square"') + line(p, q, c, 0.18, '', ' stroke-linecap="square"');
  }
  const [x, y, w, h] = tr.rect;
  const [X, Yt] = side ? P(x, y + h) : P(x, y);
  const rect = (fill, op, stroke, sw, extra = '') => `<rect x="${f(X)}" y="${f(Yt)}" width="${f(w)}" height="${f(h)}" fill="${fill}" fill-opacity="${op}" stroke="${stroke}" stroke-width="${sw}"${extra}/>`;
  const pat = (id) => `<rect x="${f(X)}" y="${f(Yt)}" width="${f(w)}" height="${f(h)}" fill="url(#${pid}-${id})"/>`;
  switch (tr.kind) {
    case 'light':
      return rect(c, 0.42, c, 0.06) + pat('pat-light');
    case 'exposed': {
      // razor-wire style zig-zag inside a dotted outline: there, but never in the way
      const n = Math.max(3, Math.round((side ? w : h) / 0.3));
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        pts.push(side || h >= w ? `${f(X + (i % 2 ? w * 0.85 : w * 0.15))},${f(Yt + h * k)}` : `${f(X + w * k)},${f(Yt + (i % 2 ? h * 0.85 : h * 0.15))}`);
      }
      return rect('none', 1, PAL.exposed, 0.04, ' stroke-dasharray=".06 .1"') + `<polyline points="${pts.join(' ')}" fill="none" stroke="${PAL.exposed}" stroke-width=".05"/>`;
    }
    case 'vantage':
      // a platform you can stand on: heavy body, its top a gold "standing level"
      if (side) return rect(PAL.heavy, 0.85, PAL.ink, 0.06) + pat('pat-heavy') + line([X, Yt], [X + w, Yt], PAL.vantage, 0.12, '.3 .12');
      return rect(PAL.vantage, 0.16, PAL.vantage, 0.08, ' stroke-dasharray=".3 .15"') + pat('pat-upper');
    case 'solid':
      return rect(c, 0.9, PAL.ink, 0.1);
    default:
      return rect(c, 0.9, PAL.ink, 0.08) + pat('pat-heavy');
  }
}

function dieShape(d, step, t) {
  const [x, y] = d.at;
  const s = 0.78;
  const state = atStep(d.state, step) || '';
  const pc = d.p === 'b' ? 'b' : 'a';
  const parts = [];
  const faded = state === 'discard' || state === 'blocked';
  const k = d.kind;
  const rect = (extra) => `<rect x="${f(x - s / 2)}" y="${f(y - s / 2)}" width="${s}" height="${s}" rx=".12" ${extra}/>`;
  if (k === 'fail') parts.push(rect(`fill="none" stroke="${PAL.muted}" stroke-width=".05" stroke-dasharray=".1 .07"`));
  else if (k === 'crit') parts.push(rect('fill="currentColor" fill-opacity=".9" stroke="currentColor" stroke-width=".06"'), `<rect x="${f(x - s / 2 + 0.08)}" y="${f(y - s / 2 + 0.08)}" width="${f(s - 0.16)}" height="${f(s - 0.16)}" rx=".07" fill="none" stroke="${PAL.markerInk}" stroke-width=".04"/>`);
  else parts.push(rect('fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width=".07"'));
  if (k === 'auto') {
    // retained without rolling (cover save): shield instead of a number
    parts.push(`<path d="M${f(x)} ${f(y - 0.22)}L${f(x + 0.18)} ${f(y - 0.14)}V${f(y + 0.02)}Q${f(x + 0.16)} ${f(y + 0.17)} ${f(x)} ${f(y + 0.24)}Q${f(x - 0.16)} ${f(y + 0.17)} ${f(x - 0.18)} ${f(y + 0.02)}V${f(y - 0.14)}Z" fill="currentColor"/>`);
  } else parts.push(`<text class="dg-t" x="${f(x)}" y="${f(y + 0.01)}" font-size=".44" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="${k === 'crit' ? PAL.markerInk : k === 'fail' ? PAL.muted : '#fffaf0'}">${escapeHtml(d.v ?? '')}</text>`);
  if (state === 'discard') parts.push(line([x - s / 2, y + s / 2], [x + s / 2, y - s / 2], PAL.muted, 0.06));
  if (state === 'blocked') parts.push(cross([x, y], PAL.bone, 0.26, 0.08));
  const tag = { strike: ['dice.strike', PAL.damage], dmg: ['dice.dmg', PAL.damage], block: ['dice.block', PAL.brass], blocked: ['dice.blocked', PAL.boneDim], discard: ['dice.discard', PAL.muted] }[state];
  const label = tag ? txt(x, y + s / 2 + 0.24, t(`help.${tag[0]}`), { size: 0.26, fill: tag[1] }) : '';
  return `<g class="dg-die dg-op--${pc}"${faded ? ' opacity=".5"' : ''}>${parts.join('')}</g>${label}`;
}

// pattern ids are unique per rendered SVG: a pattern defined in a hidden (collapsed) SVG would not paint elsewhere
const patterns = (pid) =>
  '<defs>' +
  `<pattern id="${pid}-pat-light" width=".3" height=".3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width=".06" height=".3" fill="rgba(255,250,240,.28)"/></pattern>` +
  `<pattern id="${pid}-pat-heavy" width=".26" height=".26" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width=".07" height=".26" fill="rgba(20,13,7,.45)"/><rect width=".26" height=".07" fill="rgba(20,13,7,.45)"/></pattern>` +
  `<pattern id="${pid}-pat-upper" width=".35" height=".35" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width=".07" height=".35" fill="rgba(230,194,94,.4)"/></pattern>` +
  '</defs>';

/**
 * Render a scene at one step.
 * @returns {{ svg: string, legend: string[], steps: number }}  legend = keys (help.legend.<key>) used anywhere in the scene
 */
export function renderScene(scene, { step = 1, t = (k) => k, dist: fmtDist = (n) => `${n}"`, num = (n) => String(+n.toFixed(2)), idPrefix = 'dg', title = '' } = {}) {
  const side = scene.view === 'side';
  const dice = scene.view === 'dice';
  const W = scene.w;
  const H = scene.h;
  const P = side ? (x, y) => [x, H - y] : (x, y) => [x, y];
  const sceneText = (k) => (String(k).startsWith('@') ? t(`help.common.${String(k).slice(1)}`) : t(`help.scenes.${scene.id}.l.${k}`));
  const els = scene.els.filter((e) => visibleAt(e, step));
  const all = new Map(scene.els.filter((e) => e.id).map((e) => [e.id, e]));
  // an id may exist once per step (same op moved between steps): prefer the one visible now
  for (const e of els) if (e.id) all.set(e.id, e);
  const legend = new Set();
  const pid = `${idPrefix}-${scene.id}-${step}`;
  const out = [patterns(pid)];

  // floor
  if (dice) out.push(`<rect width="${W}" height="${H}" fill="#1f1e1b"/>`);
  else if (side) {
    out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#1f1e1b"/>`);
    for (let i = 1; i < H; i++) out.push(line([0, H - i], [W, H - i], COLORS.grid, 0.02));
    out.push(`<rect x="0" y="${H}" width="${W}" height=".35" fill="${PAL.floor}"/>`, line([0, H], [W, H], PAL.boneDim, 0.05));
  } else {
    out.push(`<rect width="${W}" height="${H}" fill="${PAL.floor}"/>`);
    for (let i = 1; i < W; i++) out.push(line([i, 0], [i, H], COLORS.grid, 0.02, '', ' stroke-linecap="butt"'));
    for (let j = 1; j < H; j++) out.push(line([0, j], [W, j], COLORS.grid, 0.02, '', ' stroke-linecap="butt"'));
  }

  const centreOf = (id) => {
    const e = all.get(id);
    if (!e) return null;
    return P(e.x, e.y);
  };
  const headOf = (e) => P(e.x, e.y + FIG_H - 0.18);
  const endPoint = (ref, toward) => {
    // op/marker: point on its edge toward the other end; terrain: closest point; [x, y]: as is
    if (Array.isArray(ref)) return P(ref[0], ref[1]);
    const e = all.get(ref);
    if (!e) return [0, 0];
    if (e.t === 'terrain') {
      const c = closestOnTerrain(toward ? [toward[0], side ? H - toward[1] : toward[1]] : [0, 0], e);
      return P(c[0], c[1]);
    }
    const c = P(e.x, e.y);
    return toward ? add(c, mul(unit(sub(toward, c)), radiusOf(e))) : c;
  };
  const rawCentre = (ref) => (Array.isArray(ref) ? P(ref[0], ref[1]) : all.get(ref)?.t === 'terrain' ? null : centreOf(ref) || [0, 0]);

  for (const e of els) {
    switch (e.t) {
      case 'zone': {
        const [x, y, w, h] = e.rect;
        const col = e.p === 'b' ? COLORS.zoneB : COLORS.zoneA;
        const edge = e.p === 'b' ? COLORS.zoneBEdge : COLORS.zoneAEdge;
        out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${col}" stroke="${edge}" stroke-width=".06" stroke-dasharray=".3 .15"/>`);
        legend.add(e.p === 'b' ? 'zoneB' : 'zoneA');
        break;
      }
      case 'terrain':
        out.push(terrainShape(e, P, side, pid));
        legend.add(`terrain-${e.kind}`);
        break;
      default:
    }
  }
  // rings + level guides under the lines
  for (const e of els) {
    if (e.t === 'ring') {
      const c = all.get(e.around);
      if (!c) continue;
      const [cx, cy] = P(c.x, c.y);
      const r = radiusOf(c) + e.d;
      const style = e.style || 'control';
      const stroke = style === 'blast' ? PAL.brass : style === 'nocover' ? PAL.obscured : PAL.bone;
      const fill = style === 'blast' ? 'rgba(226,189,99,.1)' : style === 'nocover' ? 'rgba(156,187,220,.1)' : 'rgba(232,226,212,.05)';
      out.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="${fill}" stroke="${stroke}" stroke-width=".05" stroke-dasharray=".22 .12"/>`);
      if (e.label) {
        const a = e.labelAngle ?? -60;
        const lp = [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
        out.push(txt(lp[0], lp[1], fmtDist(e.d), { size: 0.3, fill: stroke }));
      }
      legend.add(`ring-${style}`);
    } else if (e.t === 'level') {
      out.push(line(P(e.x1, e.y), P(e.x2, e.y), PAL.vantage, 0.035, '.16 .12'));
    }
  }
  // sight lines
  for (const e of els) {
    if (e.t !== 'sight') continue;
    const a = all.get(e.from);
    const b = all.get(e.to);
    if (!a || !b) continue;
    const st = SIGHT[e.style] || SIGHT.valid;
    legend.add(`sight-${e.style || 'valid'}`);
    if (e.fan && !side) {
      legend.add('fan');
      for (const [p, q] of fanLines(a, b, 9)) out.push(line(p, q, st.c, 0.03, st.dash));
      continue;
    }
    let p;
    let q;
    if (side) {
      p = headOf(a);
      q = e.part === 'base' ? P(b.x, b.y + 0.05) : headOf(b);
    } else {
      const A = P(a.x, a.y);
      const B = P(b.x, b.y);
      p = add(A, mul(unit(sub(B, A)), radiusOf(a)));
      q = sub(B, mul(unit(sub(B, A)), radiusOf(b)));
    }
    if (e.blockedBy) {
      const tr = all.get(e.blockedBy);
      // hit test in scene coordinates (side view: un-flip)
      const un = (pt) => (side ? [pt[0], H - pt[1]] : pt);
      const k = tr ? firstHit(un(p), un(q), tr) : null;
      if (k !== null) {
        const hit = lerp(p, q, k);
        out.push(line(p, hit, st.c, st.w, st.dash));
        out.push(line(hit, q, st.c, 0.03, '.08 .14', ' opacity=".6"'));
        out.push(cross(hit, PAL.invalid, 0.17, 0.08));
        continue;
      }
    }
    out.push(line(p, q, st.c, st.w, st.dash));
    if (e.style === 'invalid') out.push(cross(lerp(p, q, 0.86), PAL.invalid, 0.17, 0.08));
    else out.push(arrowHead(p, q, st.c, 0.26));
  }
  // measures
  for (const e of els) {
    if (e.t !== 'measure') continue;
    const ca = rawCentre(e.from);
    const cb = rawCentre(e.to);
    let p;
    let q;
    if (e.centers) {
      p = ca;
      q = cb;
    } else {
      p = endPoint(e.from, cb || endPoint(e.to));
      q = endPoint(e.to, p);
      if (!Array.isArray(e.from) && all.get(e.from)?.t === 'terrain') p = endPoint(e.from, q);
    }
    let d = dist(p, q);
    const col = e.wrong ? PAL.invalid : PAL.boneDim;
    legend.add(e.wrong ? 'measure-wrong' : 'measure');
    let pp = p;
    let qq = q;
    if (e.off) {
      const n = mul([-(q[1] - p[1]) / (d || 1), (q[0] - p[0]) / (d || 1)], e.off);
      pp = add(p, n);
      qq = add(q, n);
      out.push(line(p, pp, col, 0.025, '.06 .06'), line(q, qq, col, 0.025, '.06 .06'));
    }
    const u = unit(sub(qq, pp));
    const n = [-u[1] * 0.14, u[0] * 0.14];
    out.push(line(pp, qq, col, 0.04, e.wrong ? '.14 .1' : ''));
    out.push(line(sub(pp, n), add(pp, n), col, 0.04), line(sub(qq, n), add(qq, n), col, 0.04));
    const mid = lerp(pp, qq, 0.5);
    const lo = e.labelOff || [0, -0.26];
    const label = e.label ? sceneText(e.label) : fmtDist(num(d));
    out.push(txt(mid[0] + lo[0], mid[1] + lo[1], e.wrong ? `${label} ✕` : label, { size: 0.32, fill: e.wrong ? PAL.invalid : PAL.bone }));
  }
  // moves
  for (const e of els) {
    if (e.t !== 'move') continue;
    const st = MOVE[e.kind] || MOVE.move;
    legend.add(`move-${e.kind || 'move'}`);
    const pts = e.path.map(([x, y]) => P(x, y));
    const w = e.kind === 'charge' || e.kind === 'jump' ? 0.09 : 0.07;
    for (let i = 1; i < pts.length; i++) {
      const last = i === pts.length - 1;
      const q = last ? sub(pts[i], mul(unit(sub(pts[i], pts[i - 1])), 0.12)) : pts[i];
      out.push(line(pts[i - 1], q, st.c, w, st.dash));
      const lab = e.path[i][2];
      if (lab) {
        const segLen = dist(e.path[i - 1], e.path[i]);
        const s = lab === 'auto' ? `${num(segLen)} → ${fmtDist(Math.ceil(segLen - 1e-9))}` : sceneText(lab);
        const mid = lerp(pts[i - 1], pts[i], 0.5);
        const u = unit(sub(pts[i], pts[i - 1]));
        const sideK = e.path[i][3] ?? 1;
        const nrm = [u[1] * 0.32 * sideK, -u[0] * 0.32 * sideK];
        const vertical = Math.abs(u[0]) < 0.2;
        const [ox, oy] = e.path[i][4] || [0, 0]; // optional label nudge in drawing units (x right, y down)
        out.push(txt(mid[0] + ox + (vertical ? 0.2 * sideK : nrm[0]), mid[1] + oy + (vertical ? 0 : nrm[1]), s, { size: 0.3, anchor: vertical ? (sideK > 0 ? 'start' : 'end') : 'middle', fill: st.c }));
      }
    }
    if (pts.length > 1) {
      const a = pts[pts.length - 2];
      const b = pts[pts.length - 1];
      if (e.kind === 'forbidden') out.push(cross(b, PAL.invalid, 0.2, 0.09));
      else out.push(arrowHead(a, b, st.c, 0.3));
    }
  }
  // dice links
  for (const e of els) if (e.t === 'link') out.push(line(e.from, e.to, PAL.brass, 0.05, '.12 .08'));
  // markers, then operatives
  for (const e of els) {
    if (e.t !== 'marker') continue;
    const [cx, cy] = P(e.x, e.y);
    const r = radiusOf(e);
    legend.add(e.kind === 'objective' ? 'objective' : 'mission');
    out.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="${PAL.bone}" stroke="${PAL.markerInk}" stroke-width=".07"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.62)}" fill="none" stroke="${PAL.markerInk}" stroke-width=".05"/>`);
    if (e.kind === 'objective') out.push(`<path d="M${f(cx)} ${f(cy - r * 0.35)}L${f(cx + r * 0.3)} ${f(cy)}L${f(cx)} ${f(cy + r * 0.35)}L${f(cx - r * 0.3)} ${f(cy)}Z" fill="${PAL.markerInk}"/>`);
  }
  for (const e of els) {
    if (e.t !== 'op') continue;
    legend.add(e.p === 'b' ? 'op-b' : 'op-a');
    if (e.ghost) legend.add('ghost');
    else if (e.order) {
      legend.add(e.order === 'conceal' ? 'conceal' : 'engage');
      if (e.expended) legend.add('expended');
    }
    if (e.injured) legend.add('injured');
    if (e.incap) legend.add('incap');
    const aplTag = typeof e.apl === 'number' ? t('help.common.aplTag', { n: e.apl }) : '';
    out.push(side ? opSide(e, H - e.y, e.label) : opTop(e, e.label, aplTag));
  }
  for (const e of els) {
    if (e.t !== 'die') continue;
    legend.add(`die-${e.kind}`);
    out.push(dieShape(e, step, t));
  }
  // labels + pins on top
  for (const e of els) {
    if (e.t === 'text') out.push(txt(e.at[0], e.at[1], e.txt ?? sceneText(e.k), { size: e.size || 0.34, anchor: e.anchor || 'middle', fill: e.color ? PAL[e.color] || e.color : PAL.bone }));
  }
  for (const e of els) {
    if (e.t !== 'pin') continue;
    let at;
    if (Array.isArray(e.at)) at = P(e.at[0], e.at[1]);
    else {
      const o = all.get(e.at);
      if (!o) continue;
      const r = o.t === 'terrain' ? 0 : radiusOf(o);
      const base = o.t === 'terrain' ? P(...closestOnTerrain([o.x ?? 0, o.y ?? 0], o)) : P(o.x, o.y);
      const off = e.off || [-(r + 0.3), r + 0.3];
      at = side && o.t === 'op' ? [base[0] + (e.off?.[0] ?? -0.55), base[1] - FIG_H - (e.off?.[1] ?? 0.1)] : [base[0] + off[0], base[1] + off[1]];
    }
    out.push(`<g class="dg-pin"><circle cx="${f(at[0])}" cy="${f(at[1])}" r=".24" fill="${PAL.brass}" stroke="${PAL.halo}" stroke-width=".06"/>${`<text class="dg-t" x="${f(at[0])}" y="${f(at[1] + 0.01)}" font-size=".3" font-weight="800" text-anchor="middle" dominant-baseline="central" fill="${PAL.markerInk}">${e.n}</text>`}</g>`);
  }

  // legend: everything the whole scene uses (stable across steps)
  for (const e of scene.els) {
    if (e.t === 'terrain') legend.add(`terrain-${e.kind}`);
    if (e.t === 'op') {
      legend.add(e.p === 'b' ? 'op-b' : 'op-a');
      if (e.ghost) legend.add('ghost');
      else if (e.order) legend.add(e.order === 'conceal' ? 'conceal' : 'engage');
      if (e.expended && !e.ghost) legend.add('expended');
      if (e.injured) legend.add('injured');
    }
    if (e.t === 'sight') legend.add(`sight-${e.style || 'valid'}`);
    if (e.t === 'sight' && e.fan) legend.add('fan');
    if (e.t === 'move') legend.add(`move-${e.kind || 'move'}`);
    if (e.t === 'ring') legend.add(`ring-${e.style || 'control'}`);
    if (e.t === 'die') legend.add(`die-${e.kind}`);
    if (e.t === 'measure') legend.add(e.wrong ? 'measure-wrong' : 'measure');
    if (e.t === 'marker') legend.add(e.kind === 'objective' ? 'objective' : 'mission');
    if (e.t === 'zone') legend.add(e.p === 'b' ? 'zoneB' : 'zoneA');
  }

  const pad = 0.25;
  const vb = side ? `${-pad} ${-pad} ${f(W + 2 * pad)} ${f(H + 0.35 + 2 * pad)}` : `${-pad} ${-pad} ${f(W + 2 * pad)} ${f(H + 2 * pad)}`;
  const titleId = `${pid}-title`;
  const svg = `<svg class="dg-svg" viewBox="${vb}" role="img" aria-labelledby="${titleId}" preserveAspectRatio="xMidYMid meet"><title id="${titleId}">${escapeHtml(title)}</title>${out.join('')}</svg>`;
  return { svg, legend: LEGEND_ORDER.filter((k) => legend.has(k)), steps: scene.steps || 1 };
}

export const LEGEND_ORDER = [
  'op-a', 'op-b', 'engage', 'conceal', 'expended', 'injured', 'incap', 'ghost', 'zoneA', 'zoneB',
  'terrain-light', 'terrain-heavy', 'terrain-solid', 'terrain-vantage', 'terrain-exposed', 'objective', 'mission',
  'ring-control', 'ring-blast', 'ring-nocover', 'fan', 'sight-valid', 'sight-cover', 'sight-obscured', 'sight-invalid', 'sight-blocked',
  'move-move', 'move-dash', 'move-charge', 'move-fallback', 'move-forbidden', 'move-climb', 'move-drop', 'move-jump',
  'measure', 'measure-wrong', 'die-normal', 'die-crit', 'die-fail', 'die-auto',
];

/** Small legend swatch (SVG string, 36 × 24 px) for a legend key. */
export function legendSwatch(key) {
  const W = 1.5;
  const H = 1;
  let body = '';
  const op = (o) => opTop({ x: 0.75, y: 0.5, base: 22, ...o }, '', '');
  if (key === 'op-a' || key === 'op-b') body = op({ p: key === 'op-b' ? 'b' : 'a' });
  else if (key === 'engage' || key === 'conceal' || key === 'expended') body = orderToken(0.75, 0.5, { order: key === 'conceal' ? 'conceal' : 'engage', expended: key === 'expended', s: 0.62 });
  else if (key === 'injured') body = injuredMark(0.75, 0.5, 0.5);
  else if (key === 'incap') body = op({ p: 'a', incap: true });
  else if (key === 'ghost') body = op({ p: 'a', ghost: true });
  else if (key === 'zoneA' || key === 'zoneB') body = `<rect x=".15" y=".15" width="1.2" height=".7" fill="${key === 'zoneB' ? COLORS.zoneB : COLORS.zoneA}" stroke="${key === 'zoneB' ? COLORS.zoneBEdge : COLORS.zoneAEdge}" stroke-width=".05" stroke-dasharray=".2 .1"/>`;
  else if (key.startsWith('terrain-')) {
    const kind = key.slice(8);
    body = kind === 'solid' ? terrainShape({ kind, line: [0.2, 0.5, 1.3, 0.5] }, (x, y) => [x, y], false) : terrainShape({ kind, rect: [0.2, 0.2, 1.1, 0.6] }, (x, y) => [x, y], false, `dgsw-${key}`);
  } else if (key === 'objective' || key === 'mission') {
    const r = key === 'objective' ? 0.38 : 0.24;
    body = `<circle cx=".75" cy=".5" r="${r}" fill="${PAL.bone}" stroke="${PAL.markerInk}" stroke-width=".05"/><circle cx=".75" cy=".5" r="${f(r * 0.62)}" fill="none" stroke="${PAL.markerInk}" stroke-width=".04"/>`;
  } else if (key.startsWith('ring-')) {
    const style = key.slice(5);
    const stroke = style === 'blast' ? PAL.brass : style === 'nocover' ? PAL.obscured : PAL.bone;
    body = `<circle cx=".75" cy=".5" r=".38" fill="none" stroke="${stroke}" stroke-width=".05" stroke-dasharray=".16 .09"/>`;
  } else if (key === 'fan') body = [0.25, 0.4, 0.55, 0.7, 0.85].map((y) => line([0.15, 0.5], [1.35, y], PAL.cover, 0.03)).join('');
  else if (key.startsWith('sight-')) {
    const st = SIGHT[key.slice(6)];
    body = line([0.12, 0.5], [1.3, 0.5], st.c, st.w, st.dash) + (key === 'sight-invalid' || key === 'sight-blocked' ? cross([1.15, 0.5], PAL.invalid, 0.14, 0.07) : arrowHead([0.12, 0.5], [1.38, 0.5], st.c, 0.24));
  } else if (key.startsWith('move-')) {
    const st = MOVE[key.slice(5)];
    const pts = key === 'move-climb' ? [[0.4, 0.9], [0.4, 0.15]] : key === 'move-drop' ? [[0.4, 0.1], [0.4, 0.88]] : [[0.12, 0.5], [1.36, 0.5]];
    body = line(pts[0], pts[1], st.c, 0.07, st.dash) + (key === 'move-forbidden' ? cross(pts[1], PAL.invalid, 0.14, 0.07) : arrowHead(pts[0], pts[1], st.c, 0.26));
  } else if (key === 'measure' || key === 'measure-wrong') {
    const c = key === 'measure' ? PAL.boneDim : PAL.invalid;
    body = line([0.15, 0.5], [1.35, 0.5], c, 0.04, key === 'measure' ? '' : '.14 .1') + line([0.15, 0.35], [0.15, 0.65], c, 0.04) + line([1.35, 0.35], [1.35, 0.65], c, 0.04);
  } else if (key.startsWith('die-')) body = dieShape({ at: [0.75, 0.5], v: { 'die-crit': 6, 'die-normal': 4, 'die-fail': 1 }[key] ?? '', p: 'a', kind: key.slice(4) }, 1, () => '');
  return `<svg class="dg-sw dg-op--a" viewBox="0 0 ${W} ${H}" width="36" height="24" aria-hidden="true" focusable="false">${patterns(`dgsw-${key}`)}${body}</svg>`;
}
