// Async key-value storage for larger local data (imported packs, overlays).
// IndexedDB when available, else localStorage, else memory. Values must be JSON-serializable.
//
//   const packs = openKv('packs');   await packs.set(id, json); await packs.get(id); await packs.all(); await packs.del(id)
//
// Stores: "packs" (user-imported rules/mission/killteam packs), "overlays" (D6 local official-text overlays:
// never exported or shared).

const DB_NAME = 'kt-tracker';
const DB_VERSION = 1;
const STORES = ['packs', 'overlays', 'teams'];
const LS_PREFIX = 'kt-tracker.kv.';

let dbPromise;
function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

const wrap = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

function memoryKv() {
  const m = new Map();
  return {
    async get(k) {
      return m.has(k) ? JSON.parse(m.get(k)) : undefined;
    },
    async set(k, v) {
      m.set(k, JSON.stringify(v));
    },
    async del(k) {
      m.delete(k);
    },
    async keys() {
      return [...m.keys()];
    },
    async all() {
      return [...m.values()].map((v) => JSON.parse(v));
    },
    async clear() {
      m.clear();
    },
  };
}

function localStorageKv(store) {
  const pre = `${LS_PREFIX}${store}.`;
  const ls = globalThis.localStorage;
  const keys = () => Object.keys(ls).filter((k) => k.startsWith(pre)).map((k) => k.slice(pre.length));
  return {
    async get(k) {
      const v = ls.getItem(pre + k);
      return v == null ? undefined : JSON.parse(v);
    },
    async set(k, v) {
      ls.setItem(pre + k, JSON.stringify(v));
    },
    async del(k) {
      ls.removeItem(pre + k);
    },
    async keys() {
      return keys();
    },
    async all() {
      return keys().map((k) => JSON.parse(ls.getItem(pre + k)));
    },
    async clear() {
      for (const k of keys()) ls.removeItem(pre + k);
    },
  };
}

function idbKv(store) {
  const tx = async (mode, fn) => {
    const db = await openDb();
    const t = db.transaction(store, mode);
    return wrap(fn(t.objectStore(store)));
  };
  return {
    get: (k) => tx('readonly', (s) => s.get(k)),
    set: (k, v) => tx('readwrite', (s) => s.put(v, k)),
    del: (k) => tx('readwrite', (s) => s.delete(k)),
    keys: () => tx('readonly', (s) => s.getAllKeys()),
    all: () => tx('readonly', (s) => s.getAll()),
    clear: () => tx('readwrite', (s) => s.clear()),
  };
}

const cache = new Map();
/** Open a named store. Backend chosen lazily on first use. */
export function openKv(store) {
  if (cache.has(store)) return cache.get(store);
  let backend;
  const pick = async () => {
    if (backend) return backend;
    const db = await openDb();
    if (db && db.objectStoreNames.contains(store)) backend = idbKv(store);
    else if (typeof localStorage !== 'undefined') backend = localStorageKv(store);
    else backend = memoryKv();
    return backend;
  };
  const api = {};
  for (const m of ['get', 'set', 'del', 'keys', 'all', 'clear']) api[m] = async (...a) => (await pick())[m](...a);
  cache.set(store, api);
  return api;
}

export { memoryKv };
