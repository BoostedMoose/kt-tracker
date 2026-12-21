// Smoke test: options a kill team selects for the battle, the core ploy in the hand, and the token letters.
// Plays into the firefight phase (guided view, invented team whose operatives carry options), then checks:
// the hand shows the Command Re-roll and can book it more than once; the options sheet stores a choice and the
// chosen option becomes a card; the wizard offered the options with the operatives; tokens carry name-based letters.
// Run: KT_SMOKE_PORT=9339 KT_SMOKE_OUT=<dir> node tools/smoke/cdp.mjs tools/smoke/options.mjs  (dev server on :8080)
import { PACK, STEP } from './help.mjs';
const BASE = process.env.KT_BASE || 'http://127.0.0.1:8080/';
const pack = JSON.parse(JSON.stringify(PACK));
pack.id = 'smoke-options-fiktiv';
const OPTIONS = [
  { id: 'zaeh', name: '[GT] Zäh (fiktiv)', text: '*Erfunden: Wähle eine Glut-Taktik.*\nDieser Kämpfer ignoriert die erste Verletzung.' },
  { id: 'flink', name: '[GT] Flink (fiktiv)', text: '*Erfunden: Wähle eine Glut-Taktik.*\nDieser Kämpfer bewegt sich 1 Zoll weiter.' },
];
for (const op of pack.teams[0].operatives) op.options = JSON.parse(JSON.stringify(OPTIONS));

export default async ({ go, ev, shot, sleep, errors }) => {
  const fails = [];
  const check = (ok, what) => { console.log(ok ? '  ok  ' : '  FAIL', what); if (!ok) fails.push(what); };
  const top = `[...document.querySelectorAll('.sheet:not(.is-closing)')].pop()`;
  const clickText = (re, scope = top) => ev(`(() => { const el = [...(${scope})?.querySelectorAll('button') || []].filter((b) => b.offsetParent && !b.disabled).find((b) => new RegExp(${JSON.stringify(re)}).test(b.textContent.trim())); if (!el) return false; el.click(); return true; })()`);
  const closeAll = async () => { for (let i = 0; i < 4; i++) { await ev(`${top}?.querySelector('.sheet__close')?.click()`); await sleep(300); } };
  const cards = () => ev(`JSON.stringify([...document.querySelectorAll('main .hand .card')].map((c) => ({ cls: c.className, name: c.querySelector('.card__name')?.textContent || '' })))`).then(JSON.parse);
  const state = () => ev(`import('./src/ui/game/store.js').then((m) => { const g = m.gameState(); const p = document.querySelector('main .hand').classList.contains('player-a') ? 'A' : 'B'; return JSON.stringify({ p, cp: g.engine.players[p].cp, options: g.memo?.[p]?.options || {} }); })`).then(JSON.parse);

  await go(BASE + '#/');
  await sleep(800);
  await ev(`(() => { for (const k of Object.keys(localStorage)) localStorage.removeItem(k); })()`);
  await ev(`import('./src/core/roster.js').then((m) => m.importKtpack(${JSON.stringify(pack)}))`);
  await go(BASE + '#/game/new');
  await ev('location.reload()'); await sleep(1500);
  await ev(`import('./src/ui/app.js').then((m) => m.app.store.dispatch({ type: 'settings/set', patch: { diceMode: 'virtual' }, meta: { undo: false } }))`);
  await sleep(300);
  let inWizard = false;
  for (let i = 0; i < 260; i++) {
    if (!inWizard && (await ev(`document.querySelectorAll('main .opt-row').length`)) === OPTIONS.length) { inWizard = true; await shot('wizard-options', true); }
    await ev(STEP); await sleep(140);
    if (/bereiten Kämpfer aktivieren/.test(await ev(`document.querySelector('main .game-step .panel__title')?.textContent || ''`))) break;
  }
  check(inWizard, 'the operative selection step offers the team options');

  // token letters come from the names: "Aschen-Hauptmann" → AH, "Aschenwächter" → As
  const faces = await ev(`JSON.stringify([...document.querySelectorAll('main .token')].map((x) => [x.title, x.querySelector('.token__face').textContent]))`).then(JSON.parse);
  check(faces.length >= 4 && faces.every(([name, face]) => (/Hauptmann/.test(name) ? /^AH/.test(face) : /^As/.test(face))), `token letters follow the names (${faces.map((f) => f[1]).join(' ')})`);

  // the core ploy is a card in the hand and can be used more than once per turning point
  let hand = await cards();
  check(hand.some((c) => /Befehlswiederholungswurf/.test(c.name) && /card--fp/.test(c.cls)), `Command Re-roll is in the hand (${hand.map((c) => c.name).join(' | ')})`);
  const before = await state();
  await ev(`[...document.querySelectorAll('main .hand .card')].find((c) => /Befehlswiederholungswurf/.test(c.textContent)).click()`); await sleep(400);
  check(await ev(`!!${top}.querySelector('.why-link')`), 'its sheet links the rule');
  await shot('command-re-roll');
  check(await clickText('einsetzen|Einsetzen'), 'use it'); await sleep(300);
  check(await clickText('einsetzen|Einsetzen'), 'use it a second time'); await sleep(300);
  const after = await state();
  check(after.cp === before.cp - 2, `2 CP are spent (${before.cp} → ${after.cp})`);
  await closeAll();

  // choose an option during the battle: it is stored and becomes a card
  hand = await cards();
  check(hand.some((c) => /card--pick/.test(c.cls)), 'the hand has a "choose options" card');
  await ev(`document.querySelector('main .hand .card--pick').click()`); await sleep(400);
  check((await ev(`${top}.querySelectorAll('.opt-row').length`)) === OPTIONS.length, 'the sheet lists the options once each');
  check(await ev(`/GT/.test(${top}.querySelector('.opt-group h4')?.textContent || '')`), 'grouped by their tag');
  check(await clickText('^Zäh'), 'choose one'); await sleep(400);
  await shot('options-sheet');
  await closeAll();
  const chosen = await state();
  check(Object.values(chosen.options).filter(Boolean).length === 1, 'the choice is stored with the game');
  hand = await cards();
  check(hand.some((c) => /card--opt/.test(c.cls) && /^Zäh/.test(c.name)), 'the chosen option is a card in the hand');
  await shot('hand-with-option', true);

  console.log('\n--- page errors ---\n' + (errors.length ? errors.join('\n') : '(none)'));
  console.log(fails.length ? `SMOKE FAILED (${fails.length})` : 'SMOKE OK');
};
