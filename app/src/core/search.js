// Fuzzy-ish full-text search over pack entities. Pure; diacritics-insensitive, German-umlaut aware
// ("Rüstung", "Ruestung" and "Rustung" all match), tolerant to one typo in longer words.
//
//   const idx = buildSearchIndex(catalog.entries(), (packId, coll, id, field) => i18n.text(…));
//   search(idx, 'rüstung')  → [{ packId, collection, id, score }]

import { fold, editDistance } from './util.js';
import { stripMarkdown } from './markdown.js';

const forms = (s) => {
  const a = fold(s);
  const b = fold(s, { expand: true });
  return a === b ? [a] : [a, b];
};
const words = (s) => s.split(/[^a-z0-9]+/).filter(Boolean);

/**
 * entries: [{ packId, collection, id, entity }]
 * textOf(packId, collection, id, field) → string | undefined
 * extra(entry) → optional additional searchable string (e.g. collection label)
 */
export function buildSearchIndex(entries, textOf, extra) {
  return entries.map((e) => {
    const name = textOf(e.packId, e.collection, e.id, 'name') || e.id;
    const short = textOf(e.packId, e.collection, e.id, 'short') || '';
    let body = textOf(e.packId, e.collection, e.id, 'text') || '';
    for (const st of Array.isArray(e.entity?.steps) ? e.entity.steps : []) {
      body += ' ' + (textOf(e.packId, e.collection, e.id, `steps.${st.id}.name`) || '');
      body += ' ' + (textOf(e.packId, e.collection, e.id, `steps.${st.id}.text`) || '');
    }
    const nameForms = forms(name);
    return {
      packId: e.packId,
      collection: e.collection,
      id: e.id,
      name,
      f: {
        name: nameForms,
        nameWords: nameForms.flatMap(words),
        short: forms(short),
        shortWords: forms(short).flatMap(words),
        text: forms(stripMarkdown(body)),
        meta: forms(`${e.id} ${extra ? extra(e) || '' : ''}`),
      },
    };
  });
}

const has = (arr, tok) => arr.some((s) => s.includes(tok));

function tokenScore(doc, tok) {
  const f = doc.f;
  if (f.name.some((s) => s.startsWith(tok))) return 100;
  if (f.nameWords.some((w) => w.startsWith(tok))) return 80;
  if (has(f.name, tok)) return 60;
  if (has(f.short, tok)) return 30;
  if (has(f.meta, tok)) return 20;
  if (has(f.text, tok)) return 10;
  if (tok.length >= 4) {
    const max = tok.length >= 7 ? 2 : 1;
    // best (smallest) distance of the token to a word or to a word prefix of the same length
    const dist = (ws) => Math.min(max + 1, ...ws.map((w) => Math.min(editDistance(w, tok, max), w.length > tok.length ? editDistance(w.slice(0, tok.length), tok, max) : max + 1)));
    const dn = dist(f.nameWords);
    if (dn <= max) return 30 - dn * 10;
    if (dist(f.shortWords) <= max) return 6;
  }
  return 0;
}

export function search(index, query, { limit = 50 } = {}) {
  const tokens = words(fold(query));
  if (!tokens.length) return [];
  const out = [];
  for (const doc of index) {
    let total = 0;
    for (const tok of tokens) {
      const s = tokenScore(doc, tok);
      if (!s) {
        total = 0;
        break;
      }
      total += s;
    }
    if (total) out.push({ packId: doc.packId, collection: doc.collection, id: doc.id, score: total, name: doc.name });
  }
  out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return out.slice(0, limit);
}
