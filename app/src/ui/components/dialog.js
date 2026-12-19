// Confirm dialog. Resolves true (confirmed) or false (cancel / Escape / backdrop).
//   if (await confirmDialog({ title, message, confirmLabel, danger: true })) { … }
import { h, icon } from '../dom.js';
import { t } from '../../core/i18n.js';
import { trapFocus } from './sheet.js';

export function confirmDialog({ title, message, confirmLabel, cancelLabel, danger = false } = {}) {
  return new Promise((resolve) => {
    const opener = document.activeElement;
    const id = `dlg-${Date.now().toString(36)}`;
    const cancel = h('button', { class: 'btn btn--ghost', type: 'button' }, cancelLabel || t('common.cancel'));
    const ok = h('button', { class: ['btn', danger ? 'btn--danger' : 'btn--primary'], type: 'button' }, confirmLabel || t('common.confirm'));
    const panel = h(
      'div',
      { class: 'dialog__panel', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': `${id}-t`, 'aria-describedby': `${id}-m` },
      h('h2', { class: 'dialog__title', id: `${id}-t` }, danger && icon('alert'), title || t('common.confirmTitle')),
      message && h('p', { class: 'dialog__msg', id: `${id}-m` }, message),
      h('div', { class: 'btn-row btn-row--end' }, cancel, ok),
    );
    const root = h('div', { class: 'dialog' }, h('div', { class: 'dialog__backdrop' }), panel);

    const done = (v) => {
      document.removeEventListener('keydown', onKey, true);
      root.remove();
      opener?.focus?.({ preventScroll: true });
      resolve(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        done(false);
      } else if (e.key === 'Tab') trapFocus(e, panel);
    };
    cancel.addEventListener('click', () => done(false));
    ok.addEventListener('click', () => done(true));
    root.firstChild.addEventListener('click', () => done(false));
    document.addEventListener('keydown', onKey, true);
    document.body.append(root);
    (danger ? cancel : ok).focus();
  });
}
