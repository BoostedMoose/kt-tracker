// Smoke test: the "Kampfunfähig" step. Plays into the firefight phase (guided view, invented team), books lethal
// damage by hand on operative cards and checks the three answers: stays in play, one free action then removed, removed.
// Run: KT_SMOKE_PORT=9338 KT_SMOKE_OUT=<dir> node tools/smoke/cdp.mjs tools/smoke/incap.mjs  (dev server on :8080)
import { PACK, STEP } from './help.mjs';
const BASE = process.env.KT_BASE || 'http://127.0.0.1:8080/';
const pack = JSON.parse(JSON.stringify(PACK));
pack.id = 'smoke-incap-fiktiv';
pack.teams[0].ploys.firefight.push({ id: 'letzte-glut', name: 'Letzte Glut (fiktiv)', cp: 1, text: 'Erfunden: Wird ein befreundeter Kämpfer kampfunfähig, darf er vor dem Entfernen eine kostenlose Aktion ausführen.' });

export default async ({ go, ev, shot, sleep, errors }) => {
  const fails = [];
  const check = (ok, what) => { console.log(ok ? '  ok  ' : '  FAIL', what); if (!ok) fails.push(what); };
  const top = `[...document.querySelectorAll('.sheet:not(.is-closing)')].pop()`;
  const title = () => ev(`${top}?.querySelector('.sheet__title')?.textContent || ''`);
  const clickText = (re, scope = top) => ev(`(() => { const el = [...(${scope})?.querySelectorAll('button') || []].filter((b) => b.offsetParent && !b.disabled).find((b) => new RegExp(${JSON.stringify(re)}).test(b.textContent.trim())); if (!el) return false; el.click(); return true; })()`);
  const closeAll = async () => { for (let i = 0; i < 4; i++) { await ev(`${top}?.querySelector('.sheet__close')?.click()`); await sleep(300); } };
  const ops = () => ev(`import('./src/ui/game/store.js').then((m) => JSON.stringify(Object.values(m.gameState().engine.operatives).map((o) => ({ id: o.id, p: o.player, w: o.wounds, max: o.stats.wounds, down: o.incapacitated }))))`).then(JSON.parse);
  const log = () => ev(`import('./src/ui/game/store.js').then((m) => JSON.stringify(m.gameState().engine.log.map((x) => x.type)))`).then(JSON.parse);
  // open the sheet of the i-th operative still in play and enter lethal damage
  const lethal = async (i) => {
    await ev(`Promise.all([import('./src/ui/game/store.js'), import('./src/ui/game/ops.js')]).then(([m, o]) => { const e = m.gameState().engine; const op = Object.values(e.operatives).filter((x) => !x.incapacitated)[${i}]; o.openOperativeSheet(e, op.id); })`); await sleep(500);
    await ev(`(() => { const s = ${top}; const inp = s.querySelector('.damage-input input'); inp.value = '99'; inp.dispatchEvent(new Event('input', { bubbles: true })); s.querySelector('.damage-input .btn').click(); })()`);
    await sleep(600);
  };

  await go(BASE + '#/');
  await sleep(800);
  await ev(`(() => { for (const k of Object.keys(localStorage)) localStorage.removeItem(k); })()`);
  await ev(`import('./src/core/roster.js').then((m) => m.importKtpack(${JSON.stringify(pack)}))`);
  await go(BASE + '#/game/new');
  await ev('location.reload()'); await sleep(1500);
  await ev(`import('./src/ui/app.js').then((m) => m.app.store.dispatch({ type: 'settings/set', patch: { diceMode: 'virtual' }, meta: { undo: false } }))`);
  await sleep(300);
  for (let i = 0; i < 260; i++) {
    await ev(STEP); await sleep(140);
    if (/bereiten Kämpfer aktivieren/.test(await ev(`document.querySelector('main .game-step .panel__title')?.textContent || ''`))) break;
  }
  const before = await ops();
  check(before.length >= 4 && before.every((o) => !o.down), `in the firefight phase with ${before.length} operatives`);

  // 1. stays in play with 2 wounds
  await lethal(0);
  check(/kampfunfähig/.test(await title()), `lethal damage opens the step (${await title()})`);
  check(await ev(`${top}.querySelectorAll('.incap-hints .ability').length >= 1`), 'team rules that mention incapacitation are listed');
  check(await ev(`!!${top}.querySelector('.rule-btn, .info-btn')`), 'the rule is one tap away');
  await shot('incap-ask', true);
  check(await clickText('^Bleibt im Spiel$'), 'choose "stays in play"'); await sleep(300);
  await ev(`(() => { const i = ${top}.querySelector('input[type=number]'); i.value = '2'; })()`);
  await shot('incap-stay');
  check(await clickText('^Im Spiel lassen$'), 'confirm'); await sleep(500);
  let now = await ops();
  check(now.filter((o) => o.down).length === 0 && now.some((o) => o.w === 2), 'the operative stays in play with 2 wounds');
  await closeAll();

  // 2. one free action, then removed
  await lethal(1);
  check(await clickText('^Eine kostenlose Aktion'), 'choose "one free action"'); await sleep(300);
  await shot('incap-last-action');
  check(await clickText('^Erledigt'), 'done'); await sleep(500);
  now = await ops();
  check(now.filter((o) => o.down).length === 1 && (await log()).includes('last-action'), 'removed, the free action is in the log');
  await closeAll();

  // 3. removed (the normal case): one tap
  await lethal(1);
  check(await clickText('^Entfernen$'), 'choose "remove"'); await sleep(500);
  now = await ops();
  check(now.filter((o) => o.down).length === 2, 'removed');
  await closeAll();
  const ov = await ev(`document.documentElement.scrollWidth`);
  check(ov <= 390, `no overflow at 390 px (${ov})`);

  console.log(fails.length || errors.length ? 'SMOKE FAILED' : 'SMOKE OK');
  for (const f of fails) console.log('  ✗', f);
};
