// Bootstrap: data → i18n → shell → screens → router → service worker.
import { app } from './app.js';
import { i18n, t } from '../core/i18n.js';
import { loadAppData } from '../core/data-service.js';
import { createShell } from './shell.js';
import { startRouter, rerender, onRoute } from './router.js';
import { registerAllScreens } from './screens/index.js';
import { closeAllSheets } from './components/sheet.js';
import { toast } from './components/toast.js';
import { renderError, installGlobalErrorHandlers } from './components/error.js';
import { registerServiceWorker } from './sw-client.js';
import { h } from './dom.js';

async function boot() {
  const root = document.getElementById('app');
  const { store } = app;
  installGlobalErrorHandlers((e) => {
    console.error(e);
    toast(t('error.generic', { message: e?.message || String(e) }), { tone: 'danger' });
  });

  let data;
  try {
    data = await loadAppData({ locale: store.getState().settings?.locale || undefined });
  } catch (e) {
    console.error(e);
    const box = h('div', { class: 'boot-error' });
    root.replaceChildren(box);
    renderError(box, e, { retry: () => location.reload() });
    return;
  }

  const wanted = store.getState().settings?.locale;
  i18n.setLocale(wanted && data.locales.includes(wanted) ? wanted : data.defaultLocale);
  document.documentElement.lang = i18n.locale;

  app.shell = createShell(root, { store });
  registerAllScreens();

  i18n.onChange((loc) => {
    document.documentElement.lang = loc;
    app.shell.relabel();
    rerender();
  });
  onRoute(() => closeAllSheets());

  await startRouter(app.shell.main, app);
  document.documentElement.classList.remove('is-booting');

  if (store.loadError) toast(t('error.stateLoad'), { tone: 'danger', timeout: 8000 });

  const flush = () => store.flush();
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());

  registerServiceWorker();
}

boot();
