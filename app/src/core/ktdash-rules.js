// KTDash weapon-rule strings → core weapon-rule tokens (app/src/engine/weapon-rules.js).
// KTDash writes weapon rules ("WR") as free text with inconsistent abbreviations and spacing:
//   'Rng 8", Lethal 5+, Prc1'   'Tor1"'   '1" Dev3'   'Hvy(Dash)'   'Heavy (Dash only)'   '*Rostfrass'   'Glut *'
// This module only does names and parameters; it contains no rule text and no team data.

import { CORE_WEAPON_RULES, parseWeaponRule } from '../engine/weapon-rules.js';

/** Lowercased, space-normalised KTDash rule names (long forms and abbreviations) → core weapon-rule id. */
export const KTDASH_RULE_ALIASES = Object.freeze({
  acc: 'accurate', accurate: 'accurate',
  bal: 'balanced', balanced: 'balanced',
  blast: 'blast', blst: 'blast',
  brutal: 'brutal', brut: 'brutal',
  ceaseless: 'ceaseless', cls: 'ceaseless',
  dev: 'devastating', devastating: 'devastating',
  heavy: 'heavy', hvy: 'heavy',
  hot: 'hot',
  lethal: 'lethal', leth: 'lethal',
  lim: 'limited', limited: 'limited',
  prc: 'piercing', piercing: 'piercing',
  prccrit: 'piercing-crits', prccrits: 'piercing-crits', 'prc crit': 'piercing-crits', 'prc crits': 'piercing-crits',
  'piercing crit': 'piercing-crits', 'piercing crits': 'piercing-crits', 'piercing-crits': 'piercing-crits', piercingcrits: 'piercing-crits',
  punishing: 'punishing', pun: 'punishing',
  rng: 'range', range: 'range',
  relentless: 'relentless', rlt: 'relentless', rel: 'relentless',
  rending: 'rending', rend: 'rending', rnd: 'rending',
  saturate: 'saturate', sat: 'saturate',
  seek: 'seek',
  'seek light': 'seek-light', seeklight: 'seek-light', 'seek-light': 'seek-light',
  severe: 'severe', sev: 'severe',
  shock: 'shock',
  silent: 'silent', sil: 'silent',
  stun: 'stun',
  tor: 'torrent', torrent: 'torrent', tort: 'torrent',
});

/** Heavy (x only): KTDash spellings of x → core `heavy:<move>` parameter. */
const HEAVY_ONLY = Object.freeze({
  dash: 'dash', 'dash only': 'dash',
  repos: 'reposition', reposition: 'reposition', 'repos only': 'reposition', 'reposition only': 'reposition',
});

/**
 * Rules KTDash writes without the `*` marker that are nevertheless not core weapon rules (they are defined by the
 * kill team's own rules or by the team's equipment). They become custom tokens, not "unknown".
 * name (lowercase) → custom id. `param: true` = takes a number ("Selection 2", 'Minimum Rng 8"').
 */
const KNOWN_TEAM_RULES = Object.freeze({
  psychic: { id: 'psychic' },
  'anti-psyker': { id: 'anti-psyker' },
  'anti psyker': { id: 'anti-psyker' },
  selection: { id: 'selection', param: true },
  'minimum rng': { id: 'minimum-range', param: true },
  'minimum range': { id: 'minimum-range', param: true },
});

/** Slug for custom (team-specific) rule ids: "Verdeckte Lage" → "verdeckte-lage", "Bumm!" → "bumm". */
export function ruleSlug(name) {
  return String(name ?? '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function cleanSegment(s) {
  return String(s ?? '')
    .replace(/[″”“]/g, '"').replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ').trim();
}

/**
 * Split a KTDash WR string into rule segments. An inline definition ("Name: Wähle …, dann …") runs to the end
 * of the string, because its prose may contain commas.
 * @returns {{ parts: string[], inline: {name: string, text: string}[] }}
 */
export function splitKtdashWr(wr) {
  const s = String(wr ?? '').trim();
  if (!s || s === '-') return { parts: [], inline: [] };
  const inline = [];
  let head = s;
  const m = /(^|,)\s*([A-Za-z][A-Za-z '’-]{0,40}):\s+/.exec(s);
  if (m) {
    head = s.slice(0, m.index);
    const name = m[2].trim();
    const text = s.slice(m.index + m[0].length).trim();
    inline.push({ name, text });
  }
  const parts = head.split(',').map(cleanSegment).filter((p) => p && p !== '-');
  return { parts, inline };
}

/** Split a trailing numeric parameter off a rule name: 'Torrent 0"' → {name:'Torrent', param:'0'}. */
function splitParam(s) {
  const m = /^(.*?)\s*(\d+(?:\.\d+)?)\s*["+]?$/.exec(s);
  if (m && m[1]) return { name: m[1].trim(), param: m[2] };
  return { name: s.trim(), param: null };
}

function customToken(id, param) {
  return param == null || param === '' ? `*${id}` : `*${id}:${param}`;
}

/**
 * Normalise one KTDash weapon-rule segment.
 * @param {string} raw e.g. 'Prc1', 'Tor 1"', '2" Dev3', 'Hvy(Dash)', '*Rostfrass', 'Glut *'
 * @returns {{ kind: 'core', token: string, id: string }
 *         | { kind: 'custom', token: string, id: string, name: string, param: string|null, marked: boolean }
 *         | { kind: 'unknown', token: string, id: string, name: string, raw: string }
 *         | null}  null for empty / "-"
 *   - core: a token `parseWeaponRule` accepts with CORE_WEAPON_RULES
 *   - custom: team-specific rule (KTDash `*` marker, a known non-core rule, or a core rule with an out-of-range
 *     parameter such as 'Torrent 0"'); `id` is the teamRules id, `marked` = KTDash wrote the `*`
 *   - unknown: nothing matched; emitted as `*<slug>` so it still shows verbatim, and reported as a diagnostic
 */
export function normalizeKtdashWeaponRule(raw) {
  const s = cleanSegment(raw);
  if (!s || s === '-') return null;

  // Team-specific rule marked with "*" (leading: '*Rostfrass'; trailing: 'Glut *', 'Umhuellt*').
  if (s.startsWith('*') || s.endsWith('*')) {
    const body = s.replace(/^\*+|\*+$/g, '').trim();
    const { name, param } = splitParam(body);
    const alias = KTDASH_RULE_ALIASES[name.toLowerCase()];
    const id = alias || ruleSlug(name);
    if (!id) return { kind: 'unknown', token: '*unknown', id: 'unknown', name: s, raw: String(raw) };
    return { kind: 'custom', token: customToken(id, param), id, name: body, param, marked: true };
  }

  const low = s.toLowerCase();

  // Devastating with a distance: '1" Dev3', '2" Devastating 3'.
  let m = /^(\d+(?:\.\d+)?)\s*"\s*(dev|devastating)\s*(\d+)$/.exec(low);
  if (m) return core(`devastating:${m[3]}@${m[1]}`, s);
  // 'Devastating 3 (2")' / 'Dev 3 2"' variants.
  m = /^(dev|devastating)\s*(\d+)\s*\(?\s*(\d+(?:\.\d+)?)\s*"\s*\)?$/.exec(low);
  if (m) return core(`devastating:${m[2]}@${m[3]}`, s);

  // Heavy, optionally "(Dash only)" / "(Repos)" / "(Reposition only)".
  m = /^(hvy|heavy)\s*(?:\(\s*([a-z ]+?)\s*\))?$/.exec(low);
  if (m) {
    if (!m[2]) return core('heavy', s);
    const only = HEAVY_ONLY[m[2].replace(/\s+/g, ' ')];
    if (only) return core(`heavy:${only}`, s);
    return unknown(s, raw);
  }

  const { name, param } = splitParam(low);
  const key = name.replace(/\s+/g, ' ');
  const known = KNOWN_TEAM_RULES[key];
  if (known) {
    if (!!known.param !== (param != null)) return unknown(s, raw);
    return { kind: 'custom', token: customToken(known.id, param), id: known.id, name: splitParam(s).name, param, marked: false };
  }
  const id = KTDASH_RULE_ALIASES[key];
  if (!id) return unknown(s, raw);
  const token = param == null ? id : `${id}:${param}`;
  const r = parseWeaponRule(token, CORE_WEAPON_RULES);
  if (r.ok) return core(token, s);
  // Known rule, parameter given but out of range for the core rule (e.g. 'Tor 0"'): team-specific variant.
  if (param != null && r.error === 'bad-param') {
    return { kind: 'custom', token: customToken(id, param), id, name: s, param, marked: false };
  }
  return unknown(s, raw);
}

function core(token, s) {
  const r = parseWeaponRule(token, CORE_WEAPON_RULES);
  if (!r.ok) return unknown(s, s);
  return { kind: 'core', token, id: r.rule.id };
}

function unknown(s, raw) {
  const id = ruleSlug(s) || 'unknown';
  return { kind: 'unknown', token: `*${id}`, id, name: s, raw: String(raw) };
}
