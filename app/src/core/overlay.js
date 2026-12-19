// Own official texts (D6): pure helpers that build the local overlay pack for one target pack.
// An overlay only replaces display text per locale, never mechanics. It is stored on the device only
// (kv store "overlays") and is never part of an export.

/** Id of the overlay pack that holds the user's own texts for `target`. */
export const ownOverlayId = (target) => `own-${target}`;

const clone = (x) => JSON.parse(JSON.stringify(x));

function base(pack, target) {
  return pack ? clone(pack) : { id: ownOverlayId(target), kind: 'overlay', local: true, target, version: 1, i18n: {} };
}

/** Normalise pasted text: unify line breaks, trim line ends, collapse 3+ blank lines, trim. */
export function cleanPastedText(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Returns a new overlay pack with `text` set for one entity field ("text" | "name" | "short"). */
export function withOverlayText(pack, { target, locale, collection, id, field = 'text', text }) {
  const value = cleanPastedText(text);
  if (!value) return withoutOverlayText(pack, { target, locale, collection, id, field });
  const out = base(pack, target);
  (((out.i18n[locale] ||= {})[collection] ||= {})[id] ||= {})[field] = value;
  return out;
}

/** Returns a new overlay pack without that field; empty branches are pruned. Null when nothing is left. */
export function withoutOverlayText(pack, { locale, collection, id, field = 'text' }) {
  if (!pack) return null;
  const out = clone(pack);
  const ent = out.i18n?.[locale]?.[collection]?.[id];
  if (ent) {
    delete ent[field];
    if (!Object.keys(ent).length) delete out.i18n[locale][collection][id];
    if (!Object.keys(out.i18n[locale][collection]).length) delete out.i18n[locale][collection];
    if (!Object.keys(out.i18n[locale]).length) delete out.i18n[locale];
  }
  return Object.keys(out.i18n || {}).length ? out : null;
}

/** The user's own text for an entity field, or null. */
export const overlayTextOf = (pack, { locale, collection, id, field = 'text' }) => pack?.i18n?.[locale]?.[collection]?.[id]?.[field] ?? null;
