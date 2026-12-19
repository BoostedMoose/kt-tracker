// Smoke test: map generator (#/map). Generates a map, switches overlays, zooms, edits the own terrain set,
// checks that nothing overflows the 390 px viewport. Run with its own port/output when other smokes run:
//   KT_SMOKE_PORT=9334 KT_SMOKE_OUT=<absolute path>/local/smoke-map   (absolute: Edge needs it for --user-data-dir)
//   .tools/node/node.exe tools/smoke/cdp.mjs tools/smoke/mapgen.mjs
const BASE = process.env.KT_BASE || 'http://127.0.0.1:8080/';

// Invented team (as in game.mjs) and a reduced wizard stepper: click through the new-game wizard up to the
// "Gelände aufbauen" step (set-up-terrain), which offers a link to the map generator.
const PACK = {
  format: 'ktpack', formatVersion: 1, id: 'smoke-fiktiv', name: 'Smoke (fiktiv)',
  teams: [{
    id: 'rostgarde', name: 'Rostgarde (fiktiv)', faction: 'Testfraktion', archetypes: ['security', 'seek-and-destroy'],
    operatives: [
      { id: 'rost-hauptmann', name: 'Rost-Hauptmann (fiktiv)', apl: 3, move: 6, save: 4, wounds: 9, weapons: [{ id: 'klinge', name: 'Rostklinge (fiktiv)', type: 'M', profiles: [{ atk: 4, hit: 3, dmg: [4, 5], wr: [] }] }] },
      { id: 'rost-waechter', name: 'Rostwächter (fiktiv)', apl: 2, move: 6, save: 4, wounds: 7, max: 5, weapons: [{ id: 'speer', name: 'Rostspeer (fiktiv)', type: 'M', profiles: [{ atk: 3, hit: 4, dmg: [3, 4], wr: [] }] }] },
    ],
  }],
};
const WIZ_STEP = `(() => {
  const q = (s, r = document) => [...r.querySelectorAll(s)];
  const txt = (el) => el.textContent.trim();
  const vis = (el) => el.offsetParent !== null && !el.disabled;
  const root = document.querySelector('main') || document.body;
  const title = (root.querySelector('.panel__title')?.textContent || '').trim();
  if (/Gelände aufbauen|Set up terrain/i.test(title)) return { title, done: true };
  const click = (el, what) => { el.click(); return { title, did: what }; };
  const reveal = q('.secret-gate button', root).find((b) => /anzeigen/.test(txt(b)));
  if (reveal) return click(reveal, 'reveal');
  const groups = {};
  q('input[type=radio]', root).forEach((r) => (groups[r.name] ||= []).push(r));
  for (const [n, rs] of Object.entries(groups)) if (!rs.some((r) => r.checked)) return click(rs[0], 'radio ' + n);
  for (const p of q('.die-pick', root)) if (!p.querySelector('.is-selected')) { const i = q('.die-pick', root).indexOf(p); return click(p.querySelectorAll('button')[i === 0 ? 5 : 2], 'die'); }
  const rollBtn = q('.dice-input .btn--primary', root)[0]; if (rollBtn && q('.die--empty', root).length) return click(rollBtn, 'roll');
  if (q('.op-picker', root)[0] && /: 0/.test(root.textContent)) { q('.op-picker .btn', root).filter((b) => txt(b) === '+').forEach((b) => b.click()); return { title, did: 'plus' }; }
  const prim = q('.btn--primary', root).filter(vis).pop();
  if (prim) return click(prim, 'primary');
  return { title, did: null };
})()`;

async function wizardToTerrain({ go, ev, sleep }) {
  await go(BASE + '#/');
  await ev(`import('./src/core/roster.js').then((m) => m.importKtpack(${JSON.stringify(PACK)})).then((r) => r.ok)`);
  await ev(`(() => { const keep = localStorage.getItem('kt.mapgen'); for (const k of Object.keys(localStorage)) if (k !== 'kt.mapgen') localStorage.removeItem(k); return keep; })()`);
  await go(BASE + '#/game/new');
  await ev('location.reload()');
  await sleep(1500);
  await ev(`(() => { const r = [...document.querySelectorAll('input[type=radio]')].find((x) => x.value === 'approved-ops-2026'); r && r.click(); })()`);
  for (let i = 0; i < 80; i++) {
    const r = await ev(WIZ_STEP);
    await sleep(150);
    if (r.done) {
      const link = await ev(`!!document.querySelector('main a.btn[href="#/map"]')`);
      const step = await ev(`(document.querySelector('.panel__title')?.textContent || '') + ' | ' + (document.querySelector('.wizard-progress')?.getAttribute('aria-valuenow') || '')`);
      return { ok: link, step, i };
    }
    if (!r.did) return { ok: false, stuck: r.title };
  }
  return { ok: false, stuck: 'too many steps' };
}

export default async ({ go, ev, shot, sleep, errors }) => {
  const fails = [];
  const check = (ok, msg) => {
    if (!ok) fails.push(msg);
  };
  const waitMap = async (ms = 15000) => {
    for (let t = 0; t < ms; t += 200) {
      const s = await ev(`(() => { const st = document.querySelector('.mg-status')?.textContent || ''; return document.querySelector('.mg-board[aria-busy]') ? '' : st; })()`);
      if (s && !/…/.test(s)) return s;
      await sleep(200);
    }
    return 'timeout';
  };
  // overflow: any element wider than the viewport that is not inside a horizontal scroller
  const overflow = () => ev(`(() => {
    const vw = document.documentElement.clientWidth; const bad = [];
    for (const e of document.querySelectorAll('.mapgen *, .tiles *')) {
      if (e.closest('.mg-board, .mg-scroll')) continue;
      const r = e.getBoundingClientRect();
      if (r.width && (r.right > vw + 1 || r.left < -1)) bad.push(e.tagName + '.' + e.className + ' ' + Math.round(r.left) + '-' + Math.round(r.right));
    }
    return JSON.stringify({ vw, doc: document.documentElement.scrollWidth, bad: bad.slice(0, 8) });
  })()`);
  const smallTaps = () => ev(`JSON.stringify([...document.querySelectorAll('.mapgen button, .mapgen select, .mapgen input, .mapgen summary')].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return [e.tagName + ' ' + (e.textContent || e.name || '').trim().slice(0, 20), Math.round(r.width), Math.round(r.height)]; }).filter(([, w, h]) => h < 44 || w < 44))`);

  await go(BASE + '#/');
  await ev(`localStorage.removeItem('kt.mapgen')`);
  await ev('location.reload()');
  await sleep(1200);
  const tile = await ev(`!!document.querySelector('a.tile[href="#/map"]')`);
  check(tile, 'home tile to #/map missing');
  await shot('home', true);

  await go(BASE + '#/map?seed=4242');
  const st1 = await waitMap();
  console.log('status 1:', st1);
  check(/4242/.test(st1), 'seed 4242 not generated: ' + st1);
  const counts = await ev(`JSON.stringify({ walls: document.querySelectorAll('.mg-svg line[stroke-width=".2"]').length, markers: document.querySelectorAll('.mg-svg circle[r="0.787"]').length, rows: document.querySelectorAll('.mg-table tbody tr').length, metrics: document.querySelectorAll('.mg-metric').length, legend: document.querySelectorAll('.mg-legend__item').length })`);
  console.log('counts', counts);
  const c = JSON.parse(counts);
  check(c.markers === 3 && c.rows === 10 && c.metrics >= 6 && c.legend >= 12, 'unexpected counts ' + counts);
  console.log('overflow', await overflow());
  console.log('small taps', await smallTaps());
  await shot('map-default', true);

  // overlays
  await ev(`document.querySelector('.mg-seg .btn[data-ov="A"]').click()`);
  await sleep(300);
  const cellsA = await ev(`document.querySelectorAll('.mg-svg rect[width="1"]').length`);
  console.log('overlay A cells', cellsA);
  check(cellsA > 0, 'overlay A drew nothing');
  await shot('overlay-a');
  await ev(`document.querySelector('.mg-seg .btn[data-ov="L"]').click()`);
  await sleep(300);
  const lanes = await ev(`document.querySelectorAll('.mg-svg line[stroke-width=".05"]').length`);
  console.log('lane/grid lines', lanes);
  await shot('overlay-lanes');
  // zoom
  await ev(`document.querySelector('.mg-zoom').click()`);
  await sleep(200);
  const sw = await ev(`JSON.stringify({ board: document.querySelector('.mg-board').clientWidth, inner: document.querySelector('.mg-board').scrollWidth })`);
  console.log('zoom', sw);
  check(JSON.parse(sw).inner > JSON.parse(sw).board, 'zoomed board does not scroll');
  await shot('zoomed');
  await ev(`document.querySelector('.mg-zoom').click()`);
  await ev(`document.querySelector('.mg-seg .btn[data-ov=""]').click()`);

  // deployment: short edges, same seed
  await ev(`(() => { const s = [...document.querySelectorAll('.mg-options select')][1]; s.value = 'short'; s.dispatchEvent(new Event('change')); })()`);
  const st2 = await waitMap();
  console.log('status short:', st2);
  check(/4242/.test(st2), 'regeneration after deploy change failed');

  // customise terrain: open details, take over as own terrain, change counts
  await ev(`document.querySelector('.mg-details').open = true`);
  await ev(`[...document.querySelectorAll('.mg-pieces .btn')].find((b) => /anpassen|customise/i.test(b.textContent)).click()`);
  await waitMap();
  const inputs = await ev(`document.querySelectorAll('.mg-pieces fieldset input').length`);
  console.log('custom inputs', inputs);
  check(inputs >= 10, 'custom piece inputs missing');
  // 0 large L, 6 small T
  await ev(`(() => { const fs = document.querySelectorAll('.mg-pieces fieldset'); fs[0].querySelector('input').value = '0'; fs[2].querySelector('input').value = '6'; [...document.querySelectorAll('.mg-pieces .btn--primary')][0].click(); })()`);
  const st3 = await waitMap();
  console.log('status custom:', st3);
  const rows2 = await ev(`JSON.stringify([...document.querySelectorAll('.mg-table tbody th')].map((e) => e.textContent))`);
  console.log('rows custom', rows2);
  check(!/"L\d/.test(rows2) && (rows2.match(/KT\d/g) || []).length === 6, 'custom counts not applied: ' + rows2);
  const stored = await ev(`localStorage.getItem('kt.mapgen')`);
  check(/"setId":"custom"/.test(stored), 'custom set not stored');
  await shot('custom', true);
  await ev(`document.querySelector('.mg-pieces fieldset').scrollIntoView()`);
  await sleep(200);
  await shot('custom-fields');
  await ev(`document.querySelector('.mg-options').scrollIntoView()`);
  await sleep(200);
  await shot('options');
  await ev('window.scrollTo(0, 0)');
  console.log('overflow custom', await overflow());
  console.log('small taps custom', await smallTaps());

  // impossible config → message, no crash
  await ev(`(() => { const fs = document.querySelectorAll('.mg-pieces fieldset'); fs[1].querySelector('input').value = '12'; fs[2].querySelector('input').value = '12'; [...document.querySelectorAll('.mg-pieces fieldset')].at(-1).querySelector('input').value = '6'; [...document.querySelectorAll('.mg-pieces .btn--primary')][0].click(); })()`);
  const st4 = await waitMap(30000);
  console.log('status impossible:', st4);
  check(/Keine gültige|No valid/.test(st4), 'impossible config did not report');
  await shot('impossible');

  // reset to defaults and back to the preset set
  await ev(`[...document.querySelectorAll('.mg-pieces .btn')].find((b) => /Standard|Defaults/.test(b.textContent)).click()`);
  await waitMap();
  await ev(`(() => { const s = document.querySelector('.mg-options select'); s.value = 'mdf-walls'; s.dispatchEvent(new Event('change')); })()`);
  const st5 = await waitMap();
  console.log('status preset:', st5);

  // 320 px: load the screen in a narrow same-origin iframe and look for overflow there
  await ev(`(() => { const f = document.createElement('iframe'); f.id = 'narrow'; f.src = location.pathname + '#/map?seed=4242'; f.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:844px;border:0;z-index:99999;background:#000'; document.body.append(f); })()`);
  await sleep(2500);
  const narrow = await ev(`(() => { const d = document.getElementById('narrow').contentDocument; const vw = d.documentElement.clientWidth; const bad = [];
    for (const e of d.querySelectorAll('.mapgen *')) { if (e.closest('.mg-board, .mg-scroll')) continue; const r = e.getBoundingClientRect(); if (r.width && (r.right > vw + 1 || r.left < -1)) bad.push(e.tagName + '.' + e.className + ' ' + Math.round(r.right)); }
    return JSON.stringify({ vw, doc: d.documentElement.scrollWidth, bad: bad.slice(0, 8), status: d.querySelector('.mg-status')?.textContent }); })()`);
  console.log('narrow 320', narrow);
  check(JSON.parse(narrow).doc <= 320 && !JSON.parse(narrow).bad.length, 'overflow at 320 px: ' + narrow);
  await shot('narrow-320');
  await ev(`(() => { const d = document.getElementById('narrow').contentDocument; d.querySelector('.mg-metrics').scrollIntoView(); })()`);
  await sleep(200);
  await shot('narrow-320-metrics');
  await ev(`(() => { const d = document.getElementById('narrow').contentDocument; d.querySelector('.mg-details').open = true; d.querySelector('.mg-pieces').scrollIntoView(); })()`);
  await sleep(200);
  await shot('narrow-320-pieces');

  // ───── official killzone sets (random maps) ─────
  const boardShot = async (name) => {
    await ev(`(() => { window.scrollTo(0, 0); document.querySelector('.mg-board').scrollIntoView(); })()`);
    await sleep(200);
    return shot(name);
  };
  const setTerrain = (id) => ev(`(() => { const s = document.querySelector('.mg-options select'); s.value = ${JSON.stringify(id)}; s.dispatchEvent(new Event('change')); return s.value; })()`);
  await ev(`document.getElementById('narrow')?.remove()`);
  await go(BASE + '#/map?seed=4242');
  await waitMap();
  for (const id of ['volkus', 'hivesprawl', 'tomb-world', 'octarius']) {
    await setTerrain(id);
    const st = await waitMap(30000);
    const info = JSON.parse(await ev(`JSON.stringify({ rows: document.querySelectorAll('.mg-table tbody tr').length, badge: document.querySelector('.mg-options .mg-setinfo .badge')?.textContent || '', legend: document.querySelectorAll('.mg-legend__item').length, cells: document.querySelectorAll('.mg-svg text.mg-ax').length, angle: document.querySelectorAll('.mg-options select').length })`));
    const ms = +(/(\d+) ms/.exec(st)?.[1] || 0);
    console.log(`set ${id}:`, st, JSON.stringify(info));
    check(/4242/.test(st) && !/Keine gültige|No valid/.test(st), `set ${id}: no map: ${st}`);
    check(info.rows > 5, `set ${id}: set-up rows ${info.rows}`);
    check(/unbestätigt/i.test(info.badge), `set ${id}: no "unbestätigt" badge`);
    if (id === 'tomb-world') check(info.angle === 4, 'grid set must not offer the 45° option');
    const ov = JSON.parse(await overflow());
    console.log(`  overflow ${id}`, JSON.stringify(ov), 'ms', ms);
    check(ov.doc <= 390 && !ov.bad.length, `set ${id}: overflow at 390 px`);
    await shot(`set-${id}`, true);
    await boardShot(`set-${id}-board`);
  }
  // MDF must not show the badge
  await setTerrain('mdf-walls');
  await waitMap();
  check(!(await ev(`!!document.querySelector('.mg-options .mg-setinfo .badge')`)), 'MDF set shows a confidence badge');

  // own copy of an official set: custom outlines only get a count field
  await setTerrain('volkus');
  await waitMap(30000);
  await ev(`document.querySelector('.mg-details').open = true`);
  await ev(`[...document.querySelectorAll('.mg-pieces .btn')].find((b) => /anpassen|customise/i.test(b.textContent)).click()`);
  await waitMap(30000);
  const cf = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.mg-pieces fieldset')].slice(0, 6).map((f) => f.querySelectorAll('input').length))`));
  console.log('custom volkus inputs per piece', JSON.stringify(cf));
  check(cf[0] === 1 && cf[4] === 3, 'custom copy: outline pieces count only, L pieces count + legs');
  await ev(`(() => { const fs = document.querySelectorAll('.mg-pieces fieldset'); fs[10].querySelector('input').value = '0'; [...document.querySelectorAll('.mg-pieces .btn--primary')][0].click(); })()`);
  const stc = await waitMap(30000);
  const rowsC = await ev(`JSON.stringify([...document.querySelectorAll('.mg-table tbody th')].map((e) => e.textContent))`);
  console.log('custom volkus', stc, rowsC);
  check(!/K1/.test(rowsC) && /A1/.test(rowsC), 'custom volkus count not applied');
  await ev(`(() => { const s = document.querySelector('.mg-options select'); s.value = 'mdf-walls'; s.dispatchEvent(new Event('change')); })()`);
  await waitMap();

  // ───── tournament maps ─────
  await ev(`document.querySelector('.mg-mode .btn[data-mode="layout"]').click()`);
  await sleep(400);
  const kzs = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.mg-layoutpick select')[0].options].map((o) => o.value))`));
  console.log('layout killzones', kzs);
  check(kzs.length === 3, 'expected 3 killzones with layouts');
  for (const kz of kzs) {
    await ev(`(() => { const s = document.querySelectorAll('.mg-layoutpick select')[0]; s.value = ${JSON.stringify(kz)}; s.dispatchEvent(new Event('change')); })()`);
    await sleep(400);
    const maps = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.mg-layoutpick select')[1].options].map((o) => o.value))`));
    for (const id of maps) {
      await ev(`(() => { const s = document.querySelectorAll('.mg-layoutpick select')[1]; s.value = ${JSON.stringify(id)}; s.dispatchEvent(new Event('change')); })()`);
      await sleep(300);
      const r = JSON.parse(await ev(`JSON.stringify({ hash: location.hash, status: document.querySelector('.mg-status').textContent, rows: document.querySelectorAll('.mg-table tbody tr').length, badge: !!document.querySelector('.mg-layoutpick .badge'), gen: !document.querySelector('.mg-generate').hidden, markers: document.querySelectorAll('.mg-svg circle[r="0.787"]').length, metrics: document.querySelectorAll('.mg-metric').length })`));
      console.log(' ', id, JSON.stringify(r));
      check(r.hash.includes('layout=' + id) && r.badge && !r.gen && r.markers === 3 && r.rows > 5 && r.metrics >= 7, `layout ${id}: ${JSON.stringify(r)}`);
      if (/-1$|-01$/.test(id)) {
        const ov = JSON.parse(await overflow());
        check(ov.doc <= 390 && !ov.bad.length, `layout ${id}: overflow at 390 px ${JSON.stringify(ov)}`);
        await shot(`layout-${id}`, true);
        await boardShot(`layout-${id}-board`);
      }
    }
  }
  // URL state survives a reload; overlays work on a layout
  await go(BASE + '#/map?layout=octarius-3');
  await sleep(600);
  const st6 = await ev(`document.querySelector('.mg-status').textContent + ' | ' + document.querySelectorAll('.mg-layoutpick select')[1].value`);
  console.log('reload layout', st6);
  check(/octarius-3/.test(st6), 'layout from URL not loaded');
  await ev(`document.querySelector('.mg-seg .btn[data-ov="A"]').click()`);
  await sleep(400);
  check((await ev(`document.querySelectorAll('.mg-svg rect[width="1"]').length`)) > 0, 'overlay on layout drew nothing');
  await boardShot('layout-octarius-3-sight-a');
  // Vantage overlay: outlined vantage areas and shaded cells
  await ev(`document.querySelector('.mg-seg .btn[data-ov="V"]').click()`);
  await sleep(400);
  check((await ev(`document.querySelectorAll('.mg-svg polygon[stroke-dasharray=".35 .2"]').length`)) > 0, 'vantage overlay drew no vantage area');
  await boardShot('layout-octarius-3-vantage');
  await shot('layout-octarius-3-metrics', true);
  await ev(`document.querySelector('.mg-seg .btn[data-ov=""]').click()`);
  await ev(`document.querySelector('.mg-mode .btn[data-mode="random"]').click()`);
  const st7 = await waitMap();
  console.log('back to random', st7);
  check(/Karte \d+|Map \d+/.test(st7) && (await ev(`!document.querySelector('.mg-generate').hidden`)), 'random mode not restored');

  // ───── wizard: "Kartengenerator" link at the set-up-terrain step; the game survives the round trip ─────
  const wiz = await wizardToTerrain({ go, ev, sleep });
  console.log('wizard', JSON.stringify(wiz));
  check(wiz.ok, 'wizard did not reach the set-up-terrain step with a map link');
  if (wiz.ok) {
    await shot('wizard-terrain', true);
    await ev(`document.querySelector('main a.btn[href="#/map"]').click()`);
    const stw = await waitMap();
    console.log('map from wizard', stw, await ev('location.hash'));
    await ev('history.back()');
    await sleep(1200);
    const after = await ev(`(document.querySelector('.panel__title')?.textContent || '') + ' | ' + (document.querySelector('.wizard-progress')?.getAttribute('aria-valuenow') || '')`);
    console.log('wizard after map', after);
    check(after === wiz.step, `wizard step changed: ${wiz.step} → ${after}`);
    await shot('wizard-after-map', true);
  }
  console.log('page errors so far', errors.length);
  console.log(fails.length || errors.length ? 'SMOKE FAILED' : 'SMOKE OK');
  for (const f of fails) console.log('  ✗ ' + f);
};
