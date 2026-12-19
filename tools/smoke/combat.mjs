// Smoke test: one Shoot action with a Blast weapon through the combat assistant inside a real game (virtual dice),
// plus the datacard action and the kill team reference sheet. The team is invented.
const BASE = process.env.KT_BASE || 'http://127.0.0.1:8080/';
const PACK = {
  format: 'ktpack', formatVersion: 1, id: 'smoke-combat-fiktiv', name: 'Smoke Gefecht (fiktiv)',
  teams: [{
    id: 'glutgarde', name: 'Glutgarde (fiktiv)', faction: 'Testfraktion', archetypes: ['security', 'seek-and-destroy'],
    factionRules: [{ id: 'glutherz', name: 'Glutherz (fiktiv)', text: 'Erfundene Fraktionsregel.' }],
    operatives: [
      { id: 'rost-hauptmann', name: 'Rost-Hauptmann (fiktiv)', apl: 3, move: 6, save: 4, wounds: 9, actions: [{ id: 'glutruf', name: 'Glutruf (fiktiv)', ap: 1, text: 'Erfundene Aktion.' }],
        weapons: [{ id: 'zischer', name: 'Zischer (fiktiv)', type: 'R', profiles: [{ atk: 4, hit: 3, dmg: [3, 4], wr: ['piercing:1', 'blast:2'] }] },
          { id: 'klinge', name: 'Rostklinge (fiktiv)', type: 'M', profiles: [{ atk: 4, hit: 3, dmg: [4, 5], wr: ['lethal:5'] }] }] },
      { id: 'rost-waechter', name: 'Rostwächter (fiktiv)', apl: 2, move: 6, save: 4, wounds: 7, max: 5,
        weapons: [{ id: 'speer', name: 'Rostspeer (fiktiv)', type: 'M', profiles: [{ atk: 3, hit: 4, dmg: [3, 4], wr: [] }] }] },
    ],
    ploys: { strategy: [{ id: 'rostregen', name: 'Rostregen', cp: 1, text: 'Erfunden.' }], firefight: [{ id: 'rostnebel', name: 'Rostnebel', cp: 1, text: 'Erfunden.' }] },
  }],
};

const STEP = `(() => {
  const q = (s, r = document) => [...r.querySelectorAll(s)];
  const txt = (el) => el.textContent.trim();
  const vis = (el) => el.offsetParent !== null && !el.disabled;
  const sheet = q('.sheet').pop();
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
  // sheets for conditions / AP choice: answer yes, confirm / take the reduced cost
  if (sheet) {
    const yes = q('.situation', sheet).map((s) => q('button', s).find((b) => txt(b) === 'Ja')).filter((b) => b && !b.classList.contains('btn--primary'));
    if (yes.length) return click(yes[0], 'yes');
  }
  const pick = q('.ops-grid .op-card', root).find(vis);
  const prompt = root.querySelector('.game-step .panel__title')?.textContent || '';
  if (pick && (/aktivieren$/.test(prompt) || /Ziel|Gegner/.test(title) || /Gegenmaßnahme\\?/.test(prompt)) && !root.querySelector('.op-card.is-highlight')) return click(pick, 'op');
  const acts = q('.action-btn', root).filter(vis);
  if (acts.length && !window.__acted?.[prompt]) { (window.__acted ||= {})[prompt] = 1; const a = acts.find((b) => /Neu positionieren|Platzieren|Sprinten/.test(txt(b))) || acts.find((b) => !/Schießen|Kampf|Angriff|Wachsam/.test(txt(b))); if (a) return click(a, 'action'); }
  const prim = q('.btn--primary', root).filter(vis).pop();
  if (prim) return click(prim, 'primary');
  const pass = q('.btn', root).filter(vis).find((b) => /^(Passen|Keine Gegenmaßnahme)$/.test(txt(b)));
  if (pass) return click(pass, 'pass');
  return { title, did: null, hash: location.hash };
})()`;

export default async ({ go, ev, shot, sleep, errors }) => {
  await go(BASE + '#/');
  await sleep(800);
  await ev(`(() => { for (const k of Object.keys(localStorage)) localStorage.removeItem(k); })()`);
  await ev(`import('./src/core/roster.js').then((m) => m.importKtpack(${JSON.stringify(PACK)}))`);
  await go(BASE + '#/game/new');
  await ev('location.reload()'); await sleep(1500);
  await ev(`import('./src/ui/app.js').then((m) => m.app.store.dispatch({ type: 'settings/set', patch: { diceMode: 'virtual' }, meta: { undo: false } }))`);
  for (let i = 0; i < 200; i++) {
    const r = await ev(STEP); await sleep(120);
    if (/bereiten Kämpfer aktivieren/.test(r.title)) break;
  }
  await ev(`document.querySelector('.game-step .ops-grid .op-card').click()`); await sleep(300);
  await ev(`document.querySelector('input[type=radio][value=engage]').click()`); await sleep(200);
  console.log('activate', await ev(`(() => { const b = [...document.querySelectorAll('.game-step .btn--primary')].pop(); b.click(); return b.textContent; })()`)); await sleep(500);
  const clickText = (txt, scope = 'document') => ev(`(() => { const el = [...${scope}.querySelectorAll('button')].filter(b => b.offsetParent && !b.disabled).find(b => b.textContent.trim().startsWith(${JSON.stringify(txt)})); if (!el) return 'none'; el.click(); return 'ok'; })()`);
  console.log('unique action offered:', await ev(`[...document.querySelectorAll('.action-btn')].some((x) => /Glutruf/.test(x.textContent))`));
  console.log('nein', await ev(`(() => { const b = [...document.querySelectorAll('.situation button')].find(x => x.textContent.trim() === 'Nein'); b.click(); return 'ok'; })()`)); await sleep(300);
  console.log('shoot', await ev(`(() => { const b = [...document.querySelectorAll('.action-btn')].find(x => /Schießen/.test(x.textContent)); if (!b) return 'none: ' + [...document.querySelectorAll('.blocked-actions li')].map(l => l.textContent).join(' | '); b.click(); return 'ok'; })()`)); await sleep(500);
  await shot('after-shoot-click', true);
  for (let k = 0; k < 6; k++) {
    const r = await ev(`(() => { const sh = [...document.querySelectorAll('.sheet:not(.is-closing)')].pop(); if (!sh) return 'no sheet'; const t = sh.querySelector('.sheet__title')?.textContent; const yes = [...sh.querySelectorAll('.situation button')].find(b => b.textContent.trim() === 'Nein' && !b.classList.contains('btn--primary')); if (yes) { yes.click(); return 'cond-nein ' + t; } const pr = [...sh.querySelectorAll('.btn--primary')].filter(b => b.offsetParent && !b.disabled).pop(); if (pr) { pr.click(); return 'primary ' + t + ': ' + pr.textContent.trim(); } const oc = sh.querySelector('.op-card'); if (oc) { oc.click(); return 'target ' + oc.textContent.slice(0, 30); } return 'stuck ' + t; })()`);
    console.log('pre', k, r); await sleep(400);
    if (/target/.test(r)) break;
  }
  await sleep(800);
  await shot('combat-open', true);
  let last = '';
  for (let k = 0; k < 120; k++) {
    const r = await ev(`(() => {
      const sh = [...document.querySelectorAll('.sheet:not(.is-closing)')].pop();
      if (!sh) return 'closed';
      const head = (sh.querySelector('.cbt-step__title, .cbt-head, .sheet__title')?.textContent || '').trim().slice(0, 60);
      const btns = [...sh.querySelectorAll('button')].filter(b => b.offsetParent && !b.disabled);
      const boxes = [...sh.querySelectorAll('.cbt-targets input[type=checkbox]')];
      if (boxes.length && !boxes.some(b => b.checked) && !window.__ticked) { window.__ticked = 1; boxes[0].click(); return head + ' >> tick secondary'; }
      const roll = btns.find(b => /Würfeln|würfeln/.test(b.textContent));
      if (roll) { roll.click(); return head + ' >> roll'; }
      const pr = btns.filter(b => b.classList.contains('btn--primary')).pop();
      if (pr) { pr.click(); return head + ' >> ' + pr.textContent.trim().slice(0, 40); }
      const nomore = btns.find(b => /^Keine weiteren|^Fertig|^Übernehmen|^Weiter/.test(b.textContent.trim()));
      if (nomore) { nomore.click(); return head + ' >> ' + nomore.textContent.trim().slice(0, 40); }
      return head + ' >> STUCK: ' + btns.map(b => b.textContent.trim().slice(0, 20)).join(' | ');
    })()`);
    if (r !== last) console.log('cbt', k, r);
    if (r !== last && !/roll$/.test(r)) await shot('cbt-' + k, true);
    last = r;
    await sleep(350);
    if (r === 'closed' || /STUCK/.test(r)) break;
  }
  await sleep(500);
  await shot('after-combat', true);
  console.log('route after combat', await ev('location.hash'));
  console.log('team sheet', await clickText('Kill Teams')); await sleep(500);
  console.log('team sheet text:', (await ev(`[...document.querySelectorAll('.sheet')].pop()?.innerText`))?.replace(/\n+/g, ' | ').slice(0, 300));
  await shot('team-sheet', true);
  console.log('status', (await ev('document.querySelector(".status-strip")?.innerText'))?.replace(/\n/g, ' '));
  console.log('main', (await ev('document.querySelector("main")?.innerText'))?.slice(0, 400));
};
