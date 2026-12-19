// Localization: UI strings + pack texts, with fallback chain  current locale → default locale → key/id.
// Pure (no DOM, no fetch). The data loader feeds strings and texts in.
//
//   import { t, text, i18n } from '../core/i18n.js';
//   t(KEY)                                 → string from ui.json (nested keys joined by ".")
//   t(KEY, { count: 3 })                   → plural object { one, other } via Intl.PluralRules, {count} interpolated
//   text('core', 'actions', 'dash', 'name')
//   text('core', 'procedures', 'shoot', 'steps.select-weapon')       → step name
//   text('core', 'procedures', 'shoot', 'steps.select-weapon.text')  → step text
//
// Overlay packs (D6, kind "overlay", local only) replace display text per locale; textInfo() reports
// whether a value came from an overlay so the UI can show the "aus deinem Besitz" badge.

import { getPath } from './util.js';

const interpolate = (s, params) =>
  params ? s.replace(/\{(\w+)\}/g, (m, k) => (params[k] === undefined || params[k] === null ? m : String(params[k]))) : s;

export function createI18n({ defaultLocale = 'de', locale } = {}) {
  const ui = {}; // locale -> nested strings
  const texts = {}; // locale -> packId -> { collection: { id: {name, short, text, steps} } }
  const overlays = {}; // locale -> packId -> same shape
  const listeners = new Set();
  let current = locale || defaultLocale;
  let pluralRules = new Map();

  const rules = (loc) => {
    if (!pluralRules.has(loc)) {
      try {
        pluralRules.set(loc, new Intl.PluralRules(loc));
      } catch {
        pluralRules.set(loc, new Intl.PluralRules('en'));
      }
    }
    return pluralRules.get(loc);
  };

  const chain = () => (current === defaultLocale ? [current] : [current, defaultLocale]);

  function resolveValue(value, loc, params) {
    if (typeof value === 'string') return interpolate(value, params);
    if (value && typeof value === 'object' && ('other' in value || 'one' in value)) {
      const n = Number(params?.count ?? params?.n ?? 0);
      const form = n === 0 && value.zero !== undefined ? 'zero' : rules(loc).select(n);
      const s = value[form] ?? value.other ?? value.one;
      return typeof s === 'string' ? interpolate(s, params) : undefined;
    }
    return undefined;
  }

  const api = {
    get locale() {
      return current;
    },
    get defaultLocale() {
      return defaultLocale;
    },
    setLocale(loc) {
      if (!loc || loc === current) return;
      current = loc;
      for (const fn of listeners) fn(current);
    },
    /** Subscribe to locale changes. Returns an unsubscribe function. */
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** Register UI strings for a locale (replaces). */
    setUi(loc, strings) {
      ui[loc] = strings || {};
    },
    hasUi(loc) {
      return !!ui[loc];
    },
    has(key) {
      return chain().some((loc) => resolveValue(getPath(ui[loc], key), loc, { count: 1 }) !== undefined);
    },
    t(key, params) {
      for (const loc of chain()) {
        const v = resolveValue(getPath(ui[loc], key), loc, params);
        if (v !== undefined) return v;
      }
      return key;
    },
    /** Register (merged) pack texts for a locale. */
    setTexts(loc, packId, packTexts) {
      (texts[loc] ||= {})[packId] = packTexts || {};
    },
    hasTexts(loc, packId) {
      return !!texts[loc]?.[packId];
    },
    /** Register overlay texts (D6) for a pack/locale. Pass null to remove. */
    setOverlay(loc, packId, packTexts) {
      if (packTexts) (overlays[loc] ||= {})[packId] = packTexts;
      else if (overlays[loc]) delete overlays[loc][packId];
    },
    clearOverlays() {
      for (const k of Object.keys(overlays)) delete overlays[k];
    },
    /**
     * Text lookup with metadata. field: "name" | "short" | "text" | "steps.<stepId>" | "steps.<stepId>.<field>".
     * Returns { value, locale, overlay } or null when nothing is found.
     */
    textInfo(packId, collection, id, field = 'name') {
      let path = field;
      if (/^steps\.[^.]+$/.test(path)) path += '.name';
      for (const loc of chain()) {
        for (const [src, isOverlay] of [[overlays, true], [texts, false]]) {
          const ent = src[loc]?.[packId]?.[collection]?.[id];
          const v = ent ? getPath(ent, path) : undefined;
          if (typeof v === 'string' && v.trim()) return { value: v, locale: loc, overlay: isOverlay };
        }
      }
      return null;
    },
    /** Text value or fallback: the id for "name", otherwise undefined. */
    text(packId, collection, id, field = 'name') {
      const r = api.textInfo(packId, collection, id, field);
      if (r) return r.value;
      if (field === 'name') return id;
      const step = /^steps\.([^.]+)(?:\.name)?$/.exec(field);
      return step ? step[1] : undefined;
    },
    /** Format a distance in inches through one formatter (i18n rule). */
    distance(value) {
      return api.t('units.inch', { n: api.number(value) });
    },
    number(n) {
      try {
        return new Intl.NumberFormat(current).format(n);
      } catch {
        return String(n);
      }
    },
  };
  return api;
}

/** App-wide instance. Main bootstrap fills it via the data loader. */
export const i18n = createI18n();
export const t = (key, params) => i18n.t(key, params);
export const text = (packId, collection, id, field) => i18n.text(packId, collection, id, field);
/**
 * Plural lookup: tn(KEY, count, params) for keys whose value is { one, other }.
 * (tools/validate.mjs only knows flat string keys, so plural keys go through tn and are checked by
 * tests/core/ui-keys.test.mjs instead.)
 */
export const tn = (key, count, params) => i18n.t(key, { ...params, count });
