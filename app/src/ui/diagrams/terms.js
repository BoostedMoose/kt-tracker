// Tappable terms: find glossary/concept terms in a text. Pure (no DOM); rule-view.js turns matches into buttons.
//
//   const index = buildTermIndex(entries, nameOf, resolveRef)   // once per locale + data version
//   findTerms(text, index, { used, exclude })                    // → [{ start, end, term, target }]
//
// Rules: longest term first, whole words only (letters, digits and "-" glued to a term prevent a match, so
// "Deckung" is not found inside "Deckungsschutz" or "Verletzt-Marker"), case-insensitive, and every target at most
// once per text (`used` is shared by all text nodes of one rendered block). `exclude` holds targets never to link
// (e.g. the rule that is being shown).

/** Glossary entries that are too generic to underline everywhere (they have no rule of their own to open). */
export const GENERIC_GLOSSARY = new Set([
  'kill-team', 'operative', 'friendly-operative', 'enemy-operative', 'action', 'terrain', 'damage', 'battle', 'set-up',
  'resolve', 'discard', 'retain', 'order', 'keyword', 'killzone', 'reveal', 'team-rules', 'leader', 'core-book',
  'key-principles', 'matched-play',
]);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @param entries   catalog entries [{ packId, collection, id, entity }]
 * @param nameOf    (entry) → display name in the current locale
 * @param resolve   (ref, packId) → resolved entry or null (for glossary `ref`)
 * @returns {{ terms: {term, target}[], re: RegExp|null, byLower: Map<string, string> }}
 */
export function buildTermIndex(entries, nameOf, resolve) {
  const byLower = new Map(); // lower-case term → target ref
  const add = (name, target) => {
    const term = String(name || '').trim();
    if (term.length < 3 || /[{}]/.test(term)) return; // placeholder names ("Akkurat x") are kept, braces are not
    const key = term.toLocaleLowerCase();
    if (!byLower.has(key)) byLower.set(key, target);
  };
  const full = (e) => `${e.packId}/${e.collection}:${e.id}`;
  // glossary first: its names are the official terms
  for (const e of entries) {
    if (e.collection !== 'glossary' || e.entity?.retired) continue;
    const r = e.entity?.ref ? resolve(e.entity.ref, e.packId) : null;
    if (r) add(nameOf(e), full(r));
    else if (!GENERIC_GLOSSARY.has(e.id)) add(nameOf(e), full(e));
  }
  for (const e of entries) if (e.collection === 'concepts' && !e.entity?.retired) add(nameOf(e), full(e));
  // weapon rules are written "Akkurat x" / "Tödlich x+": link the bare word too
  for (const [key, target] of [...byLower]) {
    const bare = key.replace(/\s+x\+?$/, '');
    if (bare !== key && bare.length >= 3 && !byLower.has(bare)) byLower.set(bare, target);
  }
  const terms = [...byLower.keys()].sort((a, b) => b.length - a.length).map((term) => ({ term, target: byLower.get(term) }));
  const re = terms.length ? new RegExp(`(?<![\\p{L}\\p{N}-])(?:${terms.map((x) => escapeRe(x.term).replace(/\s+/g, '\\s+')).join('|')})(?![\\p{L}\\p{N}-])`, 'giu') : null;
  return { terms, re, byLower };
}

/** Matches of index terms in text. Mutates `used` (Set of targets already linked in this block). */
export function findTerms(text, index, { used = new Set(), exclude = new Set() } = {}) {
  const out = [];
  if (!index?.re || !text) return out;
  index.re.lastIndex = 0;
  let m;
  while ((m = index.re.exec(text))) {
    const key = m[0].replace(/\s+/g, ' ').toLocaleLowerCase();
    const target = index.byLower.get(key);
    if (!target || used.has(target) || exclude.has(target)) continue;
    used.add(target);
    out.push({ start: m.index, end: m.index + m[0].length, term: m[0], target });
  }
  return out;
}
