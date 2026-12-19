// Minimal headless-browser driver (Chrome DevTools Protocol, no dependencies) for UI smoke tests.
// Usage: .tools/node/node.exe tools/smoke/cdp.mjs tools/smoke/game.mjs   (dev server must be running)
// Env: KT_BROWSER = path to a Chromium browser (default: Edge), KT_BASE = app URL, KT_SMOKE_OUT = output dir.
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
  const go = async (url) => { await send('Page.navigate', { url }); await sleep(1200); };
  let n = 0;
  const shot = async (name, full = false) => {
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
