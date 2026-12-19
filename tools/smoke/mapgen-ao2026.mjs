// Smoke test: the 18 AO 2026 card-pack maps (Volkus, Tomb World, Armageddon) in the map viewer. Opens
// #/map?layout=<id> for every map, checks markers, set-up table and badge, and screenshots the board for the
// side-by-side check against the source pictures. Run with its own port/output when other smokes run:
//   KT_SMOKE_PORT=9335 KT_SMOKE_OUT=<absolute path>/local/smoke-ao2026   (absolute: Edge needs it for --user-data-dir)
//   .tools/node/node.exe tools/smoke/cdp.mjs tools/smoke/mapgen-ao2026.mjs
const BASE = process.env.KT_BASE || 'http://127.0.0.1:8080/';
const IDS = ['volkus', 'tomb-world', 'armageddon'].flatMap((kz) => [1, 2, 3, 4, 5, 6].map((n) => `${kz}-ao26-${n}`));

export default async ({ go, ev, shot, sleep, errors }) => {
  const fails = [];
  const check = (ok, msg) => {
    if (!ok) fails.push(msg);
  };
  const boardShot = async (name) => {
    // below the sticky header; log the board's box in the shot for cropping side-by-side sheets
    await ev(`(() => { window.scrollTo(0, 0); const b = document.querySelector('.mg-board'); window.scrollBy(0, b.getBoundingClientRect().top - 90); })()`);
    await sleep(200);
    const box = await ev(`(() => { const r = document.querySelector('.mg-board svg').getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(','); })()`);
    console.log('  board box', name, box);
    return shot(name);
  };
  const overflow = () => ev(`(() => {
    const vw = document.documentElement.clientWidth; const els = [];
    for (const e of document.querySelectorAll('.mapgen *')) {
      if (e.closest('.mg-board, .mg-scroll')) continue;
      const r = e.getBoundingClientRect();
      if (r.width && (r.right > vw + 1 || r.left < -1)) els.push(e);
    }
    // innermost offenders first: they name the element that widens the page
    const leaves = els.filter((e) => !els.some((o) => o !== e && e.contains(o)));
    const bad = leaves.map((e) => e.tagName + '.' + e.className + ' "' + e.textContent.trim().slice(0, 40) + '" ' + Math.round(e.getBoundingClientRect().right));
    return JSON.stringify({ vw, doc: document.documentElement.scrollWidth, bad: bad.slice(0, 8) });
  })()`);

  await go(BASE + '#/');
  await ev(`localStorage.removeItem('kt.mapgen')`);
  await ev('location.reload()');
  await sleep(1200);

  for (const id of IDS) {
    await go(BASE + '#/map?layout=' + id);
    let r = null;
    for (let t = 0; t < 10000; t += 300) {
      await sleep(300);
      r = JSON.parse(await ev(`JSON.stringify({
        hash: location.hash,
        status: document.querySelector('.mg-status')?.textContent || '',
        picked: document.querySelectorAll('.mg-layoutpick select')[1]?.value || '',
        option: (() => { const s = document.querySelectorAll('.mg-layoutpick select')[1]; return s ? s.options[s.selectedIndex]?.textContent : ''; })(),
        rows: document.querySelectorAll('.mg-table tbody tr').length,
        badge: !!document.querySelector('.mg-layoutpick .badge'),
        markers: document.querySelectorAll('.mg-svg circle[r="0.787"]').length,
        metrics: document.querySelectorAll('.mg-metric').length,
      })`));
      if (r.picked === id && r.markers) break;
    }
    console.log(id, JSON.stringify(r));
    check(r.picked === id, `${id}: not selected in the picker (${r.picked})`);
    check(r.markers === 3, `${id}: ${r.markers} markers`);
    check(r.rows > 5, `${id}: set-up rows ${r.rows}`);
    check(r.badge, `${id}: no "unbestätigt" badge`);
    const ov = JSON.parse(await overflow());
    if (ov.doc > 390 || ov.bad.length) console.log('  overflow', JSON.stringify(ov));
    check(ov.doc <= 390 && !ov.bad.length, `${id}: overflow at 390 px`);
    if (/-1$/.test(id)) await shot(`ao26-${id}`, true);
    await boardShot(`ao26-${id}-board`);
  }
  console.log('page errors so far', errors.length);
  console.log(fails.length || errors.length ? 'SMOKE FAILED' : 'SMOKE OK');
  for (const f of fails) console.log('  ✗ ' + f);
};
