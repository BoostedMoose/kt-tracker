// Own team rules text (e.g. the German team rules PDF the user downloaded from Games Workshop) → cards → the team
// on this device. Nothing here ships any team text: the user pastes it, reviews the assignment and it is stored only
// in their local roster (decisions D5, D6).
//
//   parseTeamCards(text)          → [{ kind: 'fr'|'sp'|'fp'|'eq', name, text }]
//   proposeMatches(team, cards)   → [{ kind, id, name, card: index|null }]   one row per team item
//   applyCards(team, rows, cards) → mutates the team draft (name + text of the chosen items)
//
// The text may be a layout-preserving export (two cards side by side) or a plain copy (one card after the other).
// Cards are recognised by their type line: FRAKTIONSREGEL, STRATEGIELIST, GEFECHTSLIST, FRAKTIONSAUSRÜSTUNG
// (English type lines work too).

const LABELS = {
  FRAKTIONSREGEL: 'fr', STRATEGIELIST: 'sp', GEFECHTSLIST: 'fp', 'FRAKTIONSAUSRÜSTUNG': 'eq',
  'FACTION RULE': 'fr', 'STRATEGY PLOY': 'sp', 'FIREFIGHT PLOY': 'fp', 'FACTION EQUIPMENT': 'eq',
};
/** Other card types: they end the card before them but are not imported. */
const OTHER = new Set(['MARKER', 'MARKERS', 'TOKENS', 'DATENKARTE', 'ANMERKUNGEN:', 'NOTES:']);
const STOP = /UPDATE-LOG|^\s*ERRATA\b/;
export const CARD_KINDS = ['fr', 'sp', 'fp', 'eq'];

const UPPER = /^[^a-zäöüß]*[A-ZÄÖÜ][^a-zäöüß]*$/; // has capitals, no lower case

/** Segments of a line separated by 3+ spaces: [{ col, text }] */
function segments(line) {
  const out = [];
  const re = /\S(?:.*?\S)?(?= {3,}|\s*$)/g;
  let m;
  while ((m = re.exec(line))) out.push({ col: m.index, text: m[0] });
  return out;
}

/** A card type line: every segment is a card type. Returns [{ col, kind|null }] or null. */
function labelLine(line) {
  const segs = segments(line);
  if (!segs.length) return null;
  const out = [];
  for (const s of segs) {
    const key = s.text.trim().toUpperCase();
    if (key in LABELS) out.push({ col: s.col, kind: LABELS[key] });
    else if (OTHER.has(key)) out.push({ col: s.col, kind: null });
    else return null;
  }
  return out; // a line of other card types only still ends the card before it
}

/** Where the right-hand column starts in a block: the most common start of text after a wide gap near `near`. */
function columnStart(lines, near) {
  const votes = new Map();
  for (const l of lines) {
    for (const s of segments(l)) if (s.col > 8 && Math.abs(s.col - near) <= 14) votes.set(s.col, (votes.get(s.col) || 0) + 1);
  }
  let best = near;
  let n = 0;
  for (const [col, c] of votes) if (c > n || (c === n && col < best)) { best = col; n = c; }
  return best;
}

/** Cut one line at a column, moving left to the gap if a word straddles it. */
function cut(line, col) {
  if (line.length <= col) return [line, ''];
  let c = col;
  if (line[c - 1] !== ' ' && line[c - 1] !== undefined) {
    const gap = line.lastIndexOf('  ', c);
    if (gap < 0 || c - gap > 12) return [line, ''];
    c = gap + 2;
  }
  return [line.slice(0, c), line.slice(c)];
}

/** Lines of one column → { name, text }. */
function cardFrom(lines) {
  const ls = lines.map((l) => l.replace(/\s+$/, ''));
  while (ls.length && !ls[0].trim()) ls.shift();
  // drop the header of the following card (team name in capitals) at the end
  while (ls.length && (!ls[ls.length - 1].trim() || (UPPER.test(ls[ls.length - 1].trim()) && ls[ls.length - 1].trim().length < 40))) ls.pop();
  const nameLines = [];
  while (ls.length && ls[0].trim() && UPPER.test(ls[0].trim()) && nameLines.length < 3) nameLines.push(ls.shift().trim());
  if (!nameLines.length) return null;
  const paras = [];
  let cur = [];
  const flush = () => { if (cur.length) paras.push(cur); cur = []; };
  for (const raw of ls) {
    const l = raw.trim();
    if (!l) { flush(); continue; }
    if (/^[•○▪◦↘-]\s+/.test(l)) { flush(); cur.push(`- ${l.replace(/^[•○▪◦↘-]\s+/, '')}`); continue; }
    cur.push(l);
  }
  flush();
  const join = (p) => p.reduce((acc, l) => (acc ? (/[A-Za-zÄÖÜäöüß]-$/.test(acc) && /^[a-zäöüß]/.test(l) ? acc.slice(0, -1) + l : `${acc} ${l}`) : l), '');
  const text = paras.map(join).join('\n\n').replace(/([A-ZÄÖÜ]{3,}) - ?(?=[A-Za-zÄÖÜäöüß])/g, '$1-').replace(/\u00ad/g, '').replace(/[ \t]{2,}/g, ' ').trim();
  return { name: titleCase(nameLines.join(' ')), text };
}

/** 'GEHEIMER STELLUNGSWECHSEL' → 'Geheimer Stellungswechsel' */
export function titleCase(s) {
  return String(s).toLowerCase().replace(/(^|[\s\-–/(„"])([a-zäöü])/g, (_, a, b) => a + b.toUpperCase());
}

export function parseTeamCards(input) {
  const all = String(input ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
  const stop = all.findIndex((l) => STOP.test(l));
  const lines = stop >= 0 ? all.slice(0, stop) : all;
  const heads = [];
  lines.forEach((l, i) => { const lab = labelLine(l); if (lab) heads.push({ i, lab }); });
  const cards = [];
  heads.forEach((hd, k) => {
    const body = lines.slice(hd.i + 1, k + 1 < heads.length ? heads[k + 1].i : lines.length);
    const cols = hd.lab.map((x, j) => ({ ...x, start: j === 0 && x.col < 16 ? 0 : columnStart(body, x.col) }));
    cols.forEach((c, j) => {
      if (!c.kind) return;
      const end = cols[j + 1]?.start ?? Infinity;
      const part = body.map((l) => {
        let rest = l;
        if (c.start > 0) rest = ' '.repeat(c.start) + cut(l, c.start)[1];
        return end === Infinity ? rest : cut(rest, end)[0];
      });
      const card = cardFrom(part.map((l) => l.slice(Math.min(c.start, l.length - l.trimStart().length))));
      if (card) cards.push({ kind: c.kind, ...card });
    });
  });
  // a rule that runs over several cards carries the same name on each: one item
  const merged = [];
  for (const c of cards) {
    const prev = merged.find((m) => m.kind === c.kind && m.name === c.name);
    if (prev) prev.text = [prev.text, c.text].filter(Boolean).join('\n\n');
    else merged.push({ ...c });
  }
  return merged;
}

const KIND_LABEL = { fr: 'FRAKTIONSREGEL', sp: 'STRATEGIELIST', fp: 'GEFECHTSLIST', eq: 'FRAKTIONSAUSRÜSTUNG' };

/** Card kind a file name stands for ('… - Strategielisten.pdf'), or null. */
export function kindFromFileName(name) {
  const n = String(name ?? '').normalize('NFC').toLowerCase();
  if (/strategielist|strategy.?ploy/.test(n)) return 'sp';
  if (/gefechtslist|firefight.?ploy/.test(n)) return 'fp';
  if (/fraktionsregel|faction.?rule/.test(n)) return 'fr';
  if (/ausr(ü|ue)stung|equipment/.test(n)) return 'eq';
  return null;
}

/**
 * Pages of one PDF → text for parseTeamCards. Some PDFs draw the card type as a graphic, so the type line is missing
 * from the text: then every page is taken as one card of `kind` (from the file name). Pages that carry their own
 * type lines are passed through. Returns '' when there is neither.
 */
export function pagesToCardText(pages, kind = null) {
  const out = [];
  for (const page of pages || []) {
    const lines = String(page ?? '').split('\n');
    if (lines.some((l) => labelLine(l)?.some((x) => x.kind))) { out.push(page); continue; }
    if (!kind) continue;
    // "TEAM NAME" header, then the card name in capitals: the header goes, the name stays
    const caps = [];
    for (let i = 0; i < lines.length && caps.length < 2; i++) {
      const t = lines[i].trim();
      if (!t) continue;
      if (UPPER.test(t)) caps.push(i);
      else break;
    }
    if (!caps.length) continue;
    const body = caps.length === 2 ? lines.filter((_, i) => i !== caps[0]) : lines;
    out.push(`${KIND_LABEL[kind]}\n${body.join('\n')}`);
  }
  return out.join('\n\n');
}

/** Numbers and dice in a text, language-neutral ('W3' = 'D3', '6 Zoll' = '6"'). */
function figures(text) {
  const out = new Map();
  for (const m of String(text ?? '').toUpperCase().matchAll(/\b(?:\d*[WD]\d+|\d+\+?)/g)) {
    const k = m[0].replace('W', 'D');
    out.set(k, (out.get(k) || 0) + 1);
  }
  return out;
}
function similarity(a, b) {
  const fa = figures(a);
  const fb = figures(b);
  let inter = 0;
  let union = 0;
  for (const k of new Set([...fa.keys(), ...fb.keys()])) { inter += Math.min(fa.get(k) || 0, fb.get(k) || 0); union += Math.max(fa.get(k) || 0, fb.get(k) || 0); }
  return union ? inter / union : 0;
}

/** Likeness of two names by letter pairs: catches names that stay (almost) the same in both languages. */
function nameLikeness(a, b) {
  const grams = (x) => { const t = String(x ?? '').toLowerCase().replace(/[^a-zäöüß]/g, ''); const g = new Set(); for (let i = 0; i < t.length - 1; i++) g.add(t.slice(i, i + 2)); return g; };
  const ga = grams(a);
  const gb = grams(b);
  if (!ga.size || !gb.size) return 0;
  let inter = 0;
  for (const g of ga) if (gb.has(g)) inter++;
  return (2 * inter) / (ga.size + gb.size);
}

const itemsOf = (team, kind) => (kind === 'fr' ? team.factionRules : kind === 'sp' ? team.ploys?.strategy : kind === 'fp' ? team.ploys?.firefight : team.equipment) || [];

/**
 * One row per team item with the card proposed for it. Texts in two languages cannot be compared by words, so the
 * proposal uses the figures in the text (distances, dice, thresholds), names that are alike in both languages, and
 * falls back to the order on the cards.
 * It is a proposal: the player confirms or changes every row.
 */
export function proposeMatches(team, cards) {
  const rows = [];
  for (const kind of CARD_KINDS) {
    const items = itemsOf(team, kind);
    const cand = cards.map((c, index) => ({ c, index })).filter((x) => x.c.kind === kind);
    const taken = new Set();
    const pick = new Map();
    const pairs = [];
    items.forEach((it, i) => cand.forEach((x, j) => pairs.push({ i, j, score: similarity(it.text, x.c.text) + nameLikeness(it.name, x.c.name) - Math.abs(i - j) * 0.01 })));
    // different counts on both sides: something has no counterpart, so only clear likenesses are proposed
    const floor = items.length === cand.length ? -Infinity : 0.3;
    pairs.sort((a, b) => b.score - a.score);
    for (const p of pairs) {
      if (pick.has(p.i) || taken.has(p.j) || p.score < floor) continue;
      pick.set(p.i, cand[p.j].index);
      taken.add(p.j);
    }
    items.forEach((it, i) => rows.push({ kind, id: it.id, name: it.name, card: pick.get(i) ?? null }));
  }
  return rows;
}

/** Write the chosen cards into the team draft. Rows with card == null are left as they are. Returns the count. */
export function applyCards(team, rows, cards) {
  let n = 0;
  for (const r of rows) {
    const card = r.card == null ? null : cards[r.card];
    const item = itemsOf(team, r.kind).find((x) => x.id === r.id);
    if (!card || !item || card.kind !== r.kind) continue;
    item.name = card.name;
    item.text = card.text;
    n++;
  }
  return n;
}
