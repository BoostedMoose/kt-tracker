// Smoke test: map generator (#/map). Generates a map, switches overlays, zooms, edits the own terrain set,
// checks that nothing overflows the 390 px viewport. Run with its own port/output when other smokes run:
//   KT_SMOKE_PORT=9334 KT_SMOKE_OUT=<absolute path>/local/smoke-map   (absolute: Edge needs it for --user-data-dir)
//   .tools/node/node.exe tools/smoke/cdp.mjs tools/smoke/mapgen.mjs
const BASE = process.env.KT_BASE || 'http://127.0.0.1:8080/';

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
  console.log('page errors so far', errors.length);
  console.log(fails.length || errors.length ? 'SMOKE FAILED' : 'SMOKE OK');
  for (const f of fails) console.log('  ✗ ' + f);
};
