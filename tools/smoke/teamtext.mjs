// Smoke test: paste own team rules text (invented) in the team editor, review the assignment, apply it.
const BASE = process.env.KT_BASE || 'http://127.0.0.1:8080/';
const PACK = {
  format: 'ktpack', formatVersion: 1, id: 'smoke-text', name: 'Smoke Text (fiktiv)',
  teams: [{ id: 'nebelwacht', name: 'Nebelwacht (fiktiv)', faction: 'Testfraktion', archetypes: ['security'],
    operatives: [{ id: 'nw-1', name: 'Nebelwächter (fiktiv)', apl: 2, move: 6, save: 4, wounds: 7, weapons: [{ id: 'stab', name: 'Stab (fiktiv)', type: 'M', profiles: [{ atk: 3, hit: 4, dmg: [3, 4], wr: [] }] }] }],
    ploys: { strategy: [{ id: 'fog-march', name: 'Fog March', cp: 1, text: 'Up to D3 operatives more than 4" away can dash.' }], firefight: [{ id: 'fog-wall', name: 'Fog Wall', cp: 1, text: 'More than 6" away.' }] },
  }],
};
const TEXT = 'NEBELWACHT\nSTRATEGIELIST\nNEBELMARSCH\nBis zu W3 Kämpfer, die weiter als 4 Zoll entfernt sind, können sprinten.\nNEBELWACHT\nGEFECHTSLIST\nNEBELWAND\nWeiter als 6 Zoll entfernt.';

export default async ({ go, ev, shot, sleep, errors }) => {
  await go(BASE + '#/');
  await sleep(800);
  console.log('import', await ev(`import('./src/core/roster.js').then(async (m) => { const r = await m.importKtpack(${JSON.stringify(PACK)}); return JSON.stringify({ ok: r.ok, errors: r.errors }); })`));
  await go(BASE + '#/teams/nebelwacht');
  await ev('location.reload()'); await sleep(1500);
  console.log('open', await ev(`(() => { const b = document.querySelector('.own-text-entry .btn'); if (!b) return 'no button'; b.click(); return 'ok'; })()`)); await sleep(400);
  await ev(`(() => { const a = document.querySelector('.sheet .own-text__input'); a.value = ${JSON.stringify(TEXT)}; })()`);
  await ev(`document.querySelector('.sheet .btn--primary').click()`); await sleep(400);
  await shot('teamtext-review', true);
  const rows = await ev(`JSON.stringify([...document.querySelectorAll('.sheet .own-match__row')].map((r) => r.querySelector('.own-match__from').textContent + ' → ' + r.querySelector('select').selectedOptions[0].textContent))`);
  console.log('rows', rows);
  await ev(`document.querySelector('.sheet .btn--primary').click()`); await sleep(800);
  await shot('teamtext-applied', true);
  // the editor shows names in input fields, so read the stored team
  const page = await ev(`import('./src/core/roster.js').then(async (m) => JSON.stringify((await m.getTeam('nebelwacht')).ploys))`);
  const ok = /Fog March → Nebelmarsch/.test(rows) && /Fog Wall → Nebelwand/.test(rows) && /Nebelmarsch/.test(page) && /Nebelwand/.test(page) && /sprinten/.test(page) && !/Fog March/.test(page);
  console.log(ok && !errors.length ? 'SMOKE OK' : 'SMOKE FAILED');
  if (!ok) console.log(page.slice(0, 900));
};
