// Weapon-rule tokens: parsing, validation and a summarised profile the combat resolvers use.
//
// Token format (shared with data packs, e.g. core/equipment:explosive-grenades frag: ["range:6","blast:2","saturate"]):
//   id                 rule without parameter            "balanced", "saturate", "heavy"
//   id:<n>             number / threshold / distance     "accurate:1", "lethal:5" (= Lethal 5+), "range:6", "blast:2"
//   devastating:<n>@<d>  Devastating n with a distance    "devastating:3@1" (= 1" Devastating 3)
//   heavy:<move>       Heavy (x only)                    "heavy:dash", "heavy:reposition"
//   *<id>[:<raw>]      team-specific rule, passed through untouched ("*poison")
// Lenient input: a trailing "+" on thresholds ("lethal:5+") and a trailing '"' on distances are accepted.
// Display/translation of rules is the UI's job; this module only parses.

/** Parameter kind per core weapon rule (mirrors `param` in core/weaponRules; docs/research/core-rules.md §6). */
export const CORE_WEAPON_RULES = Object.freeze({
  accurate: 'number', // core/weaponRules:accurate
  balanced: 'none', // core/weaponRules:balanced
  blast: 'distance', // core/weaponRules:blast
  brutal: 'none', // core/weaponRules:brutal
  ceaseless: 'none', // core/weaponRules:ceaseless
  devastating: 'number-distance', // core/weaponRules:devastating
  heavy: 'moveAction-optional', // core/weaponRules:heavy
  hot: 'none', // core/weaponRules:hot
  lethal: 'threshold', // core/weaponRules:lethal
  limited: 'number', // core/weaponRules:limited
  piercing: 'number', // core/weaponRules:piercing
  'piercing-crits': 'number', // core/weaponRules:piercing-crits
  punishing: 'none', // core/weaponRules:punishing
  range: 'distance', // core/weaponRules:range
  relentless: 'none', // core/weaponRules:relentless
  rending: 'none', // core/weaponRules:rending
  saturate: 'none', // core/weaponRules:saturate
  seek: 'none', // core/weaponRules:seek
  'seek-light': 'none', // core/weaponRules:seek-light
  severe: 'none', // core/weaponRules:severe
  shock: 'none', // core/weaponRules:shock
  silent: 'none', // core/weaponRules:silent
  stun: 'none', // core/weaponRules:stun
  torrent: 'distance', // core/weaponRules:torrent
});

const PACK_PARAM_KIND = {
  number: 'number',
  distance: 'distance',
  threshold: 'threshold',
  'moveAction-optional': 'moveAction-optional',
};

/**
 * Build a {id: paramKind} map from pack `weaponRules` entities (so imported packs can add rules).
 * Entities with `param: "number"` + `optionalDistance: true` become 'number-distance'.
 */
export function knownRulesFromPack(entities = []) {
  const out = { ...CORE_WEAPON_RULES };
  for (const e of entities) {
    if (!e || typeof e.id !== 'string' || e.retired) continue;
    let kind = e.param ? PACK_PARAM_KIND[e.param] || 'raw' : 'none';
    if (kind === 'number' && e.optionalDistance) kind = 'number-distance';
    out[e.id] = kind;
  }
  return out;
}

/** Rule id → pack reference id used in comments/UI links. */
export function weaponRuleRef(id) {
  return `core/weaponRules:${id}`;
}

function parseNum(raw, { allowPlus = false, allowInch = false } = {}) {
  let s = String(raw).trim();
  if (allowPlus && s.endsWith('+')) s = s.slice(0, -1);
  if (allowInch && (s.endsWith('"') || s.endsWith('″'))) s = s.slice(0, -1);
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/**
 * Parse one token.
 * @returns {{ ok: true, rule: ParsedRule } | { ok: false, error: string, token: any }}
 * ParsedRule: { id, token, x?, distance?, only?, custom?: true, raw?: string }
 */
export function parseWeaponRule(token, known = CORE_WEAPON_RULES) {
  if (typeof token !== 'string' || !token.trim()) return { ok: false, token, error: 'empty-token' };
  const t = token.trim();
  if (t.startsWith('*')) {
    const body = t.slice(1);
    const i = body.indexOf(':');
    const id = (i < 0 ? body : body.slice(0, i)).trim();
    if (!id) return { ok: false, token, error: 'empty-custom-id' };
    const rule = { id, token: t, custom: true };
    if (i >= 0) rule.raw = body.slice(i + 1);
    return { ok: true, rule };
  }
  const i = t.indexOf(':');
  const id = (i < 0 ? t : t.slice(0, i)).trim().toLowerCase();
  const param = i < 0 ? null : t.slice(i + 1).trim();
  const kind = known[id];
  if (!kind) return { ok: false, token, error: 'unknown-rule', id };
  const rule = { id, token: t };
  switch (kind) {
    case 'none':
      if (param != null && param !== '') return { ok: false, token, id, error: 'unexpected-param' };
      break;
    case 'number':
    case 'threshold':
    case 'distance': {
      if (param == null || param === '') return { ok: false, token, id, error: 'missing-param' };
      const x = parseNum(param, { allowPlus: kind === 'threshold', allowInch: kind === 'distance' });
      if (x == null || x <= 0) return { ok: false, token, id, error: 'bad-param' };
      if (kind === 'threshold' && (!Number.isInteger(x) || x < 2 || x > 6)) return { ok: false, token, id, error: 'bad-param' };
      if (kind === 'number' && !Number.isInteger(x)) return { ok: false, token, id, error: 'bad-param' };
      rule.x = x;
      break;
    }
    case 'number-distance': {
      if (param == null || param === '') return { ok: false, token, id, error: 'missing-param' };
      const [n, d] = param.split('@');
      const x = parseNum(n);
      if (x == null || !Number.isInteger(x) || x <= 0) return { ok: false, token, id, error: 'bad-param' };
      rule.x = x;
      if (d != null) {
        const dist = parseNum(d, { allowInch: true });
        if (dist == null || dist <= 0) return { ok: false, token, id, error: 'bad-param' };
        rule.distance = dist;
      }
      break;
    }
    case 'moveAction-optional':
      if (param != null && param !== '') {
        if (!/^[a-z][a-z-]*$/.test(param)) return { ok: false, token, id, error: 'bad-param' };
        rule.only = param;
      }
      break;
    default:
      if (param != null) rule.raw = param;
  }
  return { ok: true, rule };
}

/**
 * Parse a list of tokens.
 * @param {string[]} tokens
 * @param {{known?: Record<string,string>}} [opts]
 * @returns {{ rules: ParsedRule[], errors: {token, error, id?}[] }}
 */
export function parseWeaponRules(tokens = [], { known = CORE_WEAPON_RULES } = {}) {
  const rules = [];
  const errors = [];
  for (const tok of tokens || []) {
    const r = parseWeaponRule(tok, known);
    if (r.ok) rules.push(r.rule);
    else errors.push({ token: r.token, error: r.error, ...(r.id ? { id: r.id } : {}) });
  }
  return { rules, errors };
}

/** Validation only: list of errors (empty = valid). */
export function validateWeaponRules(tokens, opts) {
  if (!Array.isArray(tokens)) return [{ token: tokens, error: 'not-an-array' }];
  return parseWeaponRules(tokens, opts).errors;
}

/**
 * Summarise parsed rules into the flat profile the resolvers read.
 * Duplicates: "a weapon gains nothing from the same rule twice, unless it has an x; then you pick which x"
 * (core-rules.md §6 General). We pick the best x automatically (highest number / distance, lowest Lethal threshold,
 * for Devastating the highest x, ties prefer the one with a distance; Heavy: first instance). Several Accurate instances = Accurate 2
 * (core/weaponRules:accurate multipleInstances: an option, so a single higher x such as Accurate 3 is kept).
 * @param {ParsedRule[]|string[]} rulesOrTokens
 */
export function weaponProfile(rulesOrTokens = []) {
  const rules = rulesOrTokens.length && typeof rulesOrTokens[0] === 'string'
    ? parseWeaponRules(rulesOrTokens).rules
    : rulesOrTokens;
  const p = {
    accurate: 0, balanced: false, blast: null, brutal: false, ceaseless: false, devastating: null, heavy: null,
    hot: false, lethal: null, limited: null, piercing: 0, piercingCrits: 0, punishing: false, range: null,
    relentless: false, rending: false, saturate: false, seek: false, seekLight: false, severe: false, shock: false,
    silent: false, stun: false, torrent: null, custom: [],
  };
  let accurateInstances = 0;
  for (const r of rules) {
    if (r.custom) { p.custom.push(r); continue; }
    switch (r.id) {
      case 'accurate':
        // Several instances: "you CAN treat it as one instance of Accurate 2 instead" (official Lite rules, weapon
        // rules) – an option, so it never lowers a single higher x.
        accurateInstances++;
        p.accurate = Math.max(p.accurate, r.x, accurateInstances > 1 ? 2 : 0);
        break;
      case 'lethal': p.lethal = p.lethal == null ? r.x : Math.min(p.lethal, r.x); break;
      case 'piercing': p.piercing = Math.max(p.piercing, r.x); break;
      case 'piercing-crits': p.piercingCrits = Math.max(p.piercingCrits, r.x); break;
      case 'devastating': {
        const cur = p.devastating;
        if (!cur || r.x > cur.x || (r.x === cur.x && r.distance && !cur.distance)) {
          p.devastating = { x: r.x, distance: r.distance ?? null };
        }
        break;
      }
      case 'blast': p.blast = Math.max(p.blast ?? 0, r.x); break;
      case 'torrent': p.torrent = Math.max(p.torrent ?? 0, r.x); break;
      case 'range': p.range = Math.max(p.range ?? 0, r.x); break;
      case 'limited': p.limited = Math.max(p.limited ?? 0, r.x); break;
      case 'heavy':
        // Heavy (x only) allows that one move; duplicates are not expected, first instance wins.
        if (!p.heavy) p.heavy = { only: r.only ?? null };
        break;
      case 'seek-light': p.seekLight = true; break;
      default:
        if (r.id in p && typeof p[r.id] === 'boolean') p[r.id] = true;
    }
  }
  return p;
}
