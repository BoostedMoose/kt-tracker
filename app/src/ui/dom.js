// Tiny DOM helpers. No framework.
//
//   h('button', { class: 'btn', onClick: fn, 'aria-label': t(KEY) }, icon('undo'), 'text')
//   props: class (string|array|object), text, html (TRUSTED html only: icons, renderMarkdown output),
//          on<Event> handlers, dataset {}, style {} | string, boolean attrs, any other attribute.

import { ICONS } from './icons.js';

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) setProps(el, props);
  append(el, children);
  return el;
}

function classes(v) {
  if (!v) return '';
  if (Array.isArray(v)) return v.map(classes).filter(Boolean).join(' ');
  if (typeof v === 'object') return Object.entries(v).filter(([, on]) => on).map(([k]) => k).join(' ');
  return String(v);
}

export function setProps(el, props) {
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = classes(v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style') typeof v === 'string' ? (el.style.cssText = v) : Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === '') continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.firstChild.remove();
  return el;
}

/** Like el.replaceChildren(), but flattens arrays and skips null/false (native replaceChildren stringifies them). */
export function fill(el, ...children) {
  return append(clear(el), children);
}

/** Like el.append(), but flattens arrays and skips null/false. */
export function add(el, ...children) {
  return append(el, children);
}

/** Inline SVG icon (decorative: aria-hidden). */
export function icon(name, cls = '') {
  const span = document.createElement('span');
  span.className = `icon ${cls}`.trim();
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = ICONS[name] || ICONS.dot;
  return span;
}

/** Trigger a JSON download. */
export function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Read a File as JSON (rejects with SyntaxError on bad JSON). */
export async function readJsonFile(file) {
  const textContent = await file.text();
  return JSON.parse(textContent);
}
