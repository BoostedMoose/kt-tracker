// Smoke test: own official text (D6): paste → review → save → badge shown → remove. The pasted text is a placeholder.
const BASE = process.env.KT_BASE || 'http://127.0.0.1:8080/';
export default async ({ go, ev, shot, sleep, errors }) => {
  const click = (re, scope = 'document') => ev(`(() => { const b = [...${scope}.querySelectorAll('button')].filter((x) => x.offsetParent && !x.disabled).find((x) => ${re}.test(x.textContent.trim())); if (!b) return 'none'; b.click(); return 'ok'; })()`);
  await go(BASE + '#/rules/core/actions/dash');
  await sleep(600);
  const before = await ev(`document.querySelector('.rule__text')?.innerText.slice(0, 60)`);
  console.log('add', await click('/^Offiziellen Text einfügen|^Text ändern/')); await sleep(400);
  await ev(`(() => { const a = document.querySelector('.own-text__input'); a.value = 'PLATZHALTER  \\n\\n\\n\\nEigener Testtext (kein Regeltext).'; })()`);
  console.log('review', await click('/^Prüfen/')); await sleep(300);
  console.log('preview:', await ev(`document.querySelector('.own-text__preview')?.innerText`));
  await shot('own-review', true);
  console.log('save', await click('/speichern$/')); await sleep(900);
  const after = await ev(`document.querySelector('.rule__text')?.innerText.slice(0, 60)`);
  const badge = await ev(`[...document.querySelectorAll('.badges .badge')].some((b) => /aus deinem Besitz/.test(b.textContent))`);
  console.log('text after:', after, '| badge:', badge);
  await shot('own-active', true);
  const exported = await ev(`import('./src/ui/app.js').then((m) => JSON.stringify(m.app.store.exportState()).includes('PLATZHALTER'))`);
  console.log('in state export:', exported);
  console.log('remove', await click('/^Entfernen/')); await sleep(900);
  const restored = await ev(`document.querySelector('.rule__text')?.innerText.slice(0, 60)`);
  const ok = /PLATZHALTER/.test(after) && badge && !exported && restored === before && !errors.length;
  console.log(ok ? 'SMOKE OK' : 'SMOKE FAILED', '| restored paraphrase:', restored === before);
};
