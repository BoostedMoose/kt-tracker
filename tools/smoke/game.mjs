// Smoke test: import an invented team, click through the whole wizard and a full game with heuristics.
// Env: KT_VIEW = guided (default) | compact, KT_MISSION = approved-ops-2026 (default) | core | lite, KT_OPTIONS=minimal leaves out all optional components.
const BASE = process.env.KT_BASE || 'http://127.0.0.1:8080/';
const MISSION = process.env.KT_MISSION || 'approved-ops-2026';
const MINIMAL = process.env.KT_OPTIONS === 'minimal';
const PACK = {
  format: 'ktpack', formatVersion: 1, id: 'smoke-fiktiv', name: 'Smoke (fiktiv)',
  teams: [{
    id: 'rostgarde', name: 'Rostgarde (fiktiv)', faction: 'Testfraktion', archetypes: ['security', 'seek-and-destroy'],
    operatives: [
      { id: 'rost-hauptmann', name: 'Rost-Hauptmann (fiktiv)', apl: 3, move: 6, save: 4, wounds: 9,
        weapons: [{ id: 'zischer', name: 'Zischer (fiktiv)', type: 'R', profiles: [{ atk: 4, hit: 3, dmg: [3, 4], wr: ['piercing:1'] }] },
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
  // operatives are picked on the battle table: tap a glowing token, then the order tile (primary)
  const tok = sheet ? [] : q('.token.is-pickable').filter(vis);
  if (tok.length && !document.querySelector('.token.is-picked')) return click(tok[0], 'token');
  const pick = q('.ops-grid .op-card', root).find(vis);
  const prompt = root.querySelector('.game-step .panel__title')?.textContent || '';
  if (pick && (/aktivieren$/.test(prompt) || /Ziel|Gegner/.test(title) || /Gegenmaßnahme\\?/.test(prompt)) && !root.querySelector('.op-card.is-highlight')) return click(pick, 'op');
  const acts = q('.action-btn', root).filter(vis);
  if (acts.length && !window.__acted?.[prompt]) { (window.__acted ||= {})[prompt] = 1; const a = acts.find((b) => /Neu positionieren|Platzieren|Sprinten/.test(txt(b))) || acts.find((b) => !/Schießen|Kampf|Angriff|Wachsam/.test(txt(b))); if (a) return click(a, 'action'); }
  const pickBtn = q('.pick-row .pick-btn', root).filter(vis);
  if (pickBtn.length && !pickBtn.some((b) => b.classList.contains('is-on'))) return click(pickBtn[0], 'pick');
  const prim = q('.btn--primary', root).filter(vis).pop();
  if (prim) return click(prim, 'primary');
  const pass = q('.btn', root).filter(vis).find((b) => /^(Passen|Keine Gegenmaßnahme)$/.test(txt(b)));
  if (pass) return click(pass, 'pass');
  return { title, did: null, hash: location.hash };
})()`;

export default async ({ go, ev, shot, sleep, errors }) => {
  await go(BASE + '#/');
  await sleep(800);
  const imp = await ev(`import('./src/core/roster.js').then(async (m) => { const r = await m.importKtpack(${JSON.stringify(PACK)}); return JSON.stringify({ ok: r.ok, added: r.added, errors: r.errors }); })`);
  console.log('import', imp);
  // start from a clean slate: drop a game left over from an earlier run
  await ev(`(() => { for (const k of Object.keys(localStorage)) localStorage.removeItem(k); })()`);
  await go(BASE + '#/game/new');
  await ev('location.reload()'); await sleep(1500);
  const picked = await ev(`(() => { const r = [...document.querySelectorAll('input[type=radio]')].find((x) => x.value === ${JSON.stringify(MISSION)}); if (!r) return 'no radio'; r.click(); return r.closest('label, .choice')?.className || 'clicked'; })()`);
  console.log('mission', MISSION, '->', picked);
  if (process.env.KT_VIEW) console.log('view', process.env.KT_VIEW, await ev(`(() => { const r = [...document.querySelectorAll('input[type=radio][name=view]')].find((x) => x.value === ${JSON.stringify(process.env.KT_VIEW)}); if (!r) return 'no radio'; r.click(); return 'ok'; })()`));
  if (MINIMAL) console.log('minimal', await ev(`(() => { const b = [...document.querySelectorAll('.game-options .btn')].find((x) => /Einfach/.test(x.textContent)); if (!b) return 'no button'; b.click(); return [...document.querySelectorAll('.game-options input:checked')].length + ' checked'; })()`));
  await shot('wizard-start', true);
  const seen = new Set();
  let stuck = 0, same = 0, last = null, over = false;
  for (let i = 0; i < 400; i++) {
    const r = await ev(STEP);
    await sleep(150);
    const key = (r.hash || '') + '|' + r.title;
    if (false) console.log("  dbg", i, r.title, "|", r.did, "|", await ev(`[...document.querySelectorAll(".toast")].map(x=>x.textContent).join(" ~ ")`));
    if (!seen.has(key)) { seen.add(key); console.log(i, r.hash, '«' + r.title + '»', r.did); await shot(r.title.replace(/[^\wäöüÄÖÜ]+/g, '_').slice(0, 40), true); }
    if (await ev('!!document.querySelector(".result-banner")')) { console.log('GAME OVER reached at', i, '|', await ev('document.querySelector(".result-banner").innerText.replace(/\\s+/g, " ")')); over = true; break; }
    if (r.did && r.did === last?.did && r.title === last?.title) { if (++same > 12) { console.log('LOOPING on', r.title, r.did, '| toast:', await ev('[...document.querySelectorAll(".toast")].map((x) => x.textContent).join(" ~ ")')); break; } } else same = 0;
    last = r;
    if (!r.did) { if (++stuck > 3) { console.log('STUCK at', r.title, await ev('document.querySelector("main")?.innerText.slice(0, 800)')); break; } } else stuck = 0;
  }
  await shot('final', true);
  console.log(over && !errors.length ? 'SMOKE OK' : 'SMOKE FAILED');
  if (!over) console.log('final text:', (await ev('document.querySelector("main")?.innerText'))?.slice(0, 600));
};
