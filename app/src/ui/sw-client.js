// Service worker registration + "new version" toast.
import { t } from '../core/i18n.js';
import { toast } from './components/toast.js';

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const swUrl = new URL('../../sw.js', import.meta.url);
  const scope = new URL('../../', import.meta.url).pathname;
  let updateRequested = false;

  const offerUpdate = (worker) =>
    toast(t('sw.update'), {
      timeout: 0,
      action: {
        label: t('sw.reload'),
        onClick: () => {
          updateRequested = true;
          worker.postMessage({ type: 'SKIP_WAITING' });
        },
      },
    });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updateRequested) location.reload();
  });

  navigator.serviceWorker
    .register(swUrl, { scope })
    .then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state !== 'installed') return;
          if (navigator.serviceWorker.controller) offerUpdate(w);
          else toast(t('sw.offlineReady'), { tone: 'success' });
        });
      });
      // Cache every module/style already loaded by this page so the app works offline after the first visit.
      navigator.serviceWorker.ready.then((r) => {
        const urls = [location.href.split('#')[0], ...performance.getEntriesByType('resource').map((e) => e.name)].filter((u) => u.startsWith(location.origin));
        r.active?.postMessage({ type: 'CACHE_URLS', urls });
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    })
    .catch((e) => console.warn('service worker registration failed', e));
}
