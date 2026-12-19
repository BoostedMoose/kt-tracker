// Smoke test: rule access and newcomer help in the game flow. Plays into a game (guided view), opens rule sheets
// from several steps (tip, phase track, blocked action, operative sheet, glossary search), toggles the newcomer mode,
// opens the combat assistant, then switches to the compact view and activates an operative there. The team is invented.
// Run: KT_SMOKE_PORT=9337 KT_SMOKE_OUT=<dir> node tools/smoke/cdp.mjs tools/smoke/help.mjs  (dev server on :8080)
const BASE = process.env.KT_BASE || 'http://127.0.0.1:8080/';
export const PACK = {
  format: 'ktpack', formatVersion: 1, id: 'smoke-help-fiktiv', name: 'Smoke Hilfe (fiktiv)',
  teams: [{
    id: 'aschenwacht', name: 'Aschenwacht (fiktiv)', faction: 'Testfraktion', archetypes: ['security', 'seek-and-destroy'],
    operatives: [
      { id: 'asch-hauptmann', name: 'Aschen-Hauptmann (fiktiv)', apl: 3, move: 6, save: 4, wounds: 9,
        weapons: [{ id: 'funkenwerfer', name: 'Funkenwerfer (fiktiv)', type: 'R', profiles: [{ atk: 4, hit: 3, dmg: [3, 4], wr: ['piercing:1'] }] },
          { id: 'glutbeil', name: 'Glutbeil (fiktiv)', type: 'M', profiles: [{ atk: 4, hit: 3, dmg: [4, 5], wr: ['lethal:5'] }] }] },
      { id: 'asch-waechter', name: 'Aschenwächter (fiktiv)', apl: 2, move: 6, save: 4, wounds: 7, max: 5,
        weapons: [{ id: 'russspeer', name: 'Rußspeer (fiktiv)', type: 'M', profiles: [{ atk: 3, hit: 4, dmg: [3, 4], wr: [] }] }] },
    ],
    ploys: { strategy: [{ id: 'aschenregen', name: 'Aschenregen', cp: 1, text: 'Erfunden.' }], firefight: [{ id: 'aschennebel', name: 'Aschennebel', cp: 1, text: 'Erfunden.' }] },
  }],
};

// same click heuristic as game.mjs: one step per call
export const STEP = `(() => {
  const q = (s, r = document) => [...r.querySelectorAll(s)];
  const txt = (el) => el.textContent.trim();
  const vis = (el) => el.offsetParent !== null && !el.disabled;
  const sheet = q('.sheet:not(.is-closing)').pop();
  const root = sheet || document.querySelector('main') || document.body;
  const title = (sheet ? 'SHEET ' : '') + (root.querySelector('.panel__title, .sheet__title')?.textContent || '').trim();
  const click = (el, what) => { el.click(); return { title, did: what + ': ' + txt(el).slice(0, 40), hash: location.hash }; };
  const reveal = q('.secret-gate button', root).find((b) => /anzeigen/.test(txt(b)));
  if (reveal) return click(reveal, 'reveal');
  const groups = {};
  q('input[type=radio]', root).forEach((r) => (groups[r.name] ||= []).push(r));
  for (const [n, rs] of Object.entries(groups)) if (!rs.some((r) => r.checked)) return click(rs[0], 'radio ' + n);
  for (const p of q('.die-pick', root)) if (!p.querySelector('.is-selected')) { const i = q('.die-pick', root).indexOf(p); return click(p.querySelectorAll('button')[i === 0 ? 5 : 2], 'die'); }
  const rollBtn = q('.dice-input .btn--primary', root)[0]; if (rollBtn && q('.die--empty', root).length) return click(rollBtn, 'roll');
  const sel = q('.op-picker', root)[0];
  if (sel && /: 0/.test(root.textContent)) { const plus = q('.op-picker .btn', root).filter((b) => txt(b) === '+'); plus.forEach((b) => b.click()); return { title, did: 'plus x' + plus.length }; }
  const pickBtn = q('.pick-row .pick-btn', root).filter(vis);
  if (pickBtn.length && !pickBtn.some((b) => b.classList.contains('is-on'))) return click(pickBtn[0], 'pick');
  const prim = q('.btn--primary', root).filter(vis).pop();
  if (prim) return click(prim, 'primary');
  const pass = q('.btn', root).filter(vis).find((b) => /^(Passen|Keine Gegenmaßnahme)$/.test(txt(b)));
  if (pass) return click(pass, 'pass');
  return { title, did: null, hash: location.hash };
})()`;

export default async ({ go, ev, shot, sleep, errors }) => {
  const fails = [];
  const check = (ok, what) => { console.log(ok ? '  ok  ' : '  FAIL', what); if (!ok) fails.push(what); };
  const topSheet = `[...document.querySelectorAll('.sheet:not(.is-closing)')].pop()`;
  const sheetTitle = () => ev(`${topSheet}?.querySelector('.sheet__title')?.textContent || ''`);
  const closeTop = async () => { await ev(`${topSheet}?.querySelector('.sheet__close')?.click()`); await sleep(350); };
  const clickSel = async (sel, scope = 'document') => ev(`(() => { const el = [...${scope}.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.offsetParent); if (!el) return false; el.click(); return true; })()`);
  const clickText = async (re, sel = 'button', scope = 'document') => ev(`(() => { const el = [...${scope}.querySelectorAll(${JSON.stringify(sel)})].filter((b) => b.offsetParent && !b.disabled).find((b) => new RegExp(${JSON.stringify(re)}).test(b.textContent.trim())); if (!el) return false; el.click(); return true; })()`);
  const counts = () => ev(`JSON.stringify({ tips: document.querySelectorAll('main .tip').length, rule: document.querySelectorAll('main .rule-btn').length, info: document.querySelectorAll('main .info-btn').length, why: document.querySelectorAll('main .why-line').length })`);
  const prompt = () => ev(`document.querySelector('main .game-step .panel__title')?.textContent || ''`);
  // nothing may stick out of a 390 px wide screen
  const overflow = () => ev(`(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll('main *, .sheet *')].filter((el) => el.offsetParent && el.getBoundingClientRect().right > w + 1 && !el.closest('.phase-track, .hand__cards, .dice-row, .cbt-progress, .field__tokens')).slice(0, 5).map((el) => el.className || el.tagName).join(' | '); })()`);

  await go(BASE + '#/');
  await sleep(800);
  await ev(`(() => { for (const k of Object.keys(localStorage)) localStorage.removeItem(k); })()`);
  await ev(`import('./src/core/roster.js').then((m) => m.importKtpack(${JSON.stringify(PACK)}))`);
  await go(BASE + '#/game/new');
  await ev('location.reload()'); await sleep(1500);
  await ev(`import('./src/ui/app.js').then((m) => m.app.store.dispatch({ type: 'settings/set', patch: { diceMode: 'virtual' }, meta: { undo: false } }))`);
  await sleep(300);
  check(await ev(`document.querySelectorAll('.choices .info-btn').length >= 3`), 'start form: rule "i" for each kind of game and option');
  await shot('help-start', true);

  // --- setup and strategy phase: screenshot the first screen of each step ---
  const seen = new Set();
  let tipsInSetup = 0;
  for (let i = 0; i < 260; i++) {
    const r = await ev(STEP); await sleep(140);
    const p = await prompt();
    if (!seen.has(r.title) && !r.title.startsWith('SHEET')) {
      seen.add(r.title);
      tipsInSetup += await ev(`document.querySelectorAll('main .tip').length`);
      if (seen.size <= 4 || /Initiative|Bereit|Manöver|aktivieren/.test(r.title)) await shot('step-' + r.title.replace(/[^\wäöüÄÖÜ]+/g, '_').slice(0, 30), true);
    }
    if (/bereiten Kämpfer aktivieren/.test(p)) break;
  }
  check(tipsInSetup > 3, `newcomer tips shown in setup/strategy steps (${tipsInSetup})`);
  console.log('guided choose-operative', await counts());
  check(/aktivieren/.test(await prompt()), 'reached the firefight phase');

  // tip → rule sheet
  check(await clickSel('main .tip'), 'tap a tip'); await sleep(500);
  const tipTitle = await sheetTitle();
  check(!!tipTitle, `tip opens its rule sheet (${tipTitle})`);
  await shot('sheet-from-tip', true);
  await closeTop();
  // phase track → turning point rule
  check(await clickSel('.phase-track-wrap .info-btn'), 'phase track rule button'); await sleep(500);
  console.log('  phase track sheet:', await sheetTitle());
  await closeTop();
  // header legend
  check(await clickSel('.tp-pips--btn'), 'score bar legend'); await sleep(500);
  await shot('scoreline-legend', true);
  await closeTop();

  // --- activation (guided) ---
  await ev(`document.querySelector('.token.is-pickable').click()`); await sleep(300);
  await ev(`document.querySelector('.order-btn--engage').click()`); await sleep(600);
  await ev(`(() => { const b = [...document.querySelectorAll('.situation button')].find((x) => x.textContent.trim() === 'Nein'); b?.click(); })()`); await sleep(400);
  await ev(`(() => { const d = document.querySelector('.blocked-actions'); if (d) d.open = true; })()`); await sleep(200);
  console.log('guided activation', await counts());
  await shot('guided-activation', true);
  check(await ev(`document.querySelectorAll('.blocked-item .info-btn').length > 0`), 'blocked actions carry the rule behind the reason');
  check(await clickSel('.blocked-item__reasons .info-btn'), 'tap a blocked reason'); await sleep(500);
  console.log('  blocked reason sheet:', await sheetTitle());
  await shot('sheet-from-blocked', true);
  await closeTop();
  const ov1 = await overflow();
  check(!ov1, `nothing cut off at 390 px (activation) ${ov1}`);

  // operative sheet: stat names open the stat rules
  check(await clickSel('main .op-card'), 'open operative sheet'); await sleep(500);
  await shot('operative-sheet', true);
  check(await clickSel('.stat-link', topSheet), 'stat name opens its rule'); await sleep(500);
  console.log('  stat sheet:', await sheetTitle());
  await closeTop(); await closeTop();

  // glossary search without leaving the game
  check(await clickText('^Begriffe$'), 'tools: Begriffe'); await sleep(500);
  await shot('glossary-az', true);
  const n0 = await ev(`${topSheet}.querySelectorAll('.gloss-row').length`);
  check(n0 > 50, `glossary lists terms A–Z (${n0})`);
  await ev(`(() => { const i = ${topSheet}.querySelector('input[type=search]'); i.value = 'Deckung'; i.dispatchEvent(new Event('input')); })()`); await sleep(600);
  const n1 = await ev(`${topSheet}.querySelectorAll('.gloss-row').length`);
  check(n1 > 0 && n1 < n0, `search "Deckung" narrows the list (${n1})`);
  await shot('glossary-search', true);
  await clickSel('.gloss-row', topSheet); await sleep(500);
  console.log('  glossary hit sheet:', await sheetTitle());
  await shot('glossary-rule', true);
  await closeTop(); await closeTop();
  check(/game$/.test(await ev('location.hash')), 'still on the game screen after the glossary');

  // newcomer mode off: tips gone, rule buttons stay
  const on = JSON.parse(await counts());
  check(await clickSel('.help-toggle'), 'toggle newcomer mode off'); await sleep(500);
  const off = JSON.parse(await counts());
  console.log('  on', JSON.stringify(on), 'off', JSON.stringify(off));
  check(on.tips > 0 && off.tips === 0, 'tips hide when the newcomer mode is off');
  check(off.rule === on.rule && off.rule > 0, 'rule buttons stay when the newcomer mode is off');
  await shot('guided-activation-help-off', true);
  await clickSel('.help-toggle'); await sleep(400);
  check(JSON.parse(await counts()).tips > 0, 'tips back after switching on');

  // --- combat assistant: Shoot ---
  check(await ev(`(() => { const b = [...document.querySelectorAll('.action-btn')].find((x) => /Schießen/.test(x.textContent)); if (!b) return false; b.click(); return true; })()`), 'Shoot offered'); await sleep(600);
  for (let k = 0; k < 4; k++) {
    const t = await sheetTitle();
    if (/Ziel/.test(t)) break;
    await ev(`(() => { const sh = ${topSheet}; const no = [...sh.querySelectorAll('.situation button')].find((b) => b.textContent.trim() === 'Nein' && !b.classList.contains('btn--primary')); if (no) return no.click(); const pr = [...sh.querySelectorAll('.btn--primary')].pop(); pr?.click(); })()`); await sleep(400);
  }
  await shot('target-sheet', true);
  check(await ev(`${topSheet}.querySelectorAll('.tip').length > 0`), 'target sheet has a newcomer tip');
  await clickSel('.op-card', topSheet); await sleep(900);
  check(await ev(`!!document.querySelector('.sheet--combat')`), 'combat assistant open');
  await shot('combat-weapon', true);
  check(await ev(`document.querySelectorAll('.sheet--combat .tip').length > 0`), 'combat step has a newcomer tip');
  await clickText('^Weiter', 'button', topSheet); await sleep(500);
  await shot('combat-context', true);
  await ev(`(() => { const b = ${topSheet}.querySelector('.sheet__body'); b.scrollTop = b.scrollHeight; })()`); await sleep(300);
  await shot('combat-context-facts');
  check(await ev(`document.querySelectorAll('.sheet--combat .cbt-facts .info-btn').length >= 3`), 'target facts carry their rules');
  const ov2 = await overflow();
  check(!ov2, `nothing cut off at 390 px (combat) ${ov2}`);
  // cancel the combat (confirm the cancel dialog)
  await closeTop(); await sleep(400);
  await ev(`(() => { const d = document.querySelector('.dialog'); const b = d && [...d.querySelectorAll('button')].find((x) => x.classList.contains('btn--danger') || x.classList.contains('btn--primary')); b?.click(); })()`); await sleep(500);
  while (await ev(`!!${topSheet}`)) await closeTop();

  // --- compact view ---
  await clickText('^Aktivierung beenden$'); await sleep(600);
  check(await clickText('^Kompakt-Ansicht$'), 'switch to the compact view'); await sleep(600);
  for (let i = 0; i < 20 && !/aktivieren/.test(await prompt()); i++) { await ev(STEP); await sleep(200); }
  await shot('compact-choose', true);
  await ev(`document.querySelector('.token.is-pickable')?.click()`); await sleep(300);
  await ev(`document.querySelector('.order-btn--conceal')?.click()`); await sleep(600);
  const c = JSON.parse(await counts());
  console.log('compact activation', JSON.stringify(c));
  check(c.tips > 0 && c.rule > 0, 'compact activation has tips and rule buttons');
  await shot('compact-activation', true);
  const ov3 = await overflow();
  check(!ov3, `nothing cut off at 390 px (compact) ${ov3}`);

  // settings row
  await go(BASE + '#/settings'); await sleep(800);
  check(await ev(`!!document.querySelector('input[name=newcomer][value=on]:checked')`), 'settings: newcomer mode on by default');
  await shot('settings', true);

  console.log(fails.length || errors.length ? `SMOKE FAILED (${fails.length})` : 'SMOKE OK');
};
