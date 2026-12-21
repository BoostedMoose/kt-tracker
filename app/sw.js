// Service worker: offline app shell + data.
//   shell (html/css/js/icons): cache-first, refreshed in the background (stale-while-revalidate)
//   data (data/**/*.json):     network-first, cache fallback
// Bump VERSION on release to drop old caches; the page then shows the "new version" toast.
const VERSION = 'kt-2026-12-21.1';
const SHELL_CACHE = `kt-shell-${VERSION}`;
const DATA_CACHE = `kt-data-${VERSION}`;

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'css/game.css',
  'css/roster.css',
  'css/combat.css',
  'css/mapgen.css',
  'src/ui/screens/mapgen.js',
  'css/diagrams.css',
  'src/ui/screens/help.js',
  'src/ui/diagrams/render.js',
  'src/ui/diagrams/scenes.js',
  'src/ui/diagrams/terms.js',
  'src/ui/diagrams/view.js',
  'src/ui/mapgen/board.js',
  'src/engine/mapgen.js',
  'src/engine/mapgen-sets.js',
  'src/engine/mapgen-layouts.js',
  'src/engine/mapgen-layouts-ao2026.js',
  'src/ui/screens/combat.js',
  'src/core/ktdash.js',
  'icons/icon.svg',
  'icons/icon-maskable.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-180.png',
  'src/ui/main.js',
  'src/ui/app.js',
  'src/ui/dom.js',
  'src/ui/icons.js',
  'src/ui/router.js',
  'src/ui/shell.js',
  'src/ui/rule-view.js',
  'src/ui/sw-client.js',
  'src/ui/components/badges.js',
  'src/ui/components/dialog.js',
  'src/ui/components/error.js',
  'src/ui/components/sheet.js',
  'src/ui/components/toast.js',
  'src/ui/screens/index.js',
  'src/ui/screens/home.js',
  'src/ui/screens/placeholder.js',
  'src/ui/screens/rules.js',
  'src/ui/screens/settings.js',
  'src/ui/screens/teams.js',
  'src/ui/screens/game.js',
  'src/core/data-service.js',
  'src/core/i18n.js',
  'src/core/kv.js',
  'src/core/loader.js',
  'src/core/overlay.js',
  'src/core/composition.js',
  'src/core/team-text.js',
  'src/core/pdf-text.js',
  'src/ui/roster/team-text.js',
  'src/core/markdown.js',
  'src/core/search.js',
  'src/core/settings.js',
  'src/core/store.js',
  'src/core/util.js',
  'src/core/ktdash-rules.js',
  'src/core/roster.js',
  'src/engine/combat-allocation.js',
  'src/engine/combat-fight.js',
  'src/engine/combat-hot.js',
  'src/engine/combat-pool.js',
  'src/engine/combat-shoot.js',
  'src/engine/combat.js',
  'src/engine/dice.js',
  'src/engine/game-rules.js',
  'src/engine/game.js',
  'src/engine/reminders.js',
  'src/engine/weapon-rules.js',
  'src/ui/combat/fight.js',
  'src/ui/combat/frame.js',
  'src/ui/combat/icons.js',
  'src/ui/combat/index.js',
  'src/ui/combat/logic.js',
  'src/ui/combat/shoot.js',
  'src/ui/combat/steps.js',
  'src/ui/combat/widgets.js',
  'src/ui/game/help.js',
  'src/ui/game/incap.js',
  'src/ui/game/marks.js',
  'src/ui/game/ops.js',
  'src/ui/game/parts.js',
  'src/ui/game/play.js',
  'src/ui/game/remind.js',
  'src/ui/game/table.js',
  'src/ui/game/score.js',
  'src/ui/game/store.js',
  'src/ui/game/wizard.js',
  'src/ui/roster/fields.js',
  'src/ui/roster/icons.js',
  'src/ui/roster/issues.js',
  'src/ui/roster/items.js',
  'src/ui/roster/list-view.js',
  'src/ui/roster/operative-editor.js',
  'src/ui/roster/session.js',
  'src/ui/roster/team-editor.js',
  'src/ui/roster/wr.js',
];

const scopeUrl = (p) => new URL(p, self.registration.scope).href;

async function precacheData(cache) {
  try {
    const res = await fetch(scopeUrl('data/manifest.json'), { cache: 'no-cache' });
    if (!res.ok) return;
    await cache.put(scopeUrl('data/manifest.json'), res.clone());
    const m = await res.json();
    const urls = [];
    for (const loc of m.locales || []) for (const f of m.ui || ['ui']) urls.push(`data/i18n/${loc}/${f}.json`);
    for (const id of m.packs || []) {
      urls.push(`data/packs/${id}.json`);
      for (const loc of m.locales || []) urls.push(`data/i18n/${loc}/${id}.json`);
    }
    await Promise.all(urls.map((u) => cache.add(scopeUrl(u)).catch(() => {})));
  } catch {
    /* offline install: data gets cached on first use */
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);
      // individually, so one missing file does not abort the install
      await Promise.all(SHELL.map((p) => shell.add(new Request(scopeUrl(p), { cache: 'no-cache' })).catch(() => {})));
      await precacheData(await caches.open(DATA_CACHE));
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE, DATA_CACHE]);
      for (const k of await caches.keys()) if (k.startsWith('kt-') && !keep.has(k)) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'SKIP_WAITING') self.skipWaiting();
  if (msg.type === 'CACHE_URLS' && Array.isArray(msg.urls)) {
    event.waitUntil(
      (async () => {
        const shell = await caches.open(SHELL_CACHE);
        const data = await caches.open(DATA_CACHE);
        for (const u of msg.urls) {
          try {
            const url = new URL(u);
            if (url.origin !== self.location.origin) continue;
            const isData = url.pathname.includes('/data/');
            const cache = isData ? data : shell;
            if (!(await cache.match(url.href))) await cache.add(url.href);
          } catch {
            /* ignore */
          }
        }
      })(),
    );
  }
});

async function networkFirst(req) {
  const cache = await caches.open(new URL(req.url).pathname.includes('/data/') ? DATA_CACHE : SHELL_CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}

async function cacheFirst(req, event) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(req, { ignoreSearch: true });
  const refresh = fetch(req)
    .then((res) => {
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    })
    .catch(() => null);
  if (hit) {
    event.waitUntil(refresh);
    return hit;
  }
  const res = await refresh;
  if (res) return res;
  if (req.mode === 'navigate') {
    const index = await cache.match(scopeUrl('index.html'));
    if (index) return index;
  }
  return Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // external links (sources) are never intercepted
  // dev on this machine: always network-first so edits show up on the next reload
  const dev = self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1';
  if (dev || (url.pathname.includes('/data/') && url.pathname.endsWith('.json'))) event.respondWith(networkFirst(req));
  else event.respondWith(cacheFirst(req, event));
});
