// Smoke test: rule diagrams + tappable terms. Gallery (#/help/diagrams), every scene alone (?scene=id, all steps),
// a rule sheet with its "Schaubild" section, a tapped term stacking a second sheet (back returns to the first),
// the rules detail page, the scene editor, and no horizontal overflow at 390 px.
const BASE = process.env.KT_BASE || 'http://127.0.0.1:8080/';
const ONLY = process.env.KT_SCENES ? process.env.KT_SCENES.split(',') : null;

export default async ({ go, ev, shot, sleep, errors }) => {
  const fails = [];
  const overflow = async (where) => {
    const w = await ev('Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)');
    if (w > 392) fails.push(`${where}: page is ${w}px wide`);
  };
  await go(BASE + '#/help/diagrams');
  await sleep(600);
  const ids = await ev(`import('./src/ui/diagrams/scenes.js').then((m) => JSON.stringify(m.SCENES.map((s) => [s.id, s.steps || 1])))`);
  const scenes = JSON.parse(ids).filter(([id]) => !ONLY || ONLY.includes(id));
  const count = await ev('document.querySelectorAll(".dg-gallery .dg").length');
  console.log('gallery scenes', count);
  if (!count) fails.push('gallery empty');
  await overflow('gallery');
  await shot('gallery-top');

  for (const [id, steps] of scenes) {
    await go(`${BASE}#/help/diagrams?scene=${id}`);
    await sleep(350);
    for (let st = 1; st <= steps; st++) {
      if (st > 1) {
        await ev(`document.querySelectorAll('.dg__step')[${st - 1}].click()`);
        await sleep(120);
      }
      const svgOk = await ev(`(() => { const s = document.querySelector('.dg svg.dg-svg'); const b = s && s.getBoundingClientRect(); return !!s && b.width > 200 && b.height > 60 && !!s.querySelector('title').textContent; })()`);
      if (!svgOk) fails.push(`${id}/${st}: svg missing or tiny`);
      await overflow(`${id}/${st}`);
      await ev(`document.querySelector('.dg-card').scrollIntoView({ block: 'start' })`);
      await shot(`scene-${id}${steps > 1 ? `-${st}` : ''}`);
    }
  }

  // rule sheet with diagram + tappable term → stacked sheet → back
  await go(BASE + '#/rules');
  await sleep(500);
  await ev(`import('./src/ui/rule-view.js').then((m) => { m.openRuleSheet('core/concepts:cover'); })`);
  await sleep(500);
  const sheet = await ev(`JSON.stringify({ dg: document.querySelectorAll('.sheet .dg').length, terms: [...document.querySelectorAll('.sheet .term')].map((b) => b.textContent + '→' + b.dataset.ref) })`);
  console.log('cover sheet', sheet);
  if (!JSON.parse(sheet).dg) fails.push('cover sheet has no diagram');
  await shot('sheet-cover');
  await ev(`document.querySelector('.sheet .dg-section').scrollIntoView({ block: 'start' })`);
  await sleep(150);
  await shot('sheet-cover-diagram');
  const tapped = await ev(`(() => { const b = document.querySelector('.sheet .rule__text .term'); if (!b) return 'none'; b.click(); return b.dataset.ref; })()`);
  await sleep(500);
  const stacked = await ev('document.querySelectorAll(".sheet").length');
  console.log('tapped term', tapped, 'sheets open', stacked);
  if (tapped === 'none' || stacked !== 2) fails.push(`term tap: ${tapped}, sheets ${stacked}`);
  await shot('sheet-stacked');
  await ev('history.back()');
  await sleep(600);
  const afterBack = await ev('JSON.stringify({ sheets: document.querySelectorAll(".sheet:not(.is-closing)").length, hash: location.hash })');
  console.log('after back', afterBack);
  if (JSON.parse(afterBack).sheets !== 1 || !JSON.parse(afterBack).hash.startsWith('#/rules')) fails.push(`back after stacked sheet: ${afterBack}`);
  await ev('history.back()');
  await sleep(600);

  // rules detail page (not a sheet) for a rule with a multi-step diagram, and the fight procedure
  for (const path of ['rules/core/concepts/obscured', 'rules/core/procedures/fight', 'rules/core/glossary/cover']) {
    await go(`${BASE}#/${path}`);
    await sleep(500);
    const n = await ev('document.querySelectorAll(".dg").length');
    if (!n) fails.push(`${path}: no diagram`);
    await overflow(path);
    await ev(`document.querySelector('.dg-section')?.scrollIntoView({ block: 'start' })`);
    await shot(`page-${path.split('/').pop()}`);
  }

  // diagram button + editor
  const btn = await ev(`import('./src/ui/rule-view.js').then((m) => JSON.stringify({ yes: !!m.diagramButton('core/actions:charge'), no: m.diagramButton('core/actions:guard') === null }))`);
  console.log('diagramButton', btn);
  if (!JSON.parse(btn).yes || !JSON.parse(btn).no) fails.push(`diagramButton: ${btn}`);
  await go(BASE + '#/help/diagrams');
  await sleep(600);
  await ev(`(() => { const s = document.querySelector('.dg-editor__select'); s.value = 'blast'; s.dispatchEvent(new Event('change')); })()`);
  await sleep(300);
  const edited = await ev(`(() => { const a = document.querySelector('.dg-editor__json'); const j = JSON.parse(a.value); j.els.push({ t: 'text', at: [5, 0.5], txt: 'Test' }); a.value = JSON.stringify(j); document.querySelector('.dg-editor .btn--primary').click(); return !!document.querySelector('.dg-editor__out svg'); })()`);
  if (!edited) fails.push('editor did not render');
  await ev(`document.querySelector('.dg-editor').scrollIntoView({ block: 'start' })`);
  await shot('editor');

  for (const f of fails) console.log('FAIL', f);
  console.log(!fails.length && !errors.length ? 'SMOKE OK' : 'SMOKE FAILED');
};
