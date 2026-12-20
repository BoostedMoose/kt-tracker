// Minimal headless-browser driver (Chrome DevTools Protocol, no dependencies) for UI smoke tests.
// Usage: .tools/node/node.exe tools/smoke/cdp.mjs tools/smoke/game.mjs   (dev server must be running)
// Env: KT_LOCALE = language the pages are switched to (default de), KT_BROWSER = path to a Chromium browser (default: Edge), KT_BASE = app URL, KT_SMOKE_OUT = output dir.
// It starts its own browser with an isolated profile in local/smoke (git-ignored) and stops only that process.
// The script default-exports async ({ go, ev, shot, sleep, errors }) => {}.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EDGE = process.env.KT_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const DBG = Number(process.env.KT_SMOKE_PORT) || 9333; // a second run in parallel needs its own port and KT_SMOKE_OUT
// output stays inside the project: local/ is git-ignored
const ROOT = process.env.KT_SMOKE_OUT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../local/smoke');
const OUT = path.join(ROOT, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const profile = path.join(ROOT, 'profile');

const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${profile}`, '--window-size=390,844', '--no-first-run', '--disable-gpu', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0;
const pending = new Map();
const errors = [];
try {
  let list;
  for (let i = 0; i < 50 && !list; i++) { try { list = await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json(); } catch { await sleep(200); } }
  const page = list.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    if (msg.method === 'Runtime.exceptionThrown') errors.push('EXC ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) errors.push(msg.params.type.toUpperCase() + ' ' + msg.params.args.map((a) => a.value ?? a.description).join(' '));
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') errors.push('LOG ' + msg.params.entry.text + ' ' + (msg.params.entry.url || ''));
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error('eval: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
    return r.result?.result?.value;
  };
  // The click-through scripts match German labels, the app starts in English (D29): every page is switched to
  // KT_LOCALE (default de; "keep" leaves the app's own language). A watcher in the page repeats that after reloads
  // and state resets a script does on its own.
  const LOCALE = process.env.KT_LOCALE || 'de';
  const SWITCH = `import('/src/ui/app.js').then(async (m) => { if (document.documentElement.classList.contains('is-booting') || m.app.store.getState().settings?.locale === '${LOCALE}') return false; await m.app.setLocale('${LOCALE}'); return true; }).catch(() => false)`;
  if (LOCALE !== 'keep') await send('Page.addScriptToEvaluateOnNewDocument', { source: `setInterval(() => { ${SWITCH}; }, 250);` });
  const go = async (url) => {
    await send('Page.navigate', { url }); await sleep(1200);
    if (LOCALE !== 'keep' && (await ev(SWITCH))) await sleep(400);
  };
  let n = 0;
  // KT_AUDIT=1: layout audit at every screenshot (multi-line headings and buttons, uneven button rows, clipped text,
  // icons pushed onto their own line). Findings are printed as "AUDIT <shot>: …", they do not fail the run.
  const AUDIT = `(() => {
    const out = [];
    const vis = (e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && c.display !== 'none' && !e.closest('[hidden]'); };
    const lines = (e) => { const c = getComputedStyle(e); const lh = parseFloat(c.lineHeight) || parseFloat(c.fontSize) * 1.2; const h = e.getBoundingClientRect().height - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom) - parseFloat(c.borderTopWidth) - parseFloat(c.borderBottomWidth); return Math.round(h / lh); };
    const tag = (e) => (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).join('.') : e.tagName.toLowerCase()) + ' "' + e.textContent.trim().replace(/\\s+/g, ' ').slice(0, 40) + '"';
    for (const e of document.querySelectorAll('h1,h2,h3,h4,.section-title,[class*="__title"],[class*="__name"],[class*="__head"] > strong')) {
      if (!vis(e) || e.children.length > 2 || !e.textContent.trim()) continue;
      const n = lines(e); if (n >= 3) out.push('heading ' + n + ' lines: ' + tag(e));
    }
    for (const e of document.querySelectorAll('.btn, button, .chip, .badge, .tab')) {
      if (!vis(e) || !e.textContent.trim()) continue;
      const r = e.getBoundingClientRect();
      const label = [...e.childNodes].filter((x) => x.nodeType === 3 || (x.nodeType === 1 && x.tagName !== 'svg'));
      const range = document.createRange(); range.selectNodeContents(e);
      const rects = [...range.getClientRects()].filter((q) => q.width > 1 && q.height > 6);
      const tops = [...new Set(rects.map((q) => Math.round(q.top / 4)))];
      const svg = e.querySelector(':scope > svg');
      if (svg && label.length) { const sr = svg.getBoundingClientRect(); const txt = rects.filter((q) => Math.abs(q.left - sr.left) > 2 || Math.abs(q.width - sr.width) > 2); if (txt.length && txt.every((q) => q.top >= sr.bottom - 2)) out.push('icon above its label: ' + tag(e)); }
      if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible' && getComputedStyle(e).textOverflow !== 'ellipsis') out.push('clipped text: ' + tag(e));
      if (r.height > 110 && e.matches('.btn') && !e.querySelector('div,p,ul')) out.push('button ' + Math.round(r.height) + 'px high: ' + tag(e));
    }
    for (const row of document.querySelectorAll('.btn-row, [class*="__actions"], [class*="__help"], [class*="-row"]')) {
      if (!vis(row)) continue;
      const kids = [...row.children].filter((k) => vis(k) && k.matches('.btn, button'));
      const byTop = {}; for (const k of kids) { const r = k.getBoundingClientRect(); (byTop[Math.round(r.top / 6)] ||= []).push(r.height); }
      for (const hs of Object.values(byTop)) if (hs.length > 1 && Math.max(...hs) - Math.min(...hs) > 3) out.push('uneven button heights ' + hs.map(Math.round).join('/') + ': ' + tag(row));
    }
    const W = document.documentElement.clientWidth;
    for (const e of document.querySelectorAll('body *')) { if (!vis(e) || e.closest('svg') || e.closest('[class*="scroll"], .tabs, .mg-table-wrap, table')) continue; const r = e.getBoundingClientRect(); if (r.right > W + 2 && r.left < W && getComputedStyle(e).position !== 'fixed') { out.push('beyond the right edge by ' + Math.round(r.right - W) + 'px: ' + tag(e)); break; } }
    return JSON.stringify([...new Set(out)]);
  })()`;
  const audited = new Set();
  const shot = async (name, full = false) => {
    if (process.env.KT_AUDIT) {
      try { for (const x of JSON.parse(await ev(AUDIT))) if (!audited.has(x)) { audited.add(x); console.log(`AUDIT ${name}: ${x}`); } } catch (e) { console.log('AUDIT error', e.message); }
    }
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full });
    const f = path.join(OUT, `${String(++n).padStart(2, '0')}-${name}.png`);
    fs.writeFileSync(f, Buffer.from(r.result.data, 'base64'));
    return f;
  };
  const mod = await import(new URL(`file:///${path.resolve(process.argv[2]).replace(/\\/g, '/')}`));
  await mod.default({ go, ev, shot, sleep, errors });
} catch (e) {
  console.error('DRIVER ERROR', e);
} finally {
  console.log('--- page errors ---\n' + (errors.join('\n') || '(none)'));
  try { ws?.close(); } catch {}
  edge.kill();
}
