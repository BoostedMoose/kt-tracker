// Selection limits of a kill team, read from its composition text (roster.composition, e.g. from a KTDash import).
// The text is free prose, so this is a careful heuristic: it only reports what it can tie to an operative of the
// roster, and the UI shows the result as "derived from the text" next to the text itself. An explicit `max` on an
// operative (roster editor) always wins.
//
// Understood patterns (English, as KTDash writes them):
//   "- 1 <TEAM> SERGEANT operative ..."                                  → that operative: exactly 1
//   "- 8 <TEAM> operatives selected from the following list:" + bullets  → those operatives together: exactly 8
//   "Other than A and B operatives, ... only include each operative ... once" → every other listed operative: max 1
//   "... can only include each operative on this list once"              → every listed operative: max 1
//   "up to two GUNNER operatives"                                        → max 2 (shared, if several operatives match)
//   "- SORCERER *(1)*"                                                   → max 1

const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const num = (w) => (/^\d+$/.test(w) ? Number(w) : NUM[String(w).toLowerCase()] ?? null);
const words = (s) => String(s ?? '').replace(/\([^)]*\)/g, ' ').toUpperCase().replace(/[^A-Z0-9À-Þ]+/g, ' ').trim().split(' ').filter(Boolean);
const endsWith = (long, short) => short.length > 0 && short.length <= long.length && short.every((w, i) => long[long.length - short.length + i] === w);

/** Operatives a name in the text refers to: equal name, else the shortest names that end with it or that it ends with. */
function matchOps(name, ops) {
  const n = words(name);
  if (!n.length) return [];
  const exact = ops.filter((o) => o._w.join(' ') === n.join(' '));
  if (exact.length) return exact;
  const cand = ops.filter((o) => endsWith(o._w, n) || endsWith(n, o._w));
  if (!cand.length) {
    // different prefix in text and roster ("<TEAM> SERGEANT" vs "Trooper Sergeant"): a unique last word decides
    const last = ops.filter((o) => o._w[o._w.length - 1] === n[n.length - 1]);
    return last.length === 1 ? last : [];
  }
  const min = Math.min(...cand.map((o) => o._w.length));
  return cand.filter((o) => o._w.length === min);
}

/**
 * @param {string} text  composition text (markdown)
 * @param {{id:string,name:string,max?:number}[]} operatives
 * @returns {null | { max: Record<string,number>, groups: {n:number, ops:string[], kind:'exact'|'upTo'}[] }}
 *          null when nothing in the text could be tied to the roster.
 */
export function deriveLimits(text, operatives) {
  const src = String(text ?? '').replace(/\r/g, '').replace(/\*\*/g, '');
  if (!operatives?.length) return null;
  const ops = operatives.map((o) => ({ id: o.id, _w: words(o.name) }));
  const max = {};
  const groups = [];
  const listed = new Set();
  const cap = (id, n) => { max[id] = Math.min(max[id] ?? Infinity, n); };

  const lines = src.split('\n').map((raw) => ({ raw, indent: raw.match(/^\s*/)[0].replace(/\t/g, '  ').length, bullet: /^\s*[-*•]\s+/.test(raw), text: raw.replace(/^\s*[-*•]\s+/, '').trim() }));
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    const list = L.text.match(/(\d+)\s+[^:\n]*?operatives?\s+selected from the following list/i);
    if (list) {
      // entries: the following bullets at the first indent level below the header
      const base = L.bullet ? L.indent : -1;
      let level = null;
      const ids = new Set();
      for (let j = i + 1; j < lines.length; j++) {
        const E = lines[j];
        if (!E.raw.trim()) continue;
        if (!E.bullet) { if (E.indent <= Math.max(base, 0)) break; continue; }
        if (E.indent <= base) break;
        if (level == null) level = E.indent;
        if (E.indent !== level) continue; // deeper: weapon options
        const once = /\*?\(\s*1\s*\)\*?\s*$/.test(E.text);
        const name = E.text.replace(/\*?\(\s*\d+\s*\)\*?\s*$/, '').split(/\s+with\b|\s*\(|:/i)[0];
        for (const o of matchOps(name, ops)) { ids.add(o.id); listed.add(o.id); if (once) cap(o.id, 1); }
      }
      if (ids.size) groups.push({ n: Number(list[1]), ops: [...ids], kind: 'exact' });
      continue;
    }
    const single = L.bullet && L.text.match(/^(\d+)\s+(.+?)\s+operatives?\b/i);
    if (single) {
      const hit = matchOps(single[2], ops);
      if (hit.length) {
        const n = Number(single[1]);
        groups.push({ n, ops: hit.map((o) => o.id), kind: 'exact' });
        for (const o of hit) cap(o.id, n);
      }
    }
  }

  const flat = src.replace(/\s+/g, ' ');
  for (const m of flat.matchAll(/(Other than ([^.]*?)\s*(?:operatives)?,?\s+your [^.]*?)?only include each operative[^.]*?once/gi)) {
    const except = new Set();
    if (m[2]) for (const part of m[2].split(/,|\band\b/i)) for (const o of matchOps(part.replace(/\boperatives?\b/gi, ''), ops)) except.add(o.id);
    const scope = listed.size ? [...listed] : ops.map((o) => o.id);
    for (const id of scope) if (!except.has(id)) cap(id, 1);
  }
  for (const m of flat.matchAll(/up to (\d+|one|two|three|four|five|six|seven|eight|nine|ten) ([A-ZÀ-Þ][A-ZÀ-Þ0-9 .'’-]*?) operatives?\b/g)) {
    const n = num(m[1]);
    const hit = matchOps(m[2], ops);
    if (n == null || !hit.length) continue;
    if (hit.length === 1) cap(hit[0].id, n);
    else groups.push({ n, ops: hit.map((o) => o.id), kind: 'upTo' });
  }

  for (const o of operatives) if (Number.isInteger(o.max)) max[o.id] = o.max; // set by hand: wins
  if (!groups.length && !Object.keys(max).length) return null;
  for (const k of Object.keys(max)) if (!Number.isFinite(max[k])) delete max[k];
  return { max, groups };
}

/** Check a selection (opId → count) against the limits. Returns the violated entries. */
export function checkSelection(limits, counts) {
  if (!limits) return [];
  const out = [];
  const c = (id) => counts[id] || 0;
  for (const [id, n] of Object.entries(limits.max)) if (c(id) > n) out.push({ kind: 'max', ops: [id], n, have: c(id) });
  for (const g of limits.groups) {
    const have = g.ops.reduce((a, id) => a + c(id), 0);
    if (g.kind === 'exact' ? have !== g.n : have > g.n) out.push({ kind: g.kind, ops: g.ops, n: g.n, have });
  }
  return out;
}
