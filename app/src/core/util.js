// Small pure helpers shared by core and UI. No DOM.

/** Escape a string for safe insertion into HTML (text or attribute). */
export function escapeHtml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Structured deep clone for JSON-serializable data. */
export function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

/** Read a dotted path ("a.b.c") from an object. */
export function getPath(obj, path) {
  let cur = obj;
  for (const k of String(path).split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[k];
  }
  return cur;
}

export const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Fold text for search: lowercase, strip diacritics, ß → ss.
 * `expand: true` writes German umlauts as ae/oe/ue (so "Ruestung" finds "Rüstung").
 */
export function fold(s, { expand = false } = {}) {
  let t = String(s ?? '').toLowerCase();
  if (expand) t = t.replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue');
  return t
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[„“”"'’`]/g, '');
}

/** Levenshtein distance with an early exit above `max`. */
export function editDistance(a, b, max = 2) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** "2026-11" → { year: 2026, month: 11 } (month optional). */
export function parseYearMonth(s) {
  const m = /^(\d{4})(?:-(\d{1,2}))?/.exec(String(s ?? ''));
  return m ? { year: Number(m[1]), month: m[2] ? Number(m[2]) : undefined } : null;
}

export const KEBAB = /^[a-z0-9][a-z0-9-]*$/;

export function debounce(fn, ms) {
  let h;
  const d = (...a) => {
    clearTimeout(h);
    h = setTimeout(() => fn(...a), ms);
  };
  d.flush = (...a) => {
    clearTimeout(h);
    fn(...a);
  };
  return d;
}

export function uid(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
