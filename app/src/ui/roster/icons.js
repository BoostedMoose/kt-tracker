// Extra inline icons for the roster editor (same style as ui/icons.js); other names fall back to ui/icons.js.
// Static trusted markup.
import { ICONS as BASE } from '../icons.js';

const svg = (body) =>
  `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" focusable="false">${body}</svg>`;

const ICONS = {
  up: svg('<path d="M5 15l7-7 7 7"/>'),
  down: svg('<path d="M5 9l7 7 7-7"/>'),
  copy: svg('<path d="M8 8h12v12H8z"/><path d="M16 8V4H4v12h4"/>'),
  edit: svg('<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13 7l4 4"/>'),
};

export function rIcon(name) {
  const span = document.createElement('span');
  span.className = 'icon';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = ICONS[name] || BASE[name] || BASE.dot;
  return span;
}

export function rIconButton(name, label, onClick, { disabled = false, danger = false } = {}) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = danger ? 'icon-btn icon-btn--danger' : 'icon-btn';
  b.setAttribute('aria-label', label);
  b.title = label;
  b.disabled = disabled;
  b.append(rIcon(name));
  b.addEventListener('click', onClick);
  return b;
}
