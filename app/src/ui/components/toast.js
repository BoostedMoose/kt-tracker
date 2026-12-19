// Toast notifications (one visible at a time, newest wins).
//   toast(message, { tone: 'info'|'success'|'danger', action: { label, onClick }, timeout })
import { h, icon } from '../dom.js';

let region = null;
let timer = null;

function ensureRegion() {
  if (region && region.isConnected) return region;
  region = h('div', { class: 'toast-region', role: 'status', 'aria-live': 'polite' });
  document.body.append(region);
  return region;
}

export function dismissToast() {
  clearTimeout(timer);
  region?.replaceChildren();
}

export function toast(message, { tone = 'info', action, timeout } = {}) {
  const r = ensureRegion();
  clearTimeout(timer);
  const close = () => dismissToast();
  const el = h(
    'div',
    { class: ['toast', `toast--${tone}`] },
    icon(tone === 'danger' ? 'alert' : tone === 'success' ? 'check' : 'info'),
    h('span', { class: 'toast__msg' }, message),
    action &&
      h(
        'button',
        {
          class: 'toast__action',
          type: 'button',
          onClick: () => {
            close();
            action.onClick?.();
          },
        },
        action.label,
      ),
  );
  r.replaceChildren(el);
  const ms = timeout ?? (action ? 7000 : 3500);
  if (ms > 0) timer = setTimeout(close, ms);
  return close;
}
