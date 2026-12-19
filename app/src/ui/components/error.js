// Error boundary panel + global error hooks.
import { h, icon } from '../dom.js';
import { t } from '../../core/i18n.js';

/** Replace `el` content with an error panel. options.retry: function for the retry button. */
export function renderError(el, err, { retry } = {}) {
  const msg = err?.message || String(err);
  el.replaceChildren(
    h(
      'section',
      { class: 'panel panel--danger error-panel', role: 'alert' },
      h('h2', { class: 'panel__title' }, icon('alert'), t('error.title')),
      h('p', {}, t('error.body')),
      h('pre', { class: 'error-panel__detail' }, msg),
      h(
        'div',
        { class: 'btn-row' },
        retry && h('button', { class: 'btn', type: 'button', onClick: () => retry() }, icon('refresh'), t('error.retry')),
        h('button', { class: 'btn btn--ghost', type: 'button', onClick: () => location.reload() }, t('error.reload')),
      ),
    ),
  );
}

/** Route uncaught errors to a callback (e.g. a toast). */
export function installGlobalErrorHandlers(report) {
  window.addEventListener('error', (e) => report(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => report(e.reason));
}
