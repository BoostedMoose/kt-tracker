// Browser-side data service: loads shipped data + locally imported packs/overlays, keeps i18n in sync.
// No DOM. Uses fetch + kv (IndexedDB/localStorage).
//
//   const data = await loadAppData({ locale: 'de' });   // also fills the app-wide i18n instance
//   await importPack(json)  → { ok, errors, warnings, kind, replaced, id }
//   await removeImported(id, kind) ; await listImported() → { packs: [record], overlays: [record] }
//   onDataChange(fn)  — fired after reloadAppData() (e.g. after import/remove)

import { loadData, applyToI18n, validatePack } from './loader.js';
import { ownOverlayId, withOverlayText, overlayTextOf } from './overlay.js';
import { openKv } from './kv.js';
import { i18n } from './i18n.js';

export const DATA_BASE = new URL('../../data/', import.meta.url).href;

const packsKv = openKv('packs');
const overlaysKv = openKv('overlays');
const listeners = new Set();
let current = null;
let lastLocale = null;

export const fetchJson = async (path) => {
  const res = await fetch(new URL(path, DATA_BASE));
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return res.json();
};

export const getData = () => current;

export function onDataChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function readRecords(kv) {
  try {
    return (await kv.all()).filter((r) => r && r.pack);
  } catch (e) {
    console.error('local packs unreadable', e);
    return [];
  }
}

/** Load everything for `locale` (plus the default locale) and push it into i18n. */
export async function loadAppData({ locale } = {}) {
  const [packs, overlays] = await Promise.all([readRecords(packsKv), readRecords(overlaysKv)]);
  const data = await loadData({
    fetchJson,
    imported: packs.sort((a, b) => String(a.importedAt).localeCompare(String(b.importedAt))).map((r) => r.pack),
    overlays: overlays.map((r) => r.pack),
    locales: locale ? [locale] : [],
  });
  data.version = Date.now();
  applyToI18n(i18n, data);
  current = data;
  lastLocale = locale || data.defaultLocale;
  return data;
}

/** Make texts for `locale` available (fetches if needed), then switch i18n. */
export async function useLocale(locale) {
  if (!current) return;
  await current.loadLocale(locale);
  applyToI18n(i18n, current);
  lastLocale = locale;
  i18n.setLocale(locale);
}

export async function reloadAppData() {
  const data = await loadAppData({ locale: lastLocale });
  for (const fn of listeners) fn(data);
  return data;
}

/** Validate and store a user pack. Overlays go to their own store (never exported). */
export async function importPack(json) {
  const v = validatePack(json);
  if (!v.ok) return { ...v, id: json?.id };
  const kv = v.kind === 'overlay' ? overlaysKv : packsKv;
  const replaced = (await kv.get(json.id)) !== undefined;
  await kv.set(json.id, { id: json.id, kind: v.kind, version: json.version ?? null, importedAt: new Date().toISOString(), pack: json });
  await reloadAppData();
  return { ...v, id: json.id, replaced };
}

export async function removeImported(id, kind) {
  await (kind === 'overlay' ? overlaysKv : packsKv).del(id);
  await reloadAppData();
}

export async function listImported() {
  const [packs, overlays] = await Promise.all([readRecords(packsKv), readRecords(overlaysKv)]);
  return { packs, overlays };
}

export async function clearImported() {
  await Promise.all([packsKv.clear(), overlaysKv.clear()]);
}

/**
 * Own official text (D6) for one entity field: stored in the local overlay pack of the target pack.
 * An empty text removes it. The overlay never leaves the device (not part of any export).
 */
export async function saveOwnText({ target, locale, collection, id, field = 'text', text }) {
  const oid = ownOverlayId(target);
  const rec = await overlaysKv.get(oid);
  const next = withOverlayText(rec?.pack || null, { target, locale, collection, id, field, text });
  if (next) await overlaysKv.set(oid, { id: oid, kind: 'overlay', version: next.version ?? null, importedAt: rec?.importedAt || new Date().toISOString(), pack: next });
  else await overlaysKv.del(oid);
  await reloadAppData();
  return !!next;
}

/** The stored own text for an entity field, or null. */
export async function getOwnText({ target, locale, collection, id, field = 'text' }) {
  const rec = await overlaysKv.get(ownOverlayId(target));
  return overlayTextOf(rec?.pack, { locale, collection, id, field });
}

/** Count entities in a raw pack (for listings). */
export const countEntities = (pack) => Object.values(pack?.collections || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0);
