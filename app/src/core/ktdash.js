// KTDash → ktpack adapter (decision D5: user-triggered import only; nothing from KTDash is shipped or committed).
//
// Accepts both KTDash shapes (docs/research/data-sources.md §1):
//   - seed:   vjosset/ktdash-v4-public prisma/seed-data.json, flat tables linked by ids
//             { factions, killteams, optypes, weapons, weaponprofiles, abilities, options, ploys, equipments, … }
//   - nested: killteamjson kt24_v4.json or ktdash.app/api/killteams?full=Y, an array of teams with
//             opTypes[].weapons[].profiles[], opTypes[].abilities[], ploys[], equipments[] (one team object also works)
// and converts them into a ktpack (docs/DATA_FORMAT.md "Kill team pack"). Texts are copied as-is into the user's
// local pack (HTML stripped, markdown kept). User data such as rosters, spotlightRosters and user names is dropped.

import { normalizeKtdashWeaponRule, splitKtdashWr, ruleSlug } from './ktdash-rules.js';

export const KTDASH_SEED_URL = 'https://raw.githubusercontent.com/vjosset/ktdash-v4-public/main/prisma/seed-data.json';
export const KTDASH_SITE_URL = 'https://ktdash.app';
export const KTDASH_CREDIT = 'Daten: KTDash (ktdash.app), Regeln © Games Workshop';
export const KTDASH_PACK_ID = 'ktdash';

/** Approved Ops archetype ids (approved-ops-2026 collections.archetypes). */
const ARCHETYPES = new Set(['infiltration', 'recon', 'security', 'seek-and-destroy']);

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);

/** @returns {boolean} true if `json` looks like KTDash data (seed-data.json or the nested kt24/full shape) */
export function isKtdashData(json) {
  return detectShape(json) != null;
}

/** @returns {'seed'|'nested'|null} */
export function detectShape(json) {
  if (isObj(json) && Array.isArray(json.optypes) && Array.isArray(json.weaponprofiles)) return 'seed';
  if (Array.isArray(json) && json.length && json.every((t) => isObj(t) && Array.isArray(t.opTypes))) return 'nested';
  if (isObj(json) && typeof json.killteamId === 'string' && Array.isArray(json.opTypes)) return 'nested';
  return null;
}

/** Plain text/markdown from KTDash text: CRLF/CR → LF, HTML tags removed (list/paragraph tags become markdown). */
export function cleanText(s) {
  if (s == null) return '';
  let t = String(s).replace(/\r\n?/g, '\n');
  if (/<\/?[a-z][^>]*>/i.test(t)) {
    t = t
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '\n- ')
      .replace(/<\/(p|div|ul|ol|h\d)>/gi, '\n')
      .replace(/<(b|strong)>(.*?)<\/\1>/gis, '**$2**')
      .replace(/<\/?[a-z][^>]*>/gi, '')
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
  }
  return t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const bySeq = (a, b) => (a.seq ?? 0) - (b.seq ?? 0);

function groupBy(list, key) {
  const m = new Map();
  for (const x of list || []) {
    const k = x?.[key];
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

/** seed tables → the nested team shape (same field names KTDash uses in kt24_v4). */
function seedToNested(seed) {
  const opsByTeam = groupBy(seed.optypes, 'killteamId');
  const wepsByOp = groupBy(seed.weapons, 'opTypeId');
  const profsByWep = groupBy(seed.weaponprofiles, 'wepId');
  const absByOp = groupBy(seed.abilities, 'opTypeId');
  const optsByOp = groupBy(seed.options, 'opTypeId');
  const ploysByTeam = groupBy(seed.ploys, 'killteamId');
  const eqByTeam = groupBy(seed.equipments, 'killteamId');
  return (seed.killteams || []).map((kt) => ({
    ...kt,
    opTypes: (opsByTeam.get(kt.killteamId) || []).map((op) => ({
      ...op,
      weapons: (wepsByOp.get(op.opTypeId) || []).map((w) => ({ ...w, profiles: profsByWep.get(w.wepId) || [] })),
      abilities: absByOp.get(op.opTypeId) || [],
      options: optsByOp.get(op.opTypeId) || [],
    })),
    ploys: ploysByTeam.get(kt.killteamId) || [],
    equipments: eqByTeam.get(kt.killteamId) || [],
  }));
}

/** '6"' → 6, '4+' → 4, 3 → 3, '-' / '' / null → null */
export function parseStat(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const m = /^\s*(\d+(?:\.\d+)?)/.exec(String(v ?? ''));
  return m ? Number(m[1]) : null;
}

/** '3/4' → [3, 4]; anything else → null */
export function parseDmg(v) {
  const m = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(String(v ?? ''));
  return m ? [Number(m[1]), Number(m[2])] : null;
}

export function splitKeywords(s) {
  if (Array.isArray(s)) return s.map((k) => String(k).trim()).filter(Boolean);
  return String(s ?? '').split(',').map((k) => k.trim()).filter(Boolean);
}

/** 'Security/Seek And Destroy' → { ids: ['security','seek-and-destroy'], unknown: [] } */
export function mapArchetypes(s) {
  const ids = [];
  const unknown = [];
  for (const part of String(s ?? '').split(/[/,]/).map((p) => p.trim()).filter(Boolean)) {
    const id = ruleSlug(part);
    if (ARCHETYPES.has(id)) { if (!ids.includes(id)) ids.push(id); } else unknown.push(part);
  }
  return { ids, unknown };
}

const normText = (t) => cleanText(t).replace(/\s+/g, ' ').trim();
const isCustomName = (n) => /^\s*\*/.test(String(n ?? ''));

/**
 * Registry of a team's team-specific weapon rules (KTDash abilities named "*Name"). The same name can carry different
 * texts on different operatives (variants); each distinct text gets its own id ("detonate", "detonate-2").
 */
class TeamRules {
  constructor() { this.list = []; this.byKey = new Map(); this.bySlug = new Map(); }
  add({ slug, name, text, source }) {
    const key = `${slug}\u0000${normText(text)}`;
    if (this.byKey.has(key)) return this.byKey.get(key);
    const variants = this.bySlug.get(slug) || [];
    // A placeholder (no text) is replaced by the first real definition.
    const placeholder = variants.find((r) => !r.text);
    if (placeholder && text) {
      placeholder.text = text; placeholder.name = name; if (source) placeholder.source = source;
      this.byKey.set(key, placeholder);
      return placeholder;
    }
    if (!text && variants.length) return variants[0];
    const id = variants.length ? `${slug}-${variants.length + 1}` : slug;
    const rule = { id, name, text };
    if (source) rule.source = source;
    variants.push(rule);
    this.bySlug.set(slug, variants);
    this.byKey.set(key, rule);
    this.list.push(rule);
    return rule;
  }
  first(slug) { return (this.bySlug.get(slug) || [])[0]; }
}

/** Display name of a custom rule from a "*Name" ability name or a WR segment: '*Torrent 0"' → 'Torrent 0"'. */
const customDisplayName = (n) => String(n ?? '').replace(/^\s*\*+|\*+\s*$/g, '').trim();
/** teamRules slug for an ability name: '*Torrent 0"' → 'torrent', '*Bumm!' → 'bumm'. */
function abilityRuleSlug(abilityName) {
  const n = normalizeKtdashWeaponRule(`*${customDisplayName(abilityName)}`);
  return n && n.kind === 'custom' ? n.id : ruleSlug(customDisplayName(abilityName));
}

function convertTeam(kt, ctx) {
  const { diagnostics, factionNames } = ctx;
  const teamId = String(kt.killteamId ?? '');
  const team = {
    id: teamId,
    name: kt.killteamName ?? teamId,
    factionId: kt.factionId ?? null,
    faction: factionNames.get(kt.factionId) ?? kt.factionId ?? '',
    archetypes: [],
    description: cleanText(kt.description),
    composition: cleanText(kt.composition),
    factionRules: [],
    operatives: [],
    ploys: { strategy: [], firefight: [] },
    equipment: [],
    teamRules: [],
  };
  if (kt.isHomebrew || kt.factionId === 'HBR') team.homebrew = true;

  const arch = mapArchetypes(kt.archetypes);
  team.archetypes = arch.ids;
  for (const raw of arch.unknown) diagnostics.skipped.push({ kind: 'archetype', team: teamId, raw });

  const ops = [...(kt.opTypes || [])].sort(bySeq);
  const rules = new TeamRules();

  // 1. Team-specific weapon rules defined by "*Name" abilities, per operative (variants by text).
  const opRule = new Map(); // `${opTypeId}\u0000${slug}` → rule
  for (const op of ops) {
    for (const a of op.abilities || []) {
      if (!isCustomName(a.abilityName)) continue;
      const slug = abilityRuleSlug(a.abilityName);
      const rule = rules.add({ slug, name: customDisplayName(a.abilityName), text: cleanText(a.description) });
      opRule.set(`${op.opTypeId}\u0000${slug}`, rule);
    }
  }

  // 2. Faction rules: copied onto every operative by KTDash; dedupe by name + text. If one name has different texts
  //    on different operatives, each variant lists the operatives it belongs to.
  const frByName = new Map();
  for (const op of ops) {
    for (const a of op.abilities || []) {
      if (!a.isFactionRule || isCustomName(a.abilityName)) continue;
      const text = cleanText(a.description);
      const variants = frByName.get(a.abilityName) || [];
      let v = variants.find((x) => normText(x.rule.text) === normText(text));
      if (!v) {
        const rule = { id: a.abilityId, name: a.abilityName, text };
        if (a.AP != null) rule.ap = Number(a.AP);
        v = { rule, ops: [] };
        variants.push(v);
        frByName.set(a.abilityName, variants);
        team.factionRules.push(rule);
      }
      v.ops.push(op.opTypeId);
    }
  }
  for (const variants of frByName.values()) {
    if (variants.length > 1) for (const v of variants) v.rule.operatives = v.ops;
  }

  // 3. Operatives.
  for (const op of ops) team.operatives.push(convertOperative(op, { teamId, rules, opRule, diagnostics }));

  // 4. Ploys: S = strategy; F (seed) or T (kt24_v4) = firefight. KTDash has no CP field; KT24 ploys cost 1CP
  //    unless their own text says otherwise, so cp: 1 is set and the text keeps any exception.
  for (const p of [...(kt.ploys || [])].sort(bySeq)) {
    const type = String(p.ployType ?? '').toUpperCase();
    const ploy = { id: p.ployId, name: p.ployName, cp: 1, text: cleanText(p.description) };
    if (type === 'S') team.ploys.strategy.push(ploy);
    else if (type === 'F' || type === 'T') team.ploys.firefight.push(ploy);
    else diagnostics.skipped.push({ kind: 'ploy', team: teamId, id: p.ployId, reason: `unknown ployType "${p.ployType}"` });
  }

  // 5. Faction equipment only; universal equipment (UNIVERSAL-*) is already in the core pack.
  for (const e of [...(kt.equipments || [])].sort(bySeq)) {
    if (String(e.eqId ?? '').startsWith('UNIVERSAL-')) { diagnostics.universalEquipmentSkipped++; continue; }
    const eq = { id: e.eqId, name: e.eqName, text: cleanText(e.description) };
    if (e.effects) eq.effects = String(e.effects);
    team.equipment.push(eq);
  }

  team.teamRules = rules.list;
  for (const r of rules.list) if (!r.text) diagnostics.undefinedTeamRules.push({ team: teamId, id: r.id, name: r.name });
  return team;
}

function convertOperative(op, { teamId, rules, opRule, diagnostics }) {
  const out = {
    id: op.opTypeId,
    name: op.opTypeName,
    apl: parseStat(op.APL),
    move: parseStat(op.MOVE),
    save: parseStat(op.SAVE),
    wounds: parseStat(op.WOUNDS),
    keywords: splitKeywords(op.keywords),
    base: parseStat(op.basesize),
    weapons: [],
    abilities: [],
    actions: [],
  };
  for (const k of ['apl', 'move', 'save', 'wounds']) {
    if (out[k] == null) diagnostics.warnings.push({ kind: 'stat', team: teamId, id: op.opTypeId, field: k, raw: op[k.toUpperCase()] ?? null });
  }

  const resolveRule = (n) => {
    // Prefer the operative's own "*Name" definition, then the team's first one, else a placeholder.
    const own = opRule.get(`${op.opTypeId}\u0000${n.id}`);
    const rule = own || rules.first(n.id) || rules.add({ slug: n.id, name: customDisplayName(n.name), text: '' });
    return rule.id === n.id ? n.token : n.token.replace(/^\*[^:]+/, `*${rule.id}`);
  };

  for (const w of [...(op.weapons || [])].sort(bySeq)) {
    const profiles = [...(w.profiles || [])].sort(bySeq);
    const statless = profiles.length > 0 && profiles.every((p) => parseStat(p.ATK) == null && parseDmg(p.DMG) == null);
    if (statless) {
      // A stat-less "weapon" that only carries an inline rule ("Name: …") is an ability of the operative.
      const text = profiles.map((p) => cleanText(p.WR)).filter(Boolean).join('\n\n');
      out.abilities.push({ id: w.wepId, name: w.wepName, text });
      diagnostics.skipped.push({ kind: 'weapon', team: teamId, id: w.wepId, reason: 'no stats; kept as ability' });
      continue;
    }
    const type = w.wepType === 'M' ? 'M' : 'R';
    const weapon = { id: w.wepId, name: w.wepName, type, default: !!w.isDefault, profiles: [] };
    if (w.wepType === 'E') weapon.fromEquipment = true;
    else if (w.wepType !== 'R' && w.wepType !== 'M') diagnostics.warnings.push({ kind: 'weaponType', team: teamId, id: w.wepId, raw: w.wepType ?? null });
    for (const p of profiles) {
      const prof = { name: p.profileName ?? '', atk: parseStat(p.ATK), hit: parseStat(p.HIT), dmg: parseDmg(p.DMG), wr: [] };
      for (const k of ['atk', 'hit', 'dmg']) {
        if (prof[k] == null) diagnostics.warnings.push({ kind: 'stat', team: teamId, id: p.wepprofileId ?? w.wepId, field: k, raw: p[k.toUpperCase()] ?? null });
      }
      const { parts, inline } = splitKtdashWr(p.WR);
      for (const seg of parts) {
        const n = normalizeKtdashWeaponRule(seg);
        if (!n) continue;
        let token = n.token;
        if (n.kind === 'custom') token = resolveRule(n);
        else if (n.kind === 'unknown') {
          diagnostics.unknownWeaponRules.push({ raw: seg, team: teamId, weapon: w.wepId });
          token = resolveRule({ ...n, kind: 'custom' });
        }
        if (!prof.wr.includes(token)) prof.wr.push(token);
      }
      for (const def of inline) {
        const rule = rules.add({ slug: ruleSlug(def.name), name: def.name, text: cleanText(def.text) });
        const token = `*${rule.id}`;
        if (!prof.wr.includes(token)) prof.wr.push(token);
      }
      weapon.profiles.push(prof);
    }
    out.weapons.push(weapon);
  }

  for (const a of op.abilities || []) {
    if (isCustomName(a.abilityName)) continue; // → teamRules
    const text = cleanText(a.description);
    if (a.AP != null) {
      const act = { id: a.abilityId, name: a.abilityName, ap: Number(a.AP), text };
      if (a.isFactionRule) act.factionRule = true;
      out.actions.push(act);
    } else if (!a.isFactionRule) {
      out.abilities.push({ id: a.abilityId, name: a.abilityName, text });
    }
  }

  const options = [...(op.options || [])].sort(bySeq).map((o) => {
    const opt = { id: o.optionId, name: o.optionName, text: cleanText(o.description) };
    if (o.effects) opt.effects = String(o.effects);
    return opt;
  });
  if (options.length) out.options = options;
  return out;
}

/**
 * Convert KTDash data into a ktpack. Pure: no I/O, and the clock only as a fallback when `fetchedAt` is missing.
 * @param {object|object[]} json seed-data.json object or the nested team array (or one nested team)
 * @param {{ fetchedAt?: string, sourceUrl?: string }} [opts]
 * @returns {object} ktpack with an extra `diagnostics` field:
 *   { unknownWeaponRules: [{raw, team, weapon}], skipped: [{kind, team, id?|raw?, reason?}],
 *     warnings: [{kind, team, id, field?, raw}], undefinedTeamRules: [{team, id, name}],
 *     universalEquipmentSkipped: n, shape: 'seed'|'nested', counts: {teams, operatives, weapons, profiles, ploys, equipment} }
 */
export function ktdashToKtpack(json, { fetchedAt, sourceUrl } = {}) {
  const shape = detectShape(json);
  if (!shape) {
    const e = new Error('not KTDash data');
    e.code = 'ktdash-shape';
    throw e;
  }
  const diagnostics = {
    shape, unknownWeaponRules: [], skipped: [], warnings: [], undefinedTeamRules: [], universalEquipmentSkipped: 0, counts: null,
  };
  const factionNames = new Map((shape === 'seed' ? json.factions || [] : []).map((f) => [f.factionId, f.factionName]));
  const nested = shape === 'seed' ? seedToNested(json) : (Array.isArray(json) ? json : [json]);

  const teams = [];
  for (const kt of [...nested].sort(bySeq)) {
    if (kt.isPublished === false) { diagnostics.skipped.push({ kind: 'team', team: kt.killteamId, reason: 'unpublished' }); continue; }
    teams.push(convertTeam(kt, { diagnostics, factionNames }));
  }

  const counts = { teams: teams.length, operatives: 0, weapons: 0, profiles: 0, ploys: 0, equipment: 0 };
  for (const t of teams) {
    counts.operatives += t.operatives.length;
    counts.ploys += t.ploys.strategy.length + t.ploys.firefight.length;
    counts.equipment += t.equipment.length;
    for (const o of t.operatives) { counts.weapons += o.weapons.length; for (const w of o.weapons) counts.profiles += w.profiles.length; }
  }
  diagnostics.counts = counts;

  const updated = fetchedAt || new Date().toISOString();
  return {
    format: 'ktpack',
    formatVersion: 1,
    id: KTDASH_PACK_ID,
    name: 'KTDash',
    updated,
    source: {
      name: 'KTDash',
      url: sourceUrl || (shape === 'seed' ? KTDASH_SEED_URL : KTDASH_SITE_URL),
      credit: KTDASH_CREDIT,
    },
    teams,
    diagnostics,
  };
}

function fetchError(code, message, extra = {}) {
  const e = new Error(message);
  e.code = code;
  Object.assign(e, extra);
  return e;
}

/**
 * User-triggered fetch of the KTDash seed data (raw.githubusercontent.com sends Access-Control-Allow-Origin: *).
 * Errors carry `.code`: 'network' (fetch threw), 'http' (non-2xx, `.status` set), 'parse' (not JSON),
 * 'shape' (JSON but not KTDash data).
 * @returns {Promise<object>} raw KTDash JSON
 */
export async function fetchKtdashSeed(fetchImpl = globalThis.fetch) {
  let res;
  try {
    res = await fetchImpl(KTDASH_SEED_URL, { cache: 'no-cache' });
  } catch (cause) {
    throw fetchError('network', `KTDash fetch failed: ${cause?.message ?? cause}`, { cause });
  }
  if (!res || !res.ok) {
    const status = res?.status ?? 0;
    throw fetchError('http', `KTDash fetch failed: HTTP ${status}`, { status });
  }
  let json;
  try {
    json = JSON.parse(await res.text());
  } catch (cause) {
    throw fetchError('parse', 'KTDash data is not valid JSON', { cause });
  }
  if (!isKtdashData(json)) throw fetchError('shape', 'KTDash data has an unexpected shape');
  return json;
}
