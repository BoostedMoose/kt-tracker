// Smoke test: open every main screen at phone size and report page errors, empty screens and horizontal overflow.
const BASE = process.env.KT_BASE || 'http://127.0.0.1:8080/';
const ROUTES = ['#/', '#/rules', '#/rules/core/actions', '#/rules/core/glossary', '#/rules/core/procedures/lite-rules', '#/rules/approved-ops-2026/tacOps', '#/teams', '#/settings', '#/game/new', '#/dev/combat'];

export default async ({ go, ev, shot, sleep, errors }) => {
  let bad = 0;
  for (const r of ROUTES) {
    await go(BASE + r);
    await sleep(600);
    const info = await ev(`(() => { const m = document.querySelector('main'); return { chars: (m?.innerText || '').trim().length, overflow: document.documentElement.scrollWidth - window.innerWidth, raw: (m?.innerText.match(/\\b[a-z]+\\.[a-zA-Z]+\\.[a-zA-Z.-]+\\b/g) || []).slice(0, 5) }; })()`);
    const ok = info.chars > 40 && info.overflow <= 0 && !info.raw.length;
    if (!ok) bad++;
    console.log(ok ? 'ok  ' : 'FAIL', r.padEnd(40), JSON.stringify(info));
    await shot(r.replace(/[^\w]+/g, '_'), true);
  }
  console.log(!bad && !errors.length ? 'SMOKE OK' : 'SMOKE FAILED');
};
