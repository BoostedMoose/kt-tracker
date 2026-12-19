// App singletons shared by all screens. Every screen's render() also receives this object as `ctx`.
//
//   import { app } from '../app.js';
//   app.store                          the store (see core/store.js)
//   app.registerReducer(slice, fn, o)  plug an engine reducer into the store (e.g. 'game')
//   app.data                           current merged data (catalog, texts …), refreshed after imports
//   app.i18n                           i18n instance (t/text are also importable from core/i18n.js)
//   app.shell                          header/nav control (set after boot)
//   app.setLocale(loc)                 persist + switch language

import { createStore } from '../core/store.js';
import { settingsReducer, setSetting } from '../core/settings.js';
import { i18n } from '../core/i18n.js';
import { getData, useLocale } from '../core/data-service.js';

function safeStorage() {
  try {
    const k = '__kt_probe__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    return null;
  }
}

const store = createStore({ storage: safeStorage() });
store.registerReducer('settings', settingsReducer, { undoable: false });

export const app = {
  store,
  i18n,
  shell: null,
  get data() {
    return getData();
  },
  registerReducer: (slice, fn, options) => store.registerReducer(slice, fn, options),
  /** Persist the language choice and switch texts (fetches the locale's files on first use). */
  async setLocale(loc) {
    store.dispatch(setSetting('locale', loc));
    await useLocale(loc);
  },
  /** Re-apply the locale stored in settings (after a state import). */
  async applyLocale() {
    const data = getData();
    const loc = store.getState().settings?.locale;
    await useLocale(loc && data?.locales.includes(loc) ? loc : data?.defaultLocale);
  },
};
