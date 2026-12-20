// Data loading and pack merging (docs/DATA_FORMAT.md, D2, D6).
//
// Pure parts (unit-tested): parseRef, refKey, validatePack, mergePacks, mergeTexts, buildCatalog.
// IO part: loadData({ fetchJson, imported, overlays, locales }) fetches manifest, packs and i18n files.
//
// Merge rules: shipped packs load first. Imported packs apply on top: same `pack/collection:id` →
// shallow entity merge (import wins); new ids are added; `retired: true` hides an entity from lists
// (it still resolves by ref so saved games keep working); an imported pack with a new id is added.
// Overlay packs (kind "overlay", local) never touch mechanics: they only replace display text.

import { KEBAB, isPlainObject } from './util.js';

export const CONFIDENCE = ['verified', 'uncertain', 'unverified'];
export const PACK_KINDS = ['rules', 'mission', 'killteam', 'overlay'];

/** "core/actions:dash" | "actions:dash" (+ context pack) → { packId, collection, id } | null */
export function parseRef(ref, contextPack) {
  if (ref && typeof ref === 'object') return ref.packId && ref.collection && ref.id ? ref : null;
  const m = /^(?:([a-z0-9][a-z0-9-]*)\/)?([A-Za-z0-9_-]+):([a-z0-9][a-z0-9-]*)$/.exec(String(ref ?? '').trim());
  if (!m) return null;
  const packId = m[1] || contextPack;
  return packId ? { packId, collection: m[2], id: m[3] } : null;
}

export const refKey = (packId, collection, id) => `${packId}/${collection}:${id}`;

/**
 * Basic shape validation for a user-imported pack (rules/mission/killteam or overlay).
 * Returns { ok, errors: [{key, params}], warnings: [{key, params}], kind }.
 * Error/warning keys are ui.json keys under "import.*" so the UI can translate them.
 */
export function validatePack(pack) {
  const errors = [];
  const warnings = [];
  const E = (key, params) => errors.push({ key, params });
  const W = (key, params) => warnings.push({ key, params });
  if (!isPlainObject(pack)) {
    E('import.err.notObject');
    return { ok: false, errors, warnings, kind: undefined };
  }
  if (typeof pack.id !== 'string' || !KEBAB.test(pack.id)) E('import.err.id');
  const kind = pack.kind ?? 'rules';
  if (!PACK_KINDS.includes(kind)) W('import.warn.kind', { kind: String(kind) });

  if (kind === 'overlay') {
    if (typeof pack.target !== 'string' || !KEBAB.test(pack.target)) E('import.err.overlayTarget');
    if (!isPlainObject(pack.i18n) || !Object.values(pack.i18n).some(isPlainObject)) E('import.err.overlayTexts');
    return { ok: errors.length === 0, errors, warnings, kind };
  }

  if (!isPlainObject(pack.collections)) {
    E('import.err.collections');
    return { ok: false, errors, warnings, kind };
  }
  const sourceIds = new Set(Array.isArray(pack.sources) ? pack.sources.map((s) => s?.id) : []);
  if (!Array.isArray(pack.sources)) W('import.warn.noSources');
  let entities = 0;
  for (const [coll, list] of Object.entries(pack.collections)) {
    if (!Array.isArray(list)) {
      E('import.err.collectionArray', { collection: coll });
      continue;
    }
    const seen = new Set();
    for (const ent of list) {
      if (!isPlainObject(ent) || typeof ent.id !== 'string' || !KEBAB.test(ent.id)) {
        E('import.err.entityId', { collection: coll });
        continue;
      }
      if (seen.has(ent.id)) E('import.err.duplicate', { ref: `${coll}:${ent.id}` });
      seen.add(ent.id);
      entities++;
      if (ent.retired === true) continue;
      if (ent.confidence !== undefined && !CONFIDENCE.includes(ent.confidence)) W('import.warn.confidence', { ref: `${coll}:${ent.id}` });
      if (ent.src !== undefined && !Array.isArray(ent.src)) W('import.warn.src', { ref: `${coll}:${ent.id}` });
      else if (Array.isArray(ent.src) && sourceIds.size)
        for (const s of ent.src) if (!sourceIds.has(String(s).split('#')[0])) W('import.warn.unknownSource', { ref: `${coll}:${ent.id}`, src: String(s) });
    }
  }
  if (entities === 0) W('import.warn.empty');
  if (pack.i18n !== undefined && !isPlainObject(pack.i18n)) E('import.err.i18n');
  return { ok: errors.length === 0, errors, warnings, kind };
}

/** Deep-ish text merge: per collection, per entity shallow merge; `steps` merged one level deeper. */
export function mergeTexts(base, add) {
  const out = { ...(base || {}) };
  for (const [coll, map] of Object.entries(add || {})) {
    if (!isPlainObject(map)) continue;
    const c = (out[coll] = { ...(out[coll] || {}) });
    for (const [id, tx] of Object.entries(map)) {
      if (!isPlainObject(tx)) continue;
      const prev = c[id] || {};
      const merged = { ...prev, ...tx };
      if (isPlainObject(prev.steps) || isPlainObject(tx.steps)) {
        merged.steps = { ...(prev.steps || {}) };
        for (const [sid, st] of Object.entries(tx.steps || {})) merged.steps[sid] = { ...(prev.steps?.[sid] || {}), ...st };
      }
      c[id] = merged;
    }
  }
  return out;
}

function mergeSources(a = [], b = []) {
  const map = new Map(a.map((s) => [s.id, s]));
  for (const s of b) if (s?.id) map.set(s.id, { ...(map.get(s.id) || {}), ...s });
  return [...map.values()];
}

/**
 * Merge imported packs over shipped packs. Inputs are not mutated.
 * Overlay packs in `imported` are ignored here (see overlayTexts()).
 * Returns an array of merged packs in order: shipped (manifest order), then new imported ids.
 * Each merged pack gets `origin` ("shipped" | "imported") and `overridden` (bool).
 */
export function mergePacks(shipped = [], imported = []) {
  const byId = new Map();
  for (const p of shipped) {
    byId.set(p.id, {
      ...p,
      sources: [...(p.sources || [])],
      collections: Object.fromEntries(Object.entries(p.collections || {}).map(([k, v]) => [k, (v || []).map((e) => ({ ...e }))])),
      origin: 'shipped',
      overridden: false,
    });
  }
  for (const imp of imported) {
    if (!imp || imp.kind === 'overlay') continue;
    const existing = byId.get(imp.id);
    if (!existing) {
      byId.set(imp.id, {
        ...imp,
        kind: imp.kind ?? 'rules',
        sources: [...(imp.sources || [])],
        collections: Object.fromEntries(Object.entries(imp.collections || {}).map(([k, v]) => [k, (v || []).map((e) => ({ ...e }))])),
        origin: 'imported',
        overridden: false,
      });
      continue;
    }
    existing.overridden = true;
    if (imp.version) existing.importVersion = imp.version;
    if (imp.baseline) existing.baseline = imp.baseline;
    existing.sources = mergeSources(existing.sources, imp.sources);
    if (imp.i18n) {
      existing.i18n = { ...(existing.i18n || {}) };
      for (const [loc, tx] of Object.entries(imp.i18n)) existing.i18n[loc] = mergeTexts(existing.i18n[loc], tx);
    }
    for (const [coll, list] of Object.entries(imp.collections || {})) {
      const target = (existing.collections[coll] ||= []);
      for (const ent of list || []) {
        const i = target.findIndex((e) => e.id === ent.id);
        if (i >= 0) target[i] = { ...target[i], ...ent, imported: true };
        else target.push({ ...ent, imported: true });
      }
    }
  }
  return [...byId.values()];
}

/** Collect overlay texts: { [locale]: { [targetPackId]: texts } } (later overlays win). */
export function overlayTexts(overlays = []) {
  const out = {};
  for (const o of overlays) {
    if (!o || o.kind !== 'overlay' || !o.target) continue;
    for (const [loc, tx] of Object.entries(o.i18n || {})) {
      out[loc] ||= {};
      out[loc][o.target] = mergeTexts(out[loc][o.target], tx);
    }
  }
  return out;
}

/**
 * Index over merged packs for ref resolution and iteration.
 *   catalog.packs                     array of merged packs
 *   catalog.pack(id)                  merged pack
 *   catalog.get(ref, contextPack)     entity (also retired ones) | undefined
 *   catalog.resolve(ref, contextPack) { packId, collection, id, entity, pack } | null
 *   catalog.collections(packId)       collection keys with at least one visible entity
 *   catalog.list(packId, collection, { includeRetired })  entities
 *   catalog.entries()                 [{ packId, collection, id, entity }] visible entities across packs
 *   catalog.source(packId, srcRef)    { source, locator } for "core-pdf#p12"
 */
export function buildCatalog(packs) {
  const packMap = new Map(packs.map((p) => [p.id, p]));
  const index = new Map();
  for (const p of packs) for (const [coll, list] of Object.entries(p.collections || {})) for (const e of list || []) index.set(refKey(p.id, coll, e.id), e);
  const visible = (e) => e && e.retired !== true;
  const api = {
    packs,
    pack: (id) => packMap.get(id),
    get(ref, contextPack) {
      const r = parseRef(ref, contextPack);
      return r ? index.get(refKey(r.packId, r.collection, r.id)) : undefined;
    },
    resolve(ref, contextPack) {
      const r = parseRef(ref, contextPack);
      if (!r) return null;
      const entity = index.get(refKey(r.packId, r.collection, r.id));
      return entity ? { ...r, entity, pack: packMap.get(r.packId) } : null;
    },
    collections(packId) {
      const p = packMap.get(packId);
      return p ? Object.keys(p.collections || {}).filter((c) => (p.collections[c] || []).some(visible)) : [];
    },
    list(packId, collection, { includeRetired = false } = {}) {
      const l = packMap.get(packId)?.collections?.[collection] || [];
      return includeRetired ? l : l.filter(visible);
    },
    entries() {
      const out = [];
      for (const p of packs) for (const [collection, list] of Object.entries(p.collections || {})) for (const entity of list || []) if (visible(entity)) out.push({ packId: p.id, collection, id: entity.id, entity });
      return out;
    },
    source(packId, srcRef) {
      const [sid, ...rest] = String(srcRef).split('#');
      const source = packMap.get(packId)?.sources?.find((s) => s.id === sid);
      return { id: sid, source, locator: rest.join('#') || undefined };
    },
  };
  return api;
}

/**
 * Fetch shipped data and merge imported packs.
 *   fetchJson(path) → Promise<json>  (path relative to the data root, e.g. "manifest.json")
 *   imported: user packs (rules/mission/killteam), overlays: overlay packs (D6)
 *   locales: which locales to load texts for (default: [manifest.startLocale]; the default locale is always loaded)
 * Returns a `data` object:
 *   { manifest, catalog, texts: {loc:{packId:texts}}, overlays: {loc:{packId:texts}}, ui: {loc:strings},
 *     loadLocale(loc) → Promise (fetch texts + ui for another locale, cached), shippedIds }
 */
export async function loadData({ fetchJson, imported = [], overlays = [], locales } = {}) {
  const manifest = await fetchJson('manifest.json');
  const defaultLocale = manifest.defaultLocale || 'de';
  // startLocale: language shown until the user picks one; defaultLocale stays the complete fallback language
  const startLocale = (manifest.locales || []).includes(manifest.startLocale) ? manifest.startLocale : defaultLocale;
  const shippedIds = manifest.packs || [];
  const shipped = (
    await Promise.all(
      shippedIds.map((id) =>
        fetchJson(`packs/${id}.json`).catch((e) => {
          console.error(`pack ${id} failed to load`, e);
          return null;
        }),
      ),
    )
  ).filter(Boolean);
  const packs = mergePacks(shipped, imported);
  const catalog = buildCatalog(packs);
  const data = {
    manifest,
    defaultLocale,
    startLocale,
    locales: manifest.locales || [defaultLocale],
    shippedIds,
    catalog,
    texts: {},
    ui: {},
    overlays: overlayTexts(overlays),
    async loadLocale(loc) {
      if (data.texts[loc]) return;
      // UI strings may be split into several files (manifest.ui), one top-level namespace per file
      const uiFiles = manifest.ui || ['ui'];
      const [uiParts, ...packTexts] = await Promise.all([
        Promise.all(uiFiles.map((f) => fetchJson(`i18n/${loc}/${f}.json`).catch(() => ({})))),
        ...packs.map((p) => (p.origin === 'shipped' ? fetchJson(`i18n/${loc}/${p.id}.json`).catch(() => ({})) : Promise.resolve({}))),
      ]);
      data.ui[loc] = Object.assign({}, ...uiParts);
      data.texts[loc] = {};
      packs.forEach((p, i) => {
        data.texts[loc][p.id] = mergeTexts(packTexts[i], p.i18n?.[loc]);
      });
    },
  };
  await Promise.all([...new Set([defaultLocale, ...(locales?.length ? locales : [startLocale])])].map((l) => data.loadLocale(l)));
  return data;
}

/** Push loaded texts/ui/overlays for the given locales into an i18n instance. */
export function applyToI18n(i18n, data) {
  for (const [loc, ui] of Object.entries(data.ui)) i18n.setUi(loc, ui);
  for (const [loc, byPack] of Object.entries(data.texts)) for (const [pid, tx] of Object.entries(byPack)) i18n.setTexts(loc, pid, tx);
  i18n.clearOverlays();
  for (const [loc, byPack] of Object.entries(data.overlays)) for (const [pid, tx] of Object.entries(byPack)) i18n.setOverlay(loc, pid, tx);
}
