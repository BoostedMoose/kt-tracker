// Map generator (#/map): random, fair boards for the player's own terrain, used before a game.
// Rules-free helper. Geometry, search and metrics live in engine/mapgen.js; this file is DOM only.
// Preferences (options, own terrain set, last map number) are stored on this device under localStorage "kt.mapgen".
import { h, icon, fill } from '../dom.js';
import { t, i18n } from '../../core/i18n.js';
import { setQuery } from '../router.js';
import { toast } from '../components/toast.js';
import {
  createSearch, normalizeConfig, assessMetrics, visibleFrom, fireLanes, pieceDirections, anchorOf,
  TERRAIN_SETS, MDF_SET, SHAPES, DEFAULTS, DEPLOYS, OBJECTIVE_COUNTS, droppedBySymmetry,
} from '../../engine/mapgen.js';
import { boardSvg, swatch, pieceSwatch, pieceColor } from '../mapgen/board.js';

const STORE_KEY = 'kt.mapgen';
const CUSTOM_ID = 'custom';
const CHUNK = 20; // candidates per slice, then yield to the browser
const SPACING = ['gap', 'edge', 'baseR', 'objClear', 'depth', 'candidates'];
const ARROW = { 0: '→', 45: '↗', 90: '↑', 135: '↖', 180: '←', 225: '↙', 270: '↓', 315: '↘' };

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
  const base = { setId: MDF_SET.id, custom: null, overlay: '', seed: null, ...DEFAULTS };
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
const loc = (v) => (typeof v === 'string' ? v : v?.[i18n.locale] ?? v?.[i18n.defaultLocale] ?? Object.values(v || {})[0] ?? '');
const fmt = (n, d = 1) => i18n.number(Math.round(n * 10 ** d) / 10 ** d);
const inch = (n) => i18n.distance(Math.round(n * 10) / 10);
const pct = (v, d = 0) => t('map.metrics.pct', { n: fmt(v * 100, d) });

function customFrom(set) {
  return { ...clone(set), id: CUSTOM_ID, basedOn: set.id, name: null };
}

const setName = (set) => (set.id === CUSTOM_ID ? t('map.pieces.custom') : loc(set.name));

function anchorText(shape, name) {
  switch (anchorOf(shape)) {
    case 'corner':
      return t('map.anchor.corner', { name });
    case 'cross':
      return t('map.anchor.cross', { name });
    case 'middle':
      return t('map.anchor.middle', { name });
    case 'centre':
      return t('map.anchor.centre', { name });
    default:
      return t('map.anchor.origin', { name });
  }
}

const deployLabel = (d) => ({ long: t('map.opt.deployLong'), short: t('map.opt.deployShort'), corner: t('map.opt.deployCorner') })[d];

function paramLabel(k) {
  const L = { a: t('map.param.a'), b: t('map.param.b'), m: t('map.param.m'), c: t('map.param.c'), e: t('map.param.e'), l: t('map.param.l'), w: t('map.param.w'), d: t('map.param.d'), gap: t('map.param.gap'), edge: t('map.param.edge'), baseR: t('map.param.baseR'), objClear: t('map.param.objClear'), depth: t('map.param.depth'), candidates: t('map.param.candidates') };
  return L[k] || k;
}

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

export const mapgenScreen = {
  id: 'map',
  path: '/map',
  nav: 'game',
  render({ el, query, ctx }) {
    ctx.shell.setHeader({ title: t('map.title'), subtitle: t('map.subtitle'), back: '/' });
    const prefs = loadPrefs();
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

    const currentSet = () => (prefs.setId === CUSTOM_ID && prefs.custom ? prefs.custom : TERRAIN_SETS.find((s) => s.id === prefs.setId) || MDF_SET);
    const buildConfig = () => normalizeConfig({ ...prefs, terrain: currentSet() });
    const persist = () => savePrefs(prefs);

    // ───── elements ─────
    const boardInner = h('div', { class: 'mg-board__inner' });
    const board = h('div', { class: 'mg-board', tabindex: '0', 'aria-label': t('map.title') }, boardInner);
    const status = h('p', { class: 'mg-status small', role: 'status', 'aria-live': 'polite' }, t('map.status.empty'));
    const ovButtons = [
      ['', t('map.overlay.none')],
      ['A', t('map.overlay.A')],
      ['B', t('map.overlay.B')],
      ['L', t('map.overlay.L')],
    ].map(([v, l]) => h('button', { class: 'btn btn--small', type: 'button', 'aria-pressed': String((prefs.overlay || '') === v), dataset: { ov: v }, onClick: () => setOverlay(v) }, l));
    const zoomBtn = h('button', { class: 'btn btn--small mg-zoom', type: 'button', 'aria-pressed': 'false', onClick: () => toggleZoom() }, t('map.zoomIn'));
    const genBtn = h('button', { class: 'btn btn--primary mg-generate', type: 'button', onClick: () => run(randomSeed()) }, icon('refresh'), t('map.generate'));
    const seedInput = h('input', { class: 'input mg-seed', type: 'number', inputmode: 'numeric', min: '0', step: '1', 'aria-label': t('map.seed'), onKeydown: (e) => e.key === 'Enter' && loadSeed() });
    const loadBtn = h('button', { class: 'btn', type: 'button', onClick: () => loadSeed() }, t('map.load'));
    const legendBox = h('ul', { class: 'mg-legend' });
    const optionsBox = h('div', { class: 'mg-options' });
    const metricsBox = h('div', { class: 'mg-metrics' });
    const setupBox = h('div', { class: 'mg-setup' });
    const piecesBox = h('div', { class: 'mg-pieces' });

    fill(
      el,
      h(
        'div',
        { class: 'stack mapgen' },
        h('p', { class: 'muted small mg-intro' }, t('map.intro')),
        h(
          'section',
          { class: 'panel mg-map' },
          board,
          h('div', { class: 'mg-tools' }, h('div', { class: 'mg-seg', role: 'group', 'aria-label': t('map.overlay.label') }, ovButtons), zoomBtn),
          status,
          genBtn,
          h('div', { class: 'mg-seedrow' }, h('label', { class: 'mg-field mg-field--grow' }, h('span', { class: 'mg-field__label' }, t('map.seed')), seedInput), loadBtn),
        ),
        h('section', {}, h('h2', { class: 'section-title' }, t('map.legend.title')), legendBox),
        h('section', {}, h('h2', { class: 'section-title' }, t('map.opt.title')), optionsBox),
        h('section', {}, h('h2', { class: 'section-title' }, t('map.metrics.title')), metricsBox),
        h('section', {}, h('h2', { class: 'section-title' }, t('map.setup.title')), setupBox),
        h('details', { class: 'panel mg-details' }, h('summary', { class: 'mg-details__summary' }, t('map.pieces.title')), piecesBox),
      ),
    );

    // ───── generation ─────
    function randomSeed() {
      return (Math.random() * 1e6) | 0; // UI picks the seed; the engine stays deterministic
    }

    function loadSeed() {
      const n = parseInt(seedInput.value, 10);
      run(Number.isFinite(n) && n >= 0 ? n : 0);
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
        if (!map) {
          status.textContent = t('map.status.none');
          fill(boardInner);
          fill(metricsBox);
          fill(setupBox);
          return;
        }
        status.textContent = t('map.status.done', { seed, total: search.total, valid: map.valid, ms: Math.round(performance.now() - t0) });
        drawBoard();
        drawMetrics();
        drawSetup();
        drawLegend();
      };
      setTimeout(step, 30);
    }

    // ───── board + overlay ─────
    function defsOf(cfg) {
      return Object.fromEntries(cfg.terrain.pieces.map((p) => [p.id, p]));
    }

    function drawBoard() {
      if (!map) return;
      const ov = prefs.overlay || '';
      const opts = { overlay: ov, aria: t('map.boardAria', { w: map.board.w, h: map.board.h }) };
      if (ov === 'A' || ov === 'B') opts.cells = cache[ov] || (cache[ov] = visibleFrom(map, ov));
      if (ov === 'L') opts.lanes = cache.L || (cache.L = fireLanes(map));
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
    function legendItem(svg, label) {
      return h('li', { class: 'mg-legend__item' }, h('span', { class: 'mg-legend__sw', html: svg }), h('span', {}, label));
    }

    function drawLegend() {
      const cfg = mapCfg || buildConfig();
      const items = cfg.terrain.pieces.filter((p) => p.count > 0).map((p) => {
        const dims = SHAPES[p.shape].params.map(([k]) => fmt(p.params[k])).join(' × ');
        const extra = p.footprint || p.shape === 'rect' ? ` · ${p.solid ? t('map.legend.solid') : t('map.legend.footprint')}` : '';
        return legendItem(pieceSwatch(p), `${p.code} · ${loc(p.name)}${dims ? ` (${dims})` : ''}${extra}`);
      });
      fill(
        legendBox,
        items,
        legendItem(swatch.marker(), t('map.legend.marker')),
        legendItem(swatch.ring(), t('map.legend.ring')),
        legendItem(swatch.zoneA(), t('map.legend.zoneA')),
        legendItem(swatch.zoneB(), t('map.legend.zoneB')),
        legendItem(swatch.grid(), t('map.legend.grid')),
        legendItem(swatch.anchor(), t('map.legend.anchor')),
        legendItem(swatch.arrow(), t('map.legend.arrow')),
        legendItem(swatch.visible(), t('map.legend.visible')),
        legendItem(swatch.lane(), t('map.legend.lane')),
      );
    }

    // ───── options ─────
    function drawOptions() {
      const set = currentSet();
      const sets = [...TERRAIN_SETS.map((s) => [s.id, loc(s.name)]), [CUSTOM_ID, t('map.pieces.custom')]];
      fill(
        optionsBox,
        h(
          'div',
          { class: 'mg-grid' },
          select(t('map.opt.terrain'), prefs.setId, sets, (v) => {
            if (v === CUSTOM_ID && !prefs.custom) prefs.custom = customFrom(currentSet());
            prefs.setId = v;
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
          select(t('map.opt.angle'), prefs.angleStep, [[45, t('map.opt.angle45')], [90, t('map.opt.angle90')]], (v) => {
            prefs.angleStep = +v;
            changed();
          }),
        ),
        set.note && h('p', { class: 'muted small mg-note' }, loc(set.note)),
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
      };
      const label = { dzVis: t('map.metrics.dzVis'), hidden: t('map.metrics.hidden'), empty: t('map.metrics.empty'), cover: t('map.metrics.cover'), paths: t('map.metrics.paths'), reach: t('map.metrics.reach') };
      const hint = { dzVis: t('map.metrics.dzVisHint'), hidden: t('map.metrics.hiddenHint'), empty: t('map.metrics.emptyHint'), cover: t('map.metrics.coverHint'), paths: t('map.metrics.pathsHint'), reach: t('map.metrics.reachHint', { gap: inch(mapCfg.gap) }) };
      const row = (ok, name, value, text) =>
        h('div', { class: ['mg-metric', ok ? 'is-ok' : 'is-warn'] }, h('span', { class: 'mg-metric__dot', 'aria-hidden': 'true' }), h('span', { class: 'visually-hidden' }, ok ? t('map.metrics.ok') : t('map.metrics.warn')), h('strong', { class: 'mg-metric__name' }, name), h('span', { class: 'mg-metric__val' }, value), h('span', { class: 'mg-metric__hint' }, text));
      const rows = assessMetrics(m).map((r) => row(r.ok, label[r.id], val[r.id](r), hint[r.id]));
      const dropped = droppedBySymmetry(mapCfg);
      if (dropped.length) {
        const names = dropped.map((id) => loc(mapCfg.terrain.pieces.find((p) => p.id === id)?.name) || id).join(', ');
        rows.push(row(false, t('map.metrics.dropped'), '', t('map.metrics.droppedHint', { names })));
      }
      fill(metricsBox, rows);
    }

    // ───── set-up table ─────
    const xy = (x, y) => `${fmt(x)} | ${fmt(y)}`;
    const dirText = (p, def) => pieceDirections(p, def).map((a) => `${ARROW[a] || ''} ${a}°`.trim()).join(' + ');

    function setupText() {
      const defs = defsOf(mapCfg);
      const head = t('map.setup.copyHead', { seed: map.seed, w: map.board.w, h: map.board.h, deploy: deployLabel(mapCfg.deploy), terrain: setName(mapCfg.terrain) });
      const markers = t('map.setup.markers', { list: map.objectives.map(([x, y]) => `(${xy(x, y)})`).join(' ') });
      const lines = map.pieces.map((p) => `${defs[p.type]?.code || p.type}${p.n}: (${xy(p.x, p.y)}) ${dirText(p, defs[p.type])}`);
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
      for (const p of mapCfg.terrain.pieces) {
        if (!p.count || seen.has(p.code)) continue;
        seen.add(p.code);
        anchors.push(anchorText(p.shape, p.code));
      }
      fill(
        setupBox,
        h(
          'div',
          { class: 'mg-scroll' },
          h(
            'table',
            { class: 'mg-table' },
            h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('map.setup.piece')), h('th', { scope: 'col' }, t('map.setup.anchor')), h('th', { scope: 'col' }, t('map.setup.dir')))),
            h(
              'tbody',
              {},
              map.pieces.map((p) => {
                const def = defs[p.type];
                return h('tr', {}, h('th', { scope: 'row' }, h('span', { class: 'mg-chip', style: { '--chip': pieceColor(def) } }), `${def?.code || p.type}${p.n}`), h('td', { class: 'mg-num-cell' }, xy(p.x, p.y)), h('td', {}, dirText(p, def)));
              }),
            ),
          ),
        ),
        h('p', { class: 'muted small mg-note' }, t('map.setup.note'), ' ', t('map.setup.anchors', { list: anchors.join(', ') })),
        h('p', { class: 'small mg-note' }, t('map.setup.markers', { list: map.objectives.map(([x, y]) => `(${xy(x, y)})`).join(', ') })),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'button', onClick: copySetup }, icon('download'), t('map.setup.copy'))),
      );
    }

    // ───── pieces, measures, gaps ─────
    function drawPieces() {
      const set = currentSet();
      const isCustom = set.id === CUSTOM_ID;
      const cfg = normalizeConfig({ ...prefs, terrain: set });
      const pieceInputs = [];
      const pieceBlocks = cfg.terrain.pieces.map((p, i) => {
        const params = SHAPES[p.shape].params;
        const head = h('legend', { class: 'mg-fieldset__legend' }, h('span', { class: 'mg-legend__sw', html: pieceSwatch(p) }), `${p.code} · ${loc(p.name)}`);
        if (!isCustom) {
          const rows = [[t('map.pieces.count'), String(p.count)], ...params.map(([k]) => [paramLabel(k), fmt(p.params[k])])];
          return h('fieldset', { class: 'mg-fieldset' }, head, h('dl', { class: 'mg-dl' }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
        }
        const count = numField(t('map.pieces.count'), p.count, { step: 1, min: 0, max: 12 });
        const fields = params.map(([k]) => [k, numField(paramLabel(k), p.params[k], { step: 0.1, min: 0, max: 40 })]);
        pieceInputs.push({ i, count: count.input, fields: fields.map(([k, f]) => [k, f.input]) });
        return h('fieldset', { class: 'mg-fieldset' }, head, h('div', { class: 'mg-grid' }, count.el, fields.map(([, f]) => f.el)));
      });
      const spacing = SPACING.map((k) => [k, numField(paramLabel(k), cfg[k], { step: k === 'candidates' ? 50 : k === 'baseR' ? 0.01 : k === 'depth' ? 0.5 : 0.1, min: k === 'candidates' ? 20 : 0, max: k === 'candidates' ? 1000 : undefined })]);

      const apply = () => {
        if (isCustom) {
          for (const { i, count, fields } of pieceInputs) {
            const p = prefs.custom.pieces[i];
            const n = readNum(count);
            if (n !== undefined) p.count = Math.max(0, Math.min(12, Math.round(n)));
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
        for (const k of SPACING) prefs[k] = DEFAULTS[k];
        if (isCustom) prefs.custom = customFrom(TERRAIN_SETS.find((s) => s.id === prefs.custom.basedOn) || MDF_SET);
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

    drawOptions();
    drawLegend();
    drawPieces();
    const fromQuery = parseInt(query?.seed, 10);
    run(Number.isFinite(fromQuery) && fromQuery >= 0 ? fromQuery : prefs.seed ?? randomSeed());
  },
};

export const mapgenScreens = [mapgenScreen];
