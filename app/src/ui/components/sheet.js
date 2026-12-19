// Bottom sheet (e.g. the one-tap "Regel" quick view). Hardware/gesture back closes the top sheet.
//
//   const s = openSheet({ title, content: node | (bodyEl, sheet) => void, onClose, footer: node });
//   s.close();            // closes and pops the history entry it pushed
//   s.close('navigate');  // closes without history.back(); follow with navigate(path, { replace: true })
//
// Focus moves into the sheet and returns to the opener on close; Escape and backdrop tap close it.

import { h, icon } from '../dom.js';
import { t } from '../../core/i18n.js';

const stack = [];
let ignorePops = 0;
let popListening = false;
// history.back() is async and Chrome fixes its target entry when it is called. A sheet opened while such a back is
// still pending must not push its entry yet, or the pending back lands below it and the sheet's own close later
// goes one entry too far (e.g. out of the game screen). Such sheets wait here and push once the back has landed.
const awaitingPush = [];
const pushEntry = (sheet) => {
  history.pushState({ ktSheet: true }, '', location.href);
  sheet.pushed = true;
};

function onPop() {
  if (ignorePops > 0) {
    ignorePops--;
    if (ignorePops === 0) for (const s of awaitingPush.splice(0)) pushEntry(s);
    return;
  }
  const top = stack[stack.length - 1];
  if (top) top.close('popstate');
}

function onKey(e) {
  if (e.key === 'Escape' && stack.length) {
    e.preventDefault();
    stack[stack.length - 1].close();
  } else if (e.key === 'Tab' && stack.length) trapFocus(e, stack[stack.length - 1].el);
}

export function trapFocus(e, container) {
  const f = [...container.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
    (x) => !x.disabled && x.offsetParent !== null,
  );
  if (!f.length) return;
  const first = f[0];
  const last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

export function openSheet({ title, content, footer, onClose, className } = {}) {
  if (!popListening) {
    window.addEventListener('popstate', onPop);
    document.addEventListener('keydown', onKey);
    popListening = true;
  }
  const opener = document.activeElement;
  const titleId = `sheet-title-${Date.now().toString(36)}`;
  const body = h('div', { class: 'sheet__body' });
  const closeBtn = h('button', { class: 'icon-btn sheet__close', type: 'button', 'aria-label': t('common.close') }, icon('close'));
  const panel = h(
    'div',
    { class: ['sheet__panel', className], role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' },
    h('div', { class: 'sheet__grip', 'aria-hidden': 'true' }),
    h('header', { class: 'sheet__head' }, h('h2', { class: 'sheet__title', id: titleId }, title || ''), closeBtn),
    body,
    footer && h('footer', { class: 'sheet__foot' }, footer),
  );
  const backdrop = h('div', { class: 'sheet__backdrop' });
  const root = h('div', { class: 'sheet' }, backdrop, panel);

  let closed = false;
  const sheet = {
    el: panel,
    body,
    setTitle(s) {
      panel.querySelector('.sheet__title').textContent = s;
    },
    close(reason) {
      if (closed) return;
      closed = true;
      const i = stack.indexOf(sheet);
      if (i >= 0) stack.splice(i, 1);
      root.classList.add('is-closing');
      const remove = () => root.remove();
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) remove();
      else setTimeout(remove, 180);
      const waiting = awaitingPush.indexOf(sheet);
      if (waiting >= 0) awaitingPush.splice(waiting, 1); // never pushed: nothing to pop
      else if (sheet.pushed && reason !== 'popstate' && reason !== 'navigate') {
        ignorePops++;
        history.back();
      }
      if (!stack.length) document.documentElement.classList.remove('has-sheet');
      if (opener && typeof opener.focus === 'function' && reason !== 'navigate') opener.focus({ preventScroll: true });
      onClose?.(reason);
    },
  };
  closeBtn.addEventListener('click', () => sheet.close());
  backdrop.addEventListener('click', () => sheet.close());

  if (typeof content === 'function') content(body, sheet);
  else if (content) body.append(content);

  if (ignorePops > 0) awaitingPush.push(sheet);
  else pushEntry(sheet);
  stack.push(sheet);
  document.body.append(root);
  document.documentElement.classList.add('has-sheet');
  requestAnimationFrame(() => {
    root.classList.add('is-open');
    panel.focus({ preventScroll: true });
  });
  return sheet;
}

/** Close all open sheets before a route change (keeps history consistent). */
export function closeAllSheets() {
  while (stack.length) stack[stack.length - 1].close('navigate');
}

export const openSheetCount = () => stack.length;
