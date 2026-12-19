// Map generator (#/map): random, fair boards for the player's own terrain or an official killzone's terrain set
// ("Zufallskarte"), and the official tournament layouts measured from GW's map PDFs ("Turnierkarte").
// Rules-free helper. Geometry, search, layouts and metrics live in engine/mapgen*.js; this file is DOM only.
// Preferences (mode, options, own terrain set, last map number / layout) are stored on this device under
// localStorage "kt.mapgen". URL state: #/map?seed=<n> or #/map?layout=<id>.
import { h, icon, fill } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { setQuery } from '../router.js';
import { toast } from '../components/toast.js';
import { confidenceBadge } from '../components/badges.js';
import {
  createSearch, normalizeConfig, assessMetrics, visibleFrom, fireLanes, vantageView, hasTraits, pieceDirections, anchorOf, pieceLabel, layoutToMap, setDefaults,
  TERRAIN_SETS, MDF_SET, SHAPES, DEFAULTS, DEPLOYS, OBJECTIVE_COUNTS, droppedBySymmetry,
} from '../../engine/mapgen.js';
import { LAYOUTS, PACKS } from '../../engine/mapgen-layouts.js';
import { boardSvg, swatch, pieceSwatch, pieceColor, cellName } from '../mapgen/board.js';

const STORE_KEY = 'kt.mapgen';
const CUSTOM_ID = 'custom';
const CHUNK = 20; // candidates per slice, then yield to the browser
const SPACING = ['gap', 'edge', 'baseR', 'objClear', 'depth', 'candidates'];
const ARROW = { 0: '→', 45: '↗', 90: '↑', 135: '↖', 180: '←', 225: '↙', 270: '↓', 315: '↘' };
const COLS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Inline map icon for the home tile (the shared icon set has none). */
export const MAP_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" focusable="false"><path d="M3 4h18v16H3z"/><path d="M8 4v6M3 14h6M15 20v-7h6"/><circle cx="14" cy="9" r="1.5"/></svg>';

export function mapIcon(cls = '') {
  const span = document.createElement('span');
  span.className = `icon ${cls}`.trim();
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = MAP_ICON;
  return span;
}

// ───── device-local preferences ─────
const clone = (v) => JSON.parse(JSON.stringify(v));

function loadPrefs() {
  const base = { mode: 'random', layoutId: null, setId: MDF_SET.id, custom: null, overlay: '', seed: null, ...setDefaults(MDF_SET) };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    return { ...base, ...(saved && typeof saved === 'object' ? saved : {}) };
  } catch {
    return base;
  }
}

function savePrefs(p) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(p));
  } catch {
    /* private mode / quota: keep working in memory */
  }
}

/** Localized value: plain string or { de, en, … }. */
const loc = (v) => (typeof v === 'string' ? v : v?.[i18n.locale] ?? v?.[i18n.defaultLocale] ?? Object.values(v || {}).find(Boolean) ?? '');
const fmt = (n, d = 1) => i18n.number(Math.round(n * 10 ** d) / 10 ** d);
const inch = (n) => i18n.distance(Math.round(n * 10) / 10);
const pct = (v, d = 0) => t('map.metrics.pct', { n: fmt(v * 100, d) });

function customFrom(set) {
  return { ...clone(set), id: CUSTOM_ID, basedOn: set.id, name: null };
}

const setName = (set) => (set.id === CUSTOM_ID ? t('map.pieces.custom') : loc(set.name));
const setOf = (id) => TERRAIN_SETS.find((s) => s.id === id);
const TRAITS = ['heavy', 'light', 'vantage', 'ceiling', 'accessible', 'exposed', 'insignificant', 'wall', 'electrified', 'obscuring'];
const traitText = (p) => (p.traits || []).filter((k) => TRAITS.includes(k)).map((k) => t(`map.trait.${k}`)).join(', ');

function anchorText(def, name) {
  switch (anchorOf(def)) {
    case 'corner':
      return t('map.anchor.corner', { name });
    case 'cross':
      return t('map.anchor.cross', { name });
    case 'middle':
      return t('map.anchor.middle', { name });
    case 'centre':
      return t('map.anchor.centre', { name });
    case 'end':
      return t('map.anchor.end', { name });
    default:
      return t('map.anchor.origin', { name });
  }
}

/** Sight model of a piece in one phrase (as the generator rates it: blocks, or is intervening for cover / obscuring). */
function sightText(p) {
  const walls = ['L', 'T', 'I'].includes(p.shape) || p.walls?.length > 0;
  if (p.solid && (p.footprint?.length || p.shape === 'rect' || p.shape === 'disc')) return t('map.sight.blocks');
  if (p.blocksLos && walls) return p.footprint?.length ? t('map.sight.walls') : t('map.sight.blocks');
  const tr = p.traits || [];
  if (tr.includes('exposed')) return t('map.sight.exposed');
  if (tr.includes('heavy') || tr.includes('obscuring')) return t('map.sight.obscures');
  return tr.length ? t('map.sight.cover') : t('map.sight.open');
}

/** Known heights of a piece: Vantage levels and top, with where the numbers come from. */
function heightText(p) {
  const parts = [];
  if (p.levels?.length) parts.push(t('map.height.levels', { list: p.levels.map((v) => inch(v)).join(' / ') }));
  if (Number.isFinite(p.h)) parts.push(t('map.height.top', { h: inch(p.h) }));
  if (!parts.length) return '';
  return `${parts.join(', ')} (${t(`map.height.${['official', 'user'].includes(p.heightSrc) ? p.heightSrc : 'community'}`)})`;
}

const deployLabel = (d) => ({ long: t('map.opt.deployLong'), short: t('map.opt.deployShort'), corner: t('map.opt.deployCorner') })[d];

function paramLabel(k) {
  const L = { a: t('map.param.a'), b: t('map.param.b'), m: t('map.param.m'), c: t('map.param.c'), e: t('map.param.e'), l: t('map.param.l'), w: t('map.param.w'), d: t('map.param.d'), r: t('map.param.r'), gap: t('map.param.gap'), edge: t('map.param.edge'), baseR: t('map.param.baseR'), objClear: t('map.param.objClear'), depth: t('map.param.depth'), candidates: t('map.param.candidates') };
  return L[k] || k;
}

/** Measure params shown/edited for a piece: none for custom outlines and grid walls (length = cells). */
const paramsOf = (p, grid) => (grid && p.cells > 0 ? [] : SHAPES[p.shape].params);

const readNum = (input) => {
  const n = parseFloat(String(input.value).replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
};

function select(label, value, options, onChange, cls = '') {
  const sel = h('select', { class: 'input', onChange: () => onChange(sel.value) }, options.map(([v, l]) => h('option', { value: String(v), selected: String(v) === String(value) }, l)));
  return h('label', { class: ['mg-field', cls] }, h('span', { class: 'mg-field__label' }, label), sel);
}

function numField(label, value, { step = 0.1, min = 0, max, name } = {}) {
  const input = h('input', { class: 'input mg-num', type: 'number', inputmode: 'decimal', step, min, max, value: String(value), name });
  return { el: h('label', { class: 'mg-field' }, h('span', { class: 'mg-field__label' }, label), input), input };
}

/** Name of a terrain set plus its "unbestätigt" badge and notes (measured official sets only get the badge). */
function setInfo(set, { note = true } = {}) {
  if (!set) return null;
  const badge = set.confidence ? confidenceBadge(set) : null;
  return h(
    'div',
    { class: 'mg-setinfo' },
    h('p', { class: 'mg-setinfo__head' }, h('strong', {}, setName(set)), badge),
    note && set.note ? h('p', { class: 'muted small' }, loc(set.note)) : null,
    set.measured ? h('p', { class: 'muted small' }, t('map.official.source')) : null,
  );
}

export const mapgenScreen = {
  id: 'map',
  path: '/map',
  nav: 'game',
  render({ el, query, ctx }) {
    ctx.shell.setHeader({ title: t('map.title'), subtitle: t('map.subtitle'), back: '/' });
    const prefs = loadPrefs();
    if (!['random', 'layout'].includes(prefs.mode)) prefs.mode = 'random';
    let map = null; // last result
    let mapCfg = null; // normalized config of that result
    let job = 0;
    let big = false;
    let cache = {};
    let alive = true;
    ctx.onCleanup(() => {
      alive = false;
      job++;
    });

    const currentSet = () => (prefs.setId === CUSTOM_ID && prefs.custom ? prefs.custom : setOf(prefs.setId) || MDF_SET);
    const currentLayout = () => LAYOUTS.find((l) => l.id === prefs.layoutId) || LAYOUTS[0];
    const buildConfig = () => normalizeConfig({ ...prefs, terrain: currentSet() });
    const persist = () => savePrefs(prefs);
    const isLayout = () => prefs.mode === 'layout';

    // ───── elements ─────
    const boardInner = h('div', { class: 'mg-board__inner' });
    const board = h('div', { class: 'mg-board', tabindex: '0', 'aria-label': t('map.title') }, boardInner);
    const status = h('p', { class: 'mg-status small', role: 'status', 'aria-live': 'polite' }, t('map.status.empty'));
    const modeButtons = [
      ['random', t('map.mode.random')],
      ['layout', t('map.mode.layout')],
    ].map(([v, l]) => h('button', { class: 'btn btn--small', type: 'button', 'aria-pressed': String(prefs.mode === v), dataset: { mode: v }, onClick: () => setMode(v) }, l));
    const modeBox = h('div', { class: 'mg-seg mg-mode', role: 'group', 'aria-label': t('map.mode.label') }, modeButtons);
    const layoutBox = h('div', { class: 'mg-layoutpick' });
    const ovButtons = [
      ['', t('map.overlay.none')],
      ['A', t('map.overlay.A')],
      ['B', t('map.overlay.B')],
      ['L', t('map.overlay.L')],
      ['V', t('map.overlay.V')],
    ].map(([v, l]) => h('button', { class: 'btn btn--small', type: 'button', 'aria-pressed': String((prefs.overlay || '') === v), dataset: { ov: v }, onClick: () => setOverlay(v) }, l));
    const zoomBtn = h('button', { class: 'btn btn--small mg-zoom', type: 'button', 'aria-pressed': 'false', onClick: () => toggleZoom() }, t('map.zoomIn'));
    const genBtn = h('button', { class: 'btn btn--primary mg-generate', type: 'button', onClick: () => run(randomSeed()) }, icon('refresh'), t('map.generate'));
    const seedInput = h('input', { class: 'input mg-seed', type: 'number', inputmode: 'numeric', min: '0', step: '1', 'aria-label': t('map.seed'), onKeydown: (e) => e.key === 'Enter' && loadSeed() });
    const loadBtn = h('button', { class: 'btn', type: 'button', onClick: () => loadSeed() }, t('map.load'));
    const seedRow = h('div', { class: 'mg-seedrow' }, h('label', { class: 'mg-field mg-field--grow' }, h('span', { class: 'mg-field__label' }, t('map.seed')), seedInput), loadBtn);
    const legendBox = h('ul', { class: 'mg-legend' });
    const optionsBox = h('div', { class: 'mg-options' });
    const metricsBox = h('div', { class: 'mg-metrics' });
    const setupBox = h('div', { class: 'mg-setup' });
    const piecesBox = h('div', { class: 'mg-pieces' });
    const optionsSection = h('section', {}, h('h2', { class: 'section-title' }, t('map.opt.title')), optionsBox);
    const piecesDetails = h('details', { class: 'panel mg-details' }, h('summary', { class: 'mg-details__summary' }, t('map.pieces.title')), piecesBox);

    fill(
      el,
      h(
        'div',
        { class: 'stack mapgen' },
        h('p', { class: 'muted small mg-intro' }, t('map.intro')),
        h(
          'section',
          { class: 'panel mg-map' },
          modeBox,
          layoutBox,
          board,
          h('div', { class: 'mg-tools' }, h('div', { class: 'mg-seg', role: 'group', 'aria-label': t('map.overlay.label') }, ovButtons), zoomBtn),
          status,
          genBtn,
          seedRow,
        ),
        h('section', {}, h('h2', { class: 'section-title' }, t('map.legend.title')), legendBox),
        optionsSection,
        h('section', {}, h('h2', { class: 'section-title' }, t('map.metrics.title')), metricsBox),
        h('section', {}, h('h2', { class: 'section-title' }, t('map.setup.title')), setupBox),
        piecesDetails,
      ),
    );

    // ───── mode ─────
    function applyMode() {
      const lay = isLayout();
      for (const b of modeButtons) b.setAttribute('aria-pressed', String(b.dataset.mode === prefs.mode));
      layoutBox.hidden = !lay;
      genBtn.hidden = lay;
      seedRow.hidden = lay;
      optionsSection.hidden = lay;
      piecesDetails.hidden = lay;
    }

    function setMode(v) {
      if (prefs.mode === v) return;
      prefs.mode = v;
      persist();
      applyMode();
      if (v === 'layout') showLayout();
      else {
        drawLegend();
        run(prefs.seed ?? randomSeed());
      }
    }

    // ───── generation ─────
    function randomSeed() {
      return (Math.random() * 1e6) | 0; // UI picks the seed; the engine stays deterministic
    }

    function loadSeed() {
      const n = parseInt(seedInput.value, 10);
      run(Number.isFinite(n) && n >= 0 ? n : 0);
    }

    function clearResult(text) {
      status.textContent = text;
      fill(boardInner);
      fill(metricsBox);
      fill(setupBox);
    }

    function run(seed) {
      seed >>>= 0;
      prefs.seed = seed;
      persist();
      seedInput.value = String(seed);
      setQuery({ seed });
      const my = ++job;
      const cfg = buildConfig();
      const search = createSearch(cfg, seed);
      const t0 = performance.now();
      status.textContent = t('map.status.working', { n: 0, total: search.total });
      board.setAttribute('aria-busy', 'true');
      const step = () => {
        if (my !== job || !alive) return;
        search.run(CHUNK);
        if (!search.done) {
          status.textContent = t('map.status.working', { n: search.tried, total: search.total });
          setTimeout(step, 0);
          return;
        }
        board.removeAttribute('aria-busy');
        map = search.result();
        mapCfg = cfg;
        cache = {};
        if (!map) return clearResult(t('map.status.none'));
        status.textContent = t('map.status.done', { seed, total: search.total, valid: map.valid, ms: Math.round(performance.now() - t0) });
        drawAll();
      };
      setTimeout(step, 30);
    }

    function drawAll() {
      drawBoard();
      drawMetrics();
      drawSetup();
      drawLegend();
    }

    // ───── tournament layouts ─────
    function showLayout() {
      job++; // stop a running search
      board.removeAttribute('aria-busy');
      const l = currentLayout();
      prefs.layoutId = l.id;
      persist();
      setQuery({ layout: l.id });
      const set = setOf(l.set);
      drawLayoutPicker(l, set);
      try {
        mapCfg = normalizeConfig({ terrain: set });
        map = layoutToMap(l, set);
      } catch {
        map = null;
      }
      cache = {};
      if (!map) return clearResult(t('map.status.none'));
      status.textContent = t('map.status.layout', { name: loc(l.name), pack: loc(PACKS[l.pack]) });
      drawAll();
    }

    function omittedText(l) {
      const om = l.omitted || [];
      if (!om.length) return null;
      const parts = [];
      const keys = om.filter((o) => o.kind === 'stronghold-terrain').map((o) => o.key);
      if (keys.length) parts.push(t('map.layout.strongholdTerrain', { keys: keys.join(', ') }));
      const inf = om.filter((o) => o.kind === 'infestation').length;
      if (inf) parts.push(t('map.layout.infestation', { n: inf }));
      return t('map.layout.omitted', { list: parts.join('; ') });
    }

    function drawLayoutPicker(l, set) {
      const zones = [...new Set(LAYOUTS.map((x) => x.set))];
      const maps = LAYOUTS.filter((x) => x.set === l.set);
      const mixed = new Set(maps.map((x) => x.pack)).size > 1; // several map packs for one killzone: name the pack
      fill(
        layoutBox,
        h(
          'div',
          { class: 'mg-grid' },
          select(t('map.layout.killzone'), l.set, zones.map((id) => [id, loc(setOf(id)?.name) || id]), (v) => {
            prefs.layoutId = LAYOUTS.find((x) => x.set === v)?.id;
            showLayout();
          }),
          select(t('map.layout.map'), l.id, maps.map((x) => [x.id, mixed ? `${loc(x.name)} · ${loc(PACKS[x.pack])}` : loc(x.name)]), (v) => {
            prefs.layoutId = v;
            showLayout();
          }),
        ),
        h(
          'div',
          { class: 'mg-setinfo' },
          h('p', { class: 'mg-setinfo__head' }, h('strong', {}, `${loc(l.name)} · ${loc(PACKS[l.pack])}`), confidenceBadge(l)),
          h('p', { class: 'muted small' }, t('map.layout.note')),
          l.inferred?.length ? h('p', { class: 'muted small' }, t('map.layout.inferred', { zones: l.inferred.join(', ') })) : null,
          omittedText(l) ? h('p', { class: 'muted small' }, omittedText(l)) : null,
          h('p', { class: 'muted small' }, t('map.layout.src', { src: l.src, set: setName(set) })),
        ),
      );
    }

    // ───── board + overlay ─────
    function defsOf(cfg) {
      return Object.fromEntries(cfg.terrain.pieces.map((p) => [p.id, p]));
    }

    function drawBoard() {
      if (!map) return;
      const ov = prefs.overlay || '';
      const opts = { overlay: ov, aria: t(map.grid ? 'map.boardAriaGrid' : 'map.boardAria', { w: fmt(map.board.w, 2), h: fmt(map.board.h, 2) }) };
      if (ov === 'A' || ov === 'B') opts.cells = cache[ov] || (cache[ov] = visibleFrom(map, ov));
      if (ov === 'L') opts.lanes = cache.L || (cache.L = fireLanes(map));
      if (ov === 'V') Object.assign(opts, cache.V || (cache.V = vantageView(map)));
      boardInner.innerHTML = boardSvg(map, defsOf(mapCfg), opts);
    }

    function setOverlay(v) {
      prefs.overlay = v;
      persist();
      for (const b of ovButtons) b.setAttribute('aria-pressed', String(b.dataset.ov === v));
      drawBoard();
    }

    function toggleZoom() {
      big = !big;
      board.classList.toggle('is-big', big);
      zoomBtn.setAttribute('aria-pressed', String(big));
      zoomBtn.textContent = big ? t('map.zoomOut') : t('map.zoomIn');
    }

    // ───── legend ─────
    function legendItem(svg, label, sub) {
      return h('li', { class: 'mg-legend__item' }, h('span', { class: 'mg-legend__sw', html: svg }), h('span', { class: 'mg-legend__text' }, label, sub ? h('span', { class: 'mg-legend__sub' }, sub) : null));
    }

    function drawLegend() {
      const cfg = (isLayout() || map) && mapCfg ? mapCfg : buildConfig();
      const grid = cfg.terrain.grid;
      const shown = isLayout() && map ? new Set(map.pieces.map((p) => p.type)) : null;
      const pieces = cfg.terrain.pieces.filter((p) => (shown ? shown.has(p.id) : p.count > 0));
      const items = pieces.map((p) => {
        const dims = grid && p.cells > 0 ? t('map.legend.cellsN', { n: p.cells }) : paramsOf(p, grid).map(([k]) => fmt(p.params[k], 2)).join(' × ');
        const sub = [sightText(p), traitText(p), heightText(p)].filter(Boolean).join(' · ');
        return legendItem(pieceSwatch(p), `${p.code} · ${loc(p.name)}${dims ? ` (${dims})` : ''}`, sub);
      });
      const has = (k) => pieces.some((p) => p[k]?.length || (k === 'access' && p.access));
      fill(
        legendBox,
        items,
        has('doors') ? legendItem(swatch.door(), t('map.legend.door')) : null,
        has('upper') ? legendItem(swatch.upper(), t('map.legend.upper')) : null,
        has('access') ? legendItem(swatch.access(), t('map.legend.access')) : null,
        map?.omitted?.length ? legendItem(swatch.omitted(), t('map.legend.omitted')) : null,
        legendItem(swatch.marker(), t('map.legend.marker')),
        legendItem(swatch.ring(), t('map.legend.ring')),
        legendItem(swatch.zoneA(), t('map.legend.zoneA')),
        legendItem(swatch.zoneB(), t('map.legend.zoneB')),
        grid ? legendItem(swatch.cells(), t('map.legend.cells', { cell: fmt(grid.cell, 2), last: COLS[grid.cols - 1], rows: grid.rows })) : legendItem(swatch.grid(), t('map.legend.grid')),
        legendItem(swatch.anchor(), t('map.legend.anchor')),
        legendItem(swatch.arrow(), t('map.legend.arrow')),
        legendItem(swatch.visible(), t(map && hasTraits(map.pieces) ? 'map.legend.visibleLevels' : 'map.legend.visible')),
        map?.pieces.some((p) => p.upper || p.traits?.includes('vantage')) ? legendItem(swatch.vantage(), t('map.legend.vantage')) : null,
        legendItem(swatch.lane(), t('map.legend.lane')),
      );
    }

    // ───── options ─────
    function drawOptions() {
      const set = currentSet();
      const sets = [...TERRAIN_SETS.map((s) => [s.id, s.legacy ? t('map.opt.legacySet', { name: loc(s.name) }) : loc(s.name)]), [CUSTOM_ID, t('map.pieces.custom')]];
      fill(
        optionsBox,
        h(
          'div',
          { class: 'mg-grid' },
          select(t('map.opt.terrain'), prefs.setId, sets, (v) => {
            if (v === CUSTOM_ID && !prefs.custom) prefs.custom = customFrom(currentSet());
            prefs.setId = v;
            // the set's own defaults (gaps, layout) replace the previous set's
            const D = setDefaults(currentSet());
            for (const k of [...SPACING, 'symmetric', 'climbWalls']) prefs[k] = D[k];
            changed();
          }, 'mg-field--wide'),
          select(t('map.opt.deploy'), prefs.deploy, DEPLOYS.map((d) => [d, deployLabel(d)]), (v) => {
            prefs.deploy = v;
            changed();
          }),
          select(t('map.opt.objectives'), prefs.objectives, OBJECTIVE_COUNTS.map((n) => [n, String(n)]), (v) => {
            prefs.objectives = +v;
            changed();
          }),
          select(t('map.opt.layout'), prefs.symmetric ? '1' : '0', [['1', t('map.opt.sym')], ['0', t('map.opt.asym')]], (v) => {
            prefs.symmetric = v === '1';
            changed();
          }),
          // only where it matters: the set has sight-blocking walls of a known height up to 3"
          set.pieces.some((q) => q.blocksLos !== false && q.h > 0 && q.h <= 3 && q.count > 0)
            ? select(t('map.opt.climbWalls'), prefs.climbWalls ? '1' : '0', [['0', t('map.opt.climbNo')], ['1', t('map.opt.climbYes')]], (v) => {
              prefs.climbWalls = v === '1';
              changed();
            }, 'mg-field--wide')
            : null,
          set.grid
            ? null
            : select(t('map.opt.angle'), prefs.angleStep, [[45, t('map.opt.angle45')], [90, t('map.opt.angle90')]], (v) => {
              prefs.angleStep = +v;
              changed();
            }),
        ),
        set.confidence || set.measured ? setInfo(set) : set.note && h('p', { class: 'muted small mg-note' }, loc(set.note)),
      );
    }

    function changed() {
      persist();
      drawOptions();
      drawPieces();
      drawLegend();
      run(prefs.seed ?? randomSeed());
    }

    // ───── metrics ─────
    function drawMetrics() {
      const m = map.metrics;
      const val = {
        dzVis: (r) => pct(r.value, 1),
        hidden: (r) => t('map.metrics.pair', { a: pct(r.a), b: pct(r.b) }),
        empty: (r) => t('map.metrics.radius', { r: inch(r.value) }),
        cover: (r) => t('map.metrics.of', { n: r.value, total: r.total }),
        paths: (r) => t('map.metrics.pair', { a: inch(r.a), b: inch(r.b) }),
        reach: (r) => pct(r.value),
        vantage: (r) => t('map.metrics.pair', { a: pct(r.a), b: pct(r.b) }),
        objExp: (r) => t('map.metrics.pair', { a: pct(r.a), b: pct(r.b) }),
      };
      const label = { dzVis: t('map.metrics.dzVis'), hidden: t('map.metrics.hidden'), empty: t('map.metrics.empty'), cover: t('map.metrics.cover'), paths: t('map.metrics.paths'), reach: t('map.metrics.reach'), vantage: t('map.metrics.vantage'), objExp: t('map.metrics.objExp') };
      const rich = hasTraits(map.pieces);
      const hint = { vantage: t('map.metrics.vantageHint') + ' ' + t(m.vantage?.assumed ? 'map.metrics.vantageAssumed' : 'map.metrics.vantageKnown'), objExp: t('map.metrics.objExpHint'), dzVis: t(rich ? 'map.metrics.dzVisHintRich' : 'map.metrics.dzVisHint'), hidden: t(rich ? 'map.metrics.hiddenHintRich' : 'map.metrics.hiddenHint'), empty: t('map.metrics.emptyHint'), cover: t('map.metrics.coverHint'), paths: t('map.metrics.pathsHint'), reach: isLayout() ? t('map.metrics.reachHintLayout') : t('map.metrics.reachHint', { gap: inch(mapCfg.gap) }) };
      const row = (ok, name, value, text) =>
        h('div', { class: ['mg-metric', ok ? 'is-ok' : 'is-warn'] }, h('span', { class: 'mg-metric__dot', 'aria-hidden': 'true' }), h('span', { class: 'visually-hidden' }, ok ? t('map.metrics.ok') : t('map.metrics.warn')), h('strong', { class: 'mg-metric__name' }, name), h('span', { class: 'mg-metric__val' }, value), h('span', { class: 'mg-metric__hint' }, text));
      const rows = assessMetrics(m).map((r) => row(r.ok, label[r.id], val[r.id](r), r.unreachable ? t('map.metrics.unreachable', { n: r.unreachable }) + ' ' + hint[r.id] : hint[r.id]));
      const dropped = isLayout() ? [] : droppedBySymmetry(mapCfg);
      if (dropped.length) {
        const names = dropped.map((id) => loc(mapCfg.terrain.pieces.find((p) => p.id === id)?.name) || id).join(', ');
        rows.push(row(false, t('map.metrics.dropped'), '', t('map.metrics.droppedHint', { names })));
      }
      fill(metricsBox, rows);
    }

    // ───── set-up table ─────
    const xy = (x, y) => `${fmt(x)} | ${fmt(y)}`;
    const COLL = (i) => COLS[i] || '?';

    /** Position text: grid walls by their cell edge, everything else by its anchor (plus the cell on grid boards). */
    function posText(p) {
      const g = map.grid;
      if (g && p.edge) {
        const [i, j, o, n] = p.edge;
        if (o === 'h') return t('map.grid.h', { a: j, b: j + 1, cols: n > 1 ? `${COLL(i)}–${COLL(i + n - 1)}` : COLL(i) });
        return t('map.grid.v', { a: COLL(i - 1), b: COLL(i), rows: n > 1 ? `${j + 1}–${j + n}` : String(j + 1) });
      }
      if (g) {
        const i = Math.floor((p.x - g.x0) / g.cell);
        const j = Math.floor((p.y - g.y0) / g.cell);
        if (i >= 0 && j >= 0 && i < g.cols && j < g.rows) return `${xy(p.x, p.y)} (${cellName(i, j)})`;
      }
      return xy(p.x, p.y);
    }

    function dirText(p, def) {
      if (p.edge) return p.edge[2] === 'h' ? t('map.grid.dirH') : t('map.grid.dirV');
      return pieceDirections(p, def).map((a) => `${ARROW[a] || ''} ${fmt(a)}°`.trim()).join(' + ');
    }

    function setupText() {
      const defs = defsOf(mapCfg);
      const head = isLayout()
        ? t('map.setup.copyHeadLayout', { name: loc(currentLayout().name), pack: loc(PACKS[currentLayout().pack]), terrain: setName(mapCfg.terrain) })
        : t('map.setup.copyHead', { seed: map.seed, w: fmt(map.board.w, 2), h: fmt(map.board.h, 2), deploy: deployLabel(mapCfg.deploy), terrain: setName(mapCfg.terrain) });
      const markers = t('map.setup.markers', { list: map.objectives.map(([x, y]) => `(${xy(x, y)})`).join(' ') });
      const lines = map.pieces.map((p) => `${pieceLabel(defs[p.type]?.code || p.type, p.n)}: ${posText(p)} ${dirText(p, defs[p.type])}`);
      return [head, markers, ...lines].join('\n');
    }

    async function copySetup() {
      try {
        await navigator.clipboard.writeText(setupText());
        toast(t('map.setup.copied'), { tone: 'success' });
      } catch {
        toast(t('map.setup.copyFail'), { tone: 'danger' });
      }
    }

    function drawSetup() {
      const defs = defsOf(mapCfg);
      const seen = new Set();
      const anchors = [];
      for (const p of map.pieces) {
        const def = defs[p.type];
        if (!def || seen.has(def.code) || p.edge) continue;
        seen.add(def.code);
        anchors.push(anchorText(def, def.code));
      }
      fill(
        setupBox,
        h(
          'div',
          { class: 'mg-scroll' },
          h(
            'table',
            { class: 'mg-table' },
            h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('map.setup.piece')), h('th', { scope: 'col' }, map.grid ? t('map.setup.anchorGrid') : t('map.setup.anchor')), h('th', { scope: 'col' }, t('map.setup.dir')))),
            h(
              'tbody',
              {},
              map.pieces.map((p) => {
                const def = defs[p.type];
                return h('tr', {}, h('th', { scope: 'row' }, h('span', { class: 'mg-chip', style: { '--chip': pieceColor(def) } }), pieceLabel(def?.code || p.type, p.n)), h('td', { class: 'mg-num-cell' }, posText(p)), h('td', {}, dirText(p, def)));
              }),
            ),
          ),
        ),
        h('p', { class: 'muted small mg-note' }, t(map.grid ? 'map.setup.noteGrid' : 'map.setup.note'), anchors.length ? ` ${t('map.setup.anchors', { list: anchors.join(', ') })}` : ''),
        h('p', { class: 'small mg-note' }, t('map.setup.markers', { list: map.objectives.map(([x, y]) => `(${xy(x, y)})`).join(', ') })),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'button', onClick: copySetup }, icon('download'), t('map.setup.copy'))),
      );
    }

    // ───── pieces, measures, gaps ─────
    function drawPieces() {
      const set = currentSet();
      const isCustom = set.id === CUSTOM_ID;
      const cfg = normalizeConfig({ ...prefs, terrain: set });
      const grid = cfg.terrain.grid;
      const pieceInputs = [];
      const pieceBlocks = cfg.terrain.pieces.map((p, i) => {
        const params = paramsOf(p, grid);
        const head = h('legend', { class: 'mg-fieldset__legend' }, h('span', { class: 'mg-legend__sw', html: pieceSwatch(p) }), `${p.code} · ${loc(p.name)}`);
        const info = [[t('map.pieces.sight'), sightText(p)], ...(p.traits?.length ? [[t('map.pieces.traits'), traitText(p)]] : []), ...(grid && p.cells > 0 ? [[paramLabel('l'), t('map.legend.cellsN', { n: p.cells })]] : [])];
        if (!isCustom) {
          const rows = [[t('map.pieces.count'), String(p.count)], ...params.map(([k]) => [paramLabel(k), fmt(p.params[k], 2)]), ...info];
          return h('fieldset', { class: 'mg-fieldset' }, head, h('dl', { class: 'mg-dl' }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
        }
        const count = numField(t('map.pieces.count'), p.count, { step: 1, min: 0, max: 12 });
        const fields = params.map(([k]) => [k, numField(paramLabel(k), p.params[k], { step: 0.1, min: 0, max: 40 })]);
        pieceInputs.push({ i, count: count.input, fields: fields.map(([k, f]) => [k, f.input]) });
        return h('fieldset', { class: 'mg-fieldset' }, head, h('div', { class: 'mg-grid' }, count.el, fields.map(([, f]) => f.el)), h('dl', { class: 'mg-dl mg-dl--info' }, info.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
      });
      const spacing = SPACING.map((k) => [k, numField(paramLabel(k), cfg[k], { step: k === 'candidates' ? 50 : k === 'baseR' ? 0.01 : k === 'depth' ? 0.5 : 0.1, min: k === 'candidates' ? 20 : 0, max: k === 'candidates' ? 1000 : undefined })]);

      const apply = () => {
        if (isCustom) {
          for (const { i, count, fields } of pieceInputs) {
            const p = prefs.custom.pieces[i];
            const n = readNum(count);
            if (n !== undefined) p.count = Math.max(0, Math.min(12, Math.round(n)));
            if (!fields.length) continue;
            p.params = { ...p.params };
            for (const [k, input] of fields) {
              const v = readNum(input);
              if (v !== undefined) p.params[k] = v;
            }
          }
        }
        for (const [k, f] of spacing) {
          const v = readNum(f.input);
          if (v !== undefined) prefs[k] = k === 'candidates' ? Math.max(20, Math.min(1000, Math.round(v))) : v;
        }
        changed();
      };
      const reset = () => {
        if (isCustom) prefs.custom = customFrom(setOf(prefs.custom.basedOn) || MDF_SET);
        const D = setDefaults(currentSet());
        for (const k of SPACING) prefs[k] = D[k];
        toast(t('map.pieces.resetDone'));
        changed();
      };
      const customize = () => {
        prefs.custom = customFrom(set);
        prefs.setId = CUSTOM_ID;
        changed();
        requestAnimationFrame(() => piecesBox.querySelector('input')?.focus());
      };

      fill(
        piecesBox,
        h('p', { class: 'muted small mg-note' }, isCustom ? t('map.pieces.customNote') : t('map.pieces.presetNote')),
        pieceBlocks,
        !isCustom && h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'button', onClick: customize }, icon('plus'), t('map.pieces.customize'))),
        h('fieldset', { class: 'mg-fieldset' }, h('legend', { class: 'mg-fieldset__legend' }, t('map.pieces.spacing')), h('div', { class: 'mg-grid' }, spacing.map(([, f]) => f.el))),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn btn--primary', type: 'button', onClick: apply }, t('map.pieces.apply')), h('button', { class: 'btn', type: 'button', onClick: reset }, t('map.pieces.reset'))),
      );
    }

    // ───── start ─────
    if (query?.layout && LAYOUTS.some((l) => l.id === query.layout)) {
      prefs.mode = 'layout';
      prefs.layoutId = query.layout;
    } else if (query?.seed !== undefined && query?.seed !== '') prefs.mode = 'random';
    applyMode();
    drawOptions();
    drawPieces();
    if (isLayout()) showLayout();
    else {
      drawLegend();
      const fromQuery = parseInt(query?.seed, 10);
      run(Number.isFinite(fromQuery) && fromQuery >= 0 ? fromQuery : prefs.seed ?? randomSeed());
    }
  },
};

export const mapgenScreens = [mapgenScreen];
