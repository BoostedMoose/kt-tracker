// Hash router with a screen registry and an error boundary around every render.
//
//   registerScreen({
//     id: 'rules-detail',                 // unique; registering the same id or path again REPLACES the screen
//     path: '/rules/:pack/:coll/:id',     // ":name" params, optional trailing "*" (rest → params.rest)
//     nav: 'rules',                       // bottom-nav tab to highlight: game | rules | teams | settings
//     render({ el, params, query, ctx }) {  // may be async; return a cleanup function (optional)
//       ctx.shell.setHeader({ title, back: '/rules' });
//       ctx.onCleanup(ctx.store.subscribe(() => …));
//     },
//   });
//   navigate('/rules?q=dash');  navigate(path, { replace: true });  href('/settings') → "#/settings"

import { h } from './dom.js';
import { renderError } from './components/error.js';

const screens = [];
let outlet = null;
let baseCtx = null;
let cleanups = [];
let current = null;
let renderSeq = 0;
const scrollMemory = new Map();
const listeners = new Set();

function compile(path) {
  const parts = path.split('/').filter(Boolean);
  return (segs) => {
    const params = {};
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p === '*') {
        params.rest = segs.slice(i).join('/');
        return params;
      }
      if (i >= segs.length) return null;
      if (p.startsWith(':')) params[p.slice(1)] = decodeURIComponent(segs[i]);
      else if (p !== segs[i]) return null;
    }
    return segs.length === parts.length ? params : null;
  };
}

export function registerScreen(screen) {
  if (!screen?.path || typeof screen.render !== 'function') throw new TypeError('screen needs path and render()');
  const entry = { ...screen, id: screen.id || screen.path, match: compile(screen.path) };
  const i = screens.findIndex((s) => s.id === entry.id || s.path === entry.path);
  if (i >= 0) screens[i] = entry;
  else screens.push(entry);
  if (outlet && current && (current.screen.id === entry.id || current.screen.path === entry.path)) rerender();
}

export function parseHash(hash = location.hash) {
  const raw = hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path: path.startsWith('/') ? path : `/${path}`, query: Object.fromEntries(new URLSearchParams(qs)) };
}

export const href = (path) => `#${path.startsWith('/') ? path : `/${path}`}`;

export function navigate(path, { replace = false } = {}) {
  const target = href(path);
  if (location.hash === target) return rerender();
  if (replace) location.replace(target);
  else location.hash = target;
}

/** Update the query string of the current route without re-rendering or adding history. */
export function setQuery(query) {
  const { path } = parseHash();
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== '' && v != null)).toString();
  history.replaceState(history.state, '', `${location.pathname}${location.search}${href(path)}${qs ? `?${qs}` : ''}`);
}

export const currentRoute = () => current && { id: current.screen.id, path: current.path, params: current.params, query: current.query, nav: current.screen.nav };

/** Listen to route changes: fn(currentRoute()). */
export function onRoute(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function runCleanups() {
  for (const fn of cleanups.splice(0)) {
    try {
      fn();
    } catch (e) {
      console.error(e);
    }
  }
}

export async function rerender() {
  if (!outlet) return;
  const seq = ++renderSeq;
  const { path, query } = parseHash();
  if (current) scrollMemory.set(current.key, window.scrollY);
  runCleanups();
  const segs = path.split('/').filter(Boolean);
  let screen = null;
  let params = null;
  for (const s of screens) {
    params = s.match(segs);
    if (params) {
      screen = s;
      break;
    }
  }
  if (!screen) screen = screens.find((s) => s.id === 'not-found') || null;
  const key = location.hash;
  current = { screen: screen || { id: 'none' }, path, params: params || {}, query, key };

  const el = h('div', { class: 'screen', dataset: { screen: current.screen.id } });
  outlet.replaceChildren(el);
  const ctx = { ...baseCtx, route: currentRoute(), onCleanup: (fn) => typeof fn === 'function' && cleanups.push(fn) };
  for (const fn of listeners) fn(currentRoute());
  try {
    if (!screen) throw new Error(`no route for ${path}`);
    const res = await screen.render({ el, params: current.params, query, ctx });
    if (seq !== renderSeq) {
      if (typeof res === 'function') res();
      return;
    }
    if (typeof res === 'function') cleanups.push(res);
  } catch (e) {
    console.error(e);
    if (seq === renderSeq) renderError(el, e, { retry: rerender });
  }
  if (seq === renderSeq) {
    const y = scrollMemory.get(key) || 0;
    requestAnimationFrame(() => window.scrollTo(0, y));
  }
}

/** Start routing into `outletEl`. ctx is passed to every screen (store, data, i18n, shell …). */
export function startRouter(outletEl, ctx) {
  outlet = outletEl;
  baseCtx = ctx;
  window.addEventListener('hashchange', rerender);
  if (!location.hash) history.replaceState(history.state, '', `${location.pathname}${location.search}#/`);
  return rerender();
}
