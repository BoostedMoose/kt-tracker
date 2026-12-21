// Letters on an operative's token, derived from its name so that the token can be read back to the operative.
// Pure, no DOM.
//
// Within one kill team many names share words ("Assault Intercessor Sergeant", "Assault Intercessor Warrior"), so the
// plain initials of the first two words would be the same for several operatives. The mark is therefore the initial of
// the first word plus the initial of the word that tells this operative apart (the rarest word in its team; of
// equally rare words the last one, which in German and English names is the role). Two different names that would
// still share a mark get a third letter (a further initial, else the start of the telling word). Only operatives with the same name are numbered.

const wordsOf = (name) => String(name || '').replace(/\(.*?\)/g, ' ').split(/[\s\-–/]+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** operatives: [{ id, name, player }] → { [id]: { ini, n } }   n = number among operatives with the same mark, else null */
export function tokenMarks(operatives) {
  const marks = {};
  const teams = {};
  for (const o of operatives) (teams[o.player] ||= []).push(o);
  for (const ops of Object.values(teams)) {
    const names = [...new Set(ops.map((o) => o.name))];
    const words = new Map(names.map((n) => [n, wordsOf(n)]));
    const freq = new Map();
    for (const ws of words.values()) for (const w of new Set(ws.map((x) => x.toLowerCase()))) freq.set(w, (freq.get(w) || 0) + 1);
    const pick = (ws) => ws.slice(1).reduce((best, w) => (best == null || freq.get(w.toLowerCase()) <= freq.get(best.toLowerCase()) ? w : best), null);
    // candidates per name, shortest first: two letters, the initials of up to three words, three letters
    const cands = new Map();
    for (const n of names) {
      const ws = words.get(n);
      if (!ws.length) { cands.set(n, ['?']); continue; }
      const rare = pick(ws);
      if (!rare) { cands.set(n, [cap(ws[0].slice(0, 2)), cap(ws[0].slice(0, 3))]); continue; }
      const two = (ws[0][0] + rare[0]).toUpperCase();
      const rest = ws.slice(1).filter((w) => w !== rare);
      const other = rest[rest.length - 1];
      // three initials in the order of the name
      const three = other ? (ws[0][0] + (ws.lastIndexOf(other) < ws.lastIndexOf(rare) ? other[0] + rare[0] : rare[0] + other[0])).toUpperCase() : two;
      cands.set(n, [two, three, ws[0][0].toUpperCase() + cap(rare.slice(0, 2)), cap(ws.join('').slice(0, 3))]);
    }
    const level = new Map(names.map((n) => [n, 0]));
    const markOf = (n) => cands.get(n)[Math.min(level.get(n), cands.get(n).length - 1)];
    for (let k = 1; k <= 3; k++) {
      const groups = new Map();
      for (const n of names) groups.set(markOf(n), [...(groups.get(markOf(n)) || []), n]);
      for (const group of groups.values()) {
        if (group.length < 2) continue;
        // a member moves on when its next candidate is its own: not the shared mark, not anyone else's
        const next = new Map(group.map((n) => [n, cands.get(n)[Math.min(k, cands.get(n).length - 1)]]));
        const taken = new Set(names.filter((n) => !group.includes(n)).map(markOf));
        for (const n of group) {
          const m = next.get(n);
          if (m !== markOf(n) && !taken.has(m) && group.every((x) => x === n || next.get(x) !== m)) level.set(n, k);
        }
      }
    }
    // still shared: add the first letter at which the names of the group all differ ("AGf" / "AGn")
    const left = new Map();
    for (const n of names) left.set(markOf(n), [...(left.get(markOf(n)) || []), n]);
    const extra = new Map();
    for (const [mark, group] of left) {
      if (group.length < 2 || mark.length > 2) continue;
      const flat = group.map((n) => words.get(n).join('').toLowerCase());
      const len = Math.max(...flat.map((f) => f.length));
      for (let i = 1; i < len; i++) {
        const chars = flat.map((f) => f[i] || '');
        if (chars.every(Boolean) && new Set(chars).size === group.length) { group.forEach((n, j) => extra.set(n, mark + chars[j])); break; }
      }
    }
    const byMark = {};
    for (const o of ops) {
      const ini = extra.get(o.name) || markOf(o.name);
      marks[o.id] = { ini, n: null };
      (byMark[ini] ||= []).push(o.id);
    }
    for (const ids of Object.values(byMark)) if (ids.length > 1) ids.forEach((id, i) => (marks[id].n = i + 1));
  }
  return marks;
}
