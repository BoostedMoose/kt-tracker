// Kill team rosters in the `ktpack` format (docs/DATA_FORMAT.md, "Kill team pack"): validation, normalization
// and on-device storage. User data only (decision D5): nothing here ships or fetches faction data.
//
//   validateKtpack(json, opts?)      pure → { errors: [{code, path, …}], warnings: [{code, path, …}] }
//   normalizeKtpack(json)            pure → ktpack with defaults filled (ids, numbers, arrays)
//   validateTeam(team, opts?)        pure → same shape, paths relative to the team ("operatives[0].apl")
//   listTeams() / getTeam(id) / getTeamRecord(id) / saveTeam(team, {packId}) / deleteTeam(id) / restoreTeam(record)
//   importKtpack(json, opts?)        → { ok, packId, added, replaced, removed, errors, warnings }; same pack id = replace
//   exportKtpack(teamIds, {now}?)    → ktpack JSON object (for download)
//   newTeam/newOperative/newWeapon/newProfile, duplicateOperative, moveItem: pure editor helpers
//
// opts: { archetypes?: string[] (known archetype ids; omitted = no check), knownRules?: {id: paramKind} }
// Issue codes map to UI strings roster.err.<code> / roster.warn.<code>. Unknown weapon-rule tokens are a warning and are
// kept verbatim, never dropped.

import { openKv } from './kv.js';
import { clone, isPlainObject } from './util.js';
import { parseWeaponRules, CORE_WEAPON_RULES } from '../engine/weapon-rules.js';

export const KTPACK_FORMAT = 'ktpack';
export const KTPACK_VERSION = 1;
/** Pack id of teams made in the editor. Importing a pack with this id never removes other local teams. */
export const LOCAL_PACK_ID = 'local';
export const OPERATIVE_STATS = ['apl', 'move', 'save', 'wounds'];
export const WEAPON_TYPES = ['R', 'M'];

export const ROSTER_ERROR_CODES = [
  'notObject', 'badFormat', 'unsupportedVersion', 'noTeams', 'teamNotObject', 'teamNameMissing', 'operativeNotObject',
  'operativeNameMissing', 'statMissing', 'statInvalid', 'weaponNotObject', 'weaponNameMissing', 'weaponTypeMissing',
  'noProfiles', 'profileNotObject', 'wrNotArray', 'itemNotObject',
];
export const ROSTER_WARNING_CODES = [
  'packIdMissing', 'packNameMissing', 'teamIdMissing', 'duplicateTeamId', 'duplicateOperativeId', 'duplicateWeaponId',
  'noOperatives', 'noWeapons', 'weaponType', 'wrUnknown', 'wrInvalid', 'wrTeamRuleMissing', 'archetypeUnknown',
  'optionalInvalid', 'itemNameMissing',
];
/** Errors that stop an import completely. Other errors import the team but flag it as incomplete. */
const FATAL = new Set(['notObject', 'badFormat', 'unsupportedVersion', 'noTeams']);

// ---------------------------------------------------------------- small pure helpers

const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

/** Lenient number: 6, "6", '6"', "4+", "2.5" → number; anything else → null. */
export function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim().replace(/[+"″]$/, '').trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

/** "Seek & Destroy" → "seek-and-destroy", "Rostgarde Ä" → "rostgarde-ae". */
export function slugify(s, fallback = 'item') {
  const out = String(s ?? '')
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
  return out || fallback;
}

/** base, base-2, base-3 … not in `taken` (a Set); adds the result to `taken`. */
export function uniqueId(base, taken) {
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  taken.add(id);
  return id;
}

const splitList = (v, sep) => (typeof v === 'string' ? v.split(sep) : arr(v)).map(str).filter(Boolean);

const isInt = (n) => Number.isInteger(n);
/** Sanity ranges for stats (input checks, not rules): returns true if the coerced value is acceptable. */
const STAT_CHECK = {
  apl: (n) => isInt(n) && n >= 1,
  move: (n) => n > 0,
  save: (n) => isInt(n) && n >= 2 && n <= 6,
  wounds: (n) => isInt(n) && n >= 1,
  atk: (n) => isInt(n) && n >= 1,
  hit: (n) => isInt(n) && n >= 2 && n <= 6,
  dmg: (n) => isInt(n) && n >= 0,
  ap: (n) => isInt(n) && n >= 0,
  cp: (n) => isInt(n) && n >= 0,
  base: (n) => n > 0,
  max: (n) => isInt(n) && n >= 1,
};

// ---------------------------------------------------------------- normalize

function normType(v) {
  const s = str(v).toUpperCase();
  if (!s) return '';
  if (s === 'R' || s.startsWith('RANGED') || s.startsWith('FERN')) return 'R';
  if (s === 'M' || s.startsWith('MELEE') || s.startsWith('NAH')) return 'M';
  return s;
}

function normDmg(v) {
  const parts = typeof v === 'string' ? v.split('/') : Array.isArray(v) ? v : [];
  const out = parts.slice(0, 2).map(num);
  while (out.length < 2) out.push(null);
  return out;
}

function normProfile(p) {
  return { ...p, name: str(p.name), atk: num(p.atk), hit: num(p.hit), dmg: normDmg(p.dmg), wr: splitList(p.wr, /,\s*/) };
}

function normWeapon(w, taken) {
  // lenient: a flat weapon (atk/hit/dmg on the weapon) becomes one profile
  const rawProfiles = Array.isArray(w.profiles) ? w.profiles : 'atk' in w || 'hit' in w || 'dmg' in w ? [{ atk: w.atk, hit: w.hit, dmg: w.dmg, wr: w.wr }] : [];
  const out = { ...w, id: uniqueId(str(w.id) || slugify(w.name, 'weapon'), taken), name: str(w.name), type: normType(w.type), profiles: rawProfiles.filter(isPlainObject).map(normProfile) };
  if (out.profiles.length === 0) out.profiles = [newProfile()];
  if (!Array.isArray(w.profiles)) for (const k of ['atk', 'hit', 'dmg', 'wr']) delete out[k];
  return out;
}

function normItems(list, extra) {
  const taken = new Set();
  return arr(list)
    .filter(isPlainObject)
    .map((x) => ({ ...x, id: uniqueId(str(x.id) || slugify(x.name, 'item'), taken), name: str(x.name), text: typeof x.text === 'string' ? x.text : '', ...(extra ? extra(x) : {}) }));
}

function normOperative(o, taken) {
  const out = {
    ...o,
    id: uniqueId(str(o.id) || slugify(o.name, 'operative'), taken),
    name: str(o.name),
    apl: num(o.apl),
    move: num(o.move),
    save: num(o.save),
    wounds: num(o.wounds),
    keywords: splitList(o.keywords, /,\s*/),
    weapons: [],
    abilities: normItems(o.abilities),
    actions: normItems(o.actions, (x) => ({ ap: num(x.ap) })),
    killOpIgnore: o.killOpIgnore === true,
  };
  const wTaken = new Set();
  out.weapons = arr(o.weapons).filter(isPlainObject).map((w) => normWeapon(w, wTaken));
  for (const k of ['base', 'max']) {
    const n = num(o[k]);
    if (n == null) delete out[k];
    else out[k] = n;
  }
  return out;
}

/** Normalize one team. `taken` (Set of team ids) makes the id unique; pass a fresh Set for a single team. */
export function normalizeTeam(t, taken = new Set()) {
  const src = isPlainObject(t) ? clone(t) : {};
  const opTaken = new Set();
  const ploys = isPlainObject(src.ploys) ? src.ploys : {};
  return {
    ...src,
    id: uniqueId(str(src.id) || slugify(src.name, 'team'), taken),
    name: str(src.name),
    faction: str(src.faction),
    archetypes: [...new Set(splitList(src.archetypes, /\s*[/,]\s*/).map((a) => slugify(a, '')).filter(Boolean))],
    composition: typeof src.composition === 'string' ? src.composition : '',
    factionRules: normItems(src.factionRules),
    operatives: arr(src.operatives).filter(isPlainObject).map((o) => normOperative(o, opTaken)),
    ploys: { ...ploys, strategy: normItems(ploys.strategy, (x) => ({ cp: num(x.cp) })), firefight: normItems(ploys.firefight, (x) => ({ cp: num(x.cp) })) },
    equipment: normItems(src.equipment),
    teamRules: normItems(src.teamRules),
  };
}

/**
 * Options a kill team selects for the battle (KTDash operative options, e.g. a tactic or boon chosen at team selection).
 * They sit on the operatives; the same option on several operatives is one entry here.
 * → [{ id, name, group, text, operatives: [opId], all }]   group = the "[TAG]" prefix of the name, all = every operative has it
 */
export function teamOptions(team) {
  const ops = arr(team?.operatives).filter(isPlainObject);
  const by = new Map();
  for (const op of ops) {
    for (const o of arr(op.options).filter(isPlainObject)) {
      const full = str(o.name);
      if (!full) continue;
      const id = slugify(full, 'option');
      let e = by.get(id);
      if (!e) {
        const m = /^\[([^\]]+)\]\s*(.+)$/.exec(full);
        e = { id, name: m ? m[2] : full, group: m ? m[1] : '', text: typeof o.text === 'string' ? o.text : '', operatives: [] };
        by.set(id, e);
      }
      e.operatives.push(op.id);
    }
  }
  return [...by.values()].map((e) => ({ ...e, all: e.operatives.length === ops.length }));
}

export function normalizeKtpack(json) {
  const src = isPlainObject(json) ? clone(json) : {};
  const teams = arr(src.teams).filter(isPlainObject);
  const name = str(src.name) || str(teams[0]?.name) || KTPACK_FORMAT;
  const out = { ...src, format: KTPACK_FORMAT, formatVersion: num(src.formatVersion) ?? KTPACK_VERSION, id: str(src.id) || slugify(name, 'ktpack'), name };
  if (str(src.updated)) out.updated = str(src.updated);
  else delete out.updated;
  if (!isPlainObject(src.source)) delete out.source;
  const taken = new Set();
  out.teams = teams.map((t) => normalizeTeam(t, taken));
  return out;
}

// ---------------------------------------------------------------- validate

/** Find the teamRules entry a "*name" token points to (by id or slugified name, case-insensitive). */
export function findTeamRule(team, tokenOrId) {
  const key = String(tokenOrId || '').replace(/^\*/, '').split(':')[0].trim().toLowerCase();
  if (!key) return null;
  return arr(team?.teamRules).find((r) => isPlainObject(r) && (str(r.id).toLowerCase() === key || slugify(r.name, '') === slugify(key, ''))) || null;
}

function checkStat(issues, path, field, value, { required = true, warnOnly = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) issues.errors.push({ code: 'statMissing', path, field });
    return;
  }
  const n = num(value);
  if (n == null || !STAT_CHECK[field](n)) (warnOnly ? issues.warnings : issues.errors).push({ code: warnOnly ? 'optionalInvalid' : 'statInvalid', path, field, value });
}

function checkItems(issues, list, path, costField) {
  if (list == null) return;
  if (!Array.isArray(list)) return issues.errors.push({ code: 'itemNotObject', path });
  list.forEach((x, i) => {
    const p = `${path}[${i}]`;
    if (!isPlainObject(x)) return issues.errors.push({ code: 'itemNotObject', path: p });
    if (!str(x.name)) issues.warnings.push({ code: 'itemNameMissing', path: p });
    if (costField) checkStat(issues, `${p}.${costField}`, costField, x[costField], { required: false });
  });
}

function checkWeaponRules(issues, tokens, path, team, known) {
  if (tokens == null) return;
  const list = typeof tokens === 'string' ? splitList(tokens, /,\s*/) : tokens;
  if (!Array.isArray(list)) return issues.errors.push({ code: 'wrNotArray', path });
  const { rules, errors } = parseWeaponRules(list, { known });
  for (const e of errors) {
    const i = list.indexOf(e.token);
    issues.warnings.push({ code: e.error === 'unknown-rule' ? 'wrUnknown' : 'wrInvalid', path: `${path}[${i}]`, token: String(e.token), reason: e.error });
  }
  for (const r of rules) if (r.custom && !findTeamRule(team, r.id)) issues.warnings.push({ code: 'wrTeamRuleMissing', path: `${path}[${list.indexOf(r.token)}]`, token: r.token });
}

/**
 * Validate one team (raw or normalized). Paths are relative to the team unless `prefix` is given.
 * @returns {{errors: object[], warnings: object[]}}
 */
export function validateTeam(team, { archetypes, knownRules = CORE_WEAPON_RULES, prefix = '' } = {}, issues = { errors: [], warnings: [] }) {
  const at = (p) => (prefix ? `${prefix}.${p}` : p);
  if (!isPlainObject(team)) {
    issues.errors.push({ code: 'teamNotObject', path: prefix });
    return issues;
  }
  if (!str(team.name)) issues.errors.push({ code: 'teamNameMissing', path: at('name') });
  if (!str(team.id)) issues.warnings.push({ code: 'teamIdMissing', path: at('id') });
  if (Array.isArray(archetypes)) {
    const known = new Set(archetypes);
    splitList(team.archetypes, /\s*[/,]\s*/).forEach((a, i) => {
      if (!known.has(slugify(a, ''))) issues.warnings.push({ code: 'archetypeUnknown', path: at(`archetypes[${i}]`), value: a });
    });
  }
  const ops = Array.isArray(team.operatives) ? team.operatives : [];
  if (!ops.length) issues.warnings.push({ code: 'noOperatives', path: at('operatives') });
  const opIds = new Set();
  ops.forEach((o, i) => {
    const op = at(`operatives[${i}]`);
    if (!isPlainObject(o)) return issues.errors.push({ code: 'operativeNotObject', path: op });
    const id = str(o.id);
    if (id && opIds.has(id)) issues.warnings.push({ code: 'duplicateOperativeId', path: `${op}.id`, value: id });
    if (id) opIds.add(id);
    if (!str(o.name)) issues.errors.push({ code: 'operativeNameMissing', path: `${op}.name` });
    for (const s of OPERATIVE_STATS) checkStat(issues, `${op}.${s}`, s, o[s]);
    for (const s of ['base', 'max']) checkStat(issues, `${op}.${s}`, s, o[s], { required: false, warnOnly: true });
    const weapons = Array.isArray(o.weapons) ? o.weapons : [];
    if (!weapons.length) issues.warnings.push({ code: 'noWeapons', path: `${op}.weapons` });
    const wIds = new Set();
    weapons.forEach((w, j) => {
      const wp = `${op}.weapons[${j}]`;
      if (!isPlainObject(w)) return issues.errors.push({ code: 'weaponNotObject', path: wp });
      const wid = str(w.id);
      if (wid && wIds.has(wid)) issues.warnings.push({ code: 'duplicateWeaponId', path: `${wp}.id`, value: wid });
      if (wid) wIds.add(wid);
      if (!str(w.name)) issues.errors.push({ code: 'weaponNameMissing', path: `${wp}.name` });
      const type = normType(w.type);
      if (!type) issues.errors.push({ code: 'weaponTypeMissing', path: `${wp}.type` });
      else if (!WEAPON_TYPES.includes(type)) issues.warnings.push({ code: 'weaponType', path: `${wp}.type`, value: str(w.type) });
      const flat = !Array.isArray(w.profiles) && ('atk' in w || 'hit' in w || 'dmg' in w);
      const profiles = flat ? [w] : Array.isArray(w.profiles) ? w.profiles : [];
      if (!profiles.length) issues.errors.push({ code: 'noProfiles', path: `${wp}.profiles` });
      profiles.forEach((p, k) => {
        const pp = flat ? wp : `${wp}.profiles[${k}]`;
        if (!isPlainObject(p)) return issues.errors.push({ code: 'profileNotObject', path: pp });
        checkStat(issues, `${pp}.atk`, 'atk', p.atk);
        checkStat(issues, `${pp}.hit`, 'hit', p.hit);
        const dmg = normDmg(p.dmg);
        if (p.dmg == null || dmg.every((d) => d == null)) issues.errors.push({ code: 'statMissing', path: `${pp}.dmg`, field: 'dmg' });
        else dmg.forEach((d, n) => checkStat(issues, `${pp}.dmg[${n}]`, 'dmg', d));
        checkWeaponRules(issues, p.wr, `${pp}.wr`, team, knownRules);
      });
    });
    checkItems(issues, o.abilities, `${op}.abilities`);
    checkItems(issues, o.actions, `${op}.actions`, 'ap');
  });
  checkItems(issues, team.factionRules, at('factionRules'));
  if (isPlainObject(team.ploys)) {
    checkItems(issues, team.ploys.strategy, at('ploys.strategy'), 'cp');
    checkItems(issues, team.ploys.firefight, at('ploys.firefight'), 'cp');
  }
  checkItems(issues, team.equipment, at('equipment'));
  checkItems(issues, team.teamRules, at('teamRules'));
  return issues;
}

export function validateKtpack(json, opts = {}) {
  const issues = { errors: [], warnings: [] };
  if (!isPlainObject(json)) {
    issues.errors.push({ code: 'notObject', path: '' });
    return issues;
  }
  if (json.format !== KTPACK_FORMAT) issues.errors.push({ code: 'badFormat', path: 'format', value: json.format ?? null });
  const v = json.formatVersion == null ? KTPACK_VERSION : num(json.formatVersion);
  if (v == null || v > KTPACK_VERSION || v < 1) issues.errors.push({ code: 'unsupportedVersion', path: 'formatVersion', value: json.formatVersion });
  if (!str(json.id)) issues.warnings.push({ code: 'packIdMissing', path: 'id' });
  if (!str(json.name)) issues.warnings.push({ code: 'packNameMissing', path: 'name' });
  if (!Array.isArray(json.teams) || json.teams.length === 0) {
    issues.errors.push({ code: 'noTeams', path: 'teams' });
    return issues;
  }
  const ids = new Set();
  json.teams.forEach((t, i) => {
    const id = isPlainObject(t) ? str(t.id) : '';
    if (id && ids.has(id)) issues.warnings.push({ code: 'duplicateTeamId', path: `teams[${i}].id`, value: id });
    if (id) ids.add(id);
    validateTeam(t, { ...opts, prefix: `teams[${i}]` }, issues);
  });
  return issues;
}

/** True if any issue would stop an import. */
export const hasFatal = (issues) => (issues?.errors || []).some((e) => FATAL.has(e.code));

// ---------------------------------------------------------------- pure editor helpers

export function newTeam({ name = '' } = {}) {
  return { id: '', name, faction: '', archetypes: [], composition: '', factionRules: [], operatives: [], ploys: { strategy: [], firefight: [] }, equipment: [], teamRules: [] };
}

export function newProfile() {
  return { name: '', atk: null, hit: null, dmg: [null, null], wr: [] };
}

export function newOperative(team, { name = '' } = {}) {
  const taken = new Set(arr(team?.operatives).map((o) => o.id));
  return { id: uniqueId(slugify(name, 'operative'), taken), name, apl: null, move: null, save: null, wounds: null, keywords: [], weapons: [], abilities: [], actions: [], killOpIgnore: false };
}

export function newWeapon(op, { type = 'R', name = '' } = {}) {
  const taken = new Set(arr(op?.weapons).map((w) => w.id));
  return { id: uniqueId(slugify(name, type === 'M' ? 'melee' : 'ranged'), taken), name, type, profiles: [newProfile()] };
}

/** id for a new ability/action/rule item in `list`. */
export function newItemId(list, base = 'item') {
  return uniqueId(base, new Set(arr(list).map((x) => x?.id)));
}

/** Copy of `team` with a duplicate of operative `opId` inserted after it. → { team, op } (op = the copy) */
export function duplicateOperative(team, opId, { nameSuffix = '' } = {}) {
  const next = clone(team);
  const i = next.operatives.findIndex((o) => o.id === opId);
  if (i < 0) return { team: next, op: null };
  const copy = clone(next.operatives[i]);
  copy.id = uniqueId(`${next.operatives[i].id}-copy`, new Set(next.operatives.map((o) => o.id)));
  copy.name = `${copy.name}${nameSuffix}`;
  next.operatives.splice(i + 1, 0, copy);
  return { team: next, op: copy };
}

/** New array with the item at `from` moved to `to` (clamped). */
export function moveItem(list, from, to) {
  const out = [...list];
  if (from < 0 || from >= out.length) return out;
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x);
  return out;
}

// ---------------------------------------------------------------- storage (IndexedDB "teams" store)
// Record per team: { id, packId, pack: { id, name, updated?, source? }, savedAt, team }

let kv = null;
const db = () => (kv ||= openKv('teams'));
/** Swap the storage backend (tests: memoryKv() from kv.js). */
export function useRosterStorage(customKv) {
  kv = customKv;
}

const packMeta = (p) => {
  const m = { id: p.id, name: p.name || '' };
  if (p.updated) m.updated = p.updated;
  if (isPlainObject(p.source)) m.source = clone(p.source);
  return m;
};

function summary(rec) {
  const t = rec.team || {};
  const issues = validateTeam(t);
  return {
    id: rec.id,
    name: t.name || rec.id,
    faction: t.faction || '',
    archetypes: arr(t.archetypes),
    operativeCount: arr(t.operatives).length,
    packId: rec.packId,
    packName: rec.pack?.name || '',
    credit: rec.pack?.source?.credit || '',
    sourceName: rec.pack?.source?.name || '',
    updated: rec.savedAt || rec.pack?.updated || null,
    errorCount: issues.errors.length,
    warningCount: issues.warnings.length,
  };
}

export async function listTeams() {
  const all = (await db().all()).filter((r) => r && r.id && r.team);
  return all.map(summary).sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }));
}

export async function getTeamRecord(teamId) {
  if (!teamId) return null;
  return (await db().get(teamId)) || null;
}

export async function getTeam(teamId) {
  return (await getTeamRecord(teamId))?.team || null;
}

/**
 * Create or update one team. A team without id (or with an unknown id) is created; ids stay unique.
 * packId: defaults to the existing record's pack, else 'local'. Saved even when incomplete.
 * @returns {Promise<{team, errors, warnings}>}
 */
export async function saveTeam(team, { packId } = {}) {
  if (!isPlainObject(team)) throw new TypeError('team must be an object');
  const store = db();
  const keys = new Set(await store.keys());
  const existing = str(team.id) && keys.has(str(team.id)) ? await store.get(str(team.id)) : null;
  if (existing) keys.delete(existing.id);
  const norm = normalizeTeam(team, keys);
  const pid = packId || existing?.packId || LOCAL_PACK_ID;
  const pack = existing && existing.packId === pid ? existing.pack : { id: pid, name: '' };
  await store.set(norm.id, { id: norm.id, packId: pid, pack, savedAt: new Date().toISOString(), team: norm });
  return { team: norm, ...validateTeam(norm) };
}

/** Delete a team. Returns the removed record (pass it to restoreTeam() for undo) or null. */
export async function deleteTeam(teamId) {
  const rec = await getTeamRecord(teamId);
  if (rec) await db().del(teamId);
  return rec;
}

/** Put back a record returned by deleteTeam(). */
export async function restoreTeam(record) {
  if (!isPlainObject(record) || !record.id || !record.team) throw new TypeError('invalid team record');
  await db().set(record.id, record);
}

/**
 * Import a ktpack. Fatal errors (not a ktpack, no teams, newer format) import nothing. Otherwise every team is stored,
 * incomplete ones too (they are flagged in the list). Re-importing the same pack id replaces that pack's teams
 * (teams no longer in the file are removed), except for the pack id 'local'.
 */
export async function importKtpack(json, opts = {}) {
  const { errors, warnings } = validateKtpack(json, opts);
  if (hasFatal({ errors })) return { ok: false, packId: null, added: 0, replaced: 0, removed: 0, errors, warnings };
  const pack = normalizeKtpack(json);
  const store = db();
  const all = (await store.all()).filter((r) => r && r.id);
  const existing = new Set(all.map((r) => r.id));
  const incoming = new Set(pack.teams.map((t) => t.id));
  let added = 0;
  let replaced = 0;
  let removed = 0;
  // keepOthers: a partial import (some teams picked from a source) must not remove that source's other teams
  if (pack.id !== LOCAL_PACK_ID && !opts.keepOthers) {
    for (const r of all) {
      if (r.packId === pack.id && !incoming.has(r.id)) {
        await store.del(r.id);
        removed++;
      }
    }
  }
  const meta = packMeta(pack);
  const savedAt = new Date().toISOString();
  for (const team of pack.teams) {
    if (existing.has(team.id)) replaced++;
    else added++;
    await store.set(team.id, { id: team.id, packId: pack.id, pack: meta, savedAt, team });
  }
  return { ok: true, packId: pack.id, name: pack.name, added, replaced, removed, errors, warnings };
}

/**
 * Build a ktpack from stored teams (in the given order). If the selection is exactly all teams of one imported pack,
 * the pack keeps its id, name and source (re-import replaces it). Otherwise a new export id is generated.
 */
export async function exportKtpack(teamIds, { now = new Date() } = {}) {
  const all = (await db().all()).filter((r) => r && r.id && r.team);
  const byId = new Map(all.map((r) => [r.id, r]));
  const recs = [...new Set(arr(teamIds))].map((id) => byId.get(id)).filter(Boolean);
  const packIds = [...new Set(recs.map((r) => r.packId))];
  const stamp = now.toISOString();
  let head;
  if (packIds.length === 1 && packIds[0] !== LOCAL_PACK_ID) {
    const pid = packIds[0];
    const full = all.filter((r) => r.packId === pid).every((r) => recs.includes(r));
    if (full) head = { id: pid, name: recs[0].pack?.name || pid, updated: recs[0].pack?.updated || stamp, source: recs[0].pack?.source };
  }
  if (!head) {
    const names = recs.map((r) => r.team.name).filter(Boolean);
    const sources = [...new Set(recs.map((r) => JSON.stringify(r.pack?.source ?? null)))];
    head = {
      id: `kt-tracker-${stamp.replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-').toLowerCase()}`,
      name: names.length && names.length <= 3 ? names.join(', ') : 'KT Tracker',
      updated: stamp,
      source: sources.length === 1 ? JSON.parse(sources[0]) : undefined,
    };
  }
  const out = { format: KTPACK_FORMAT, formatVersion: KTPACK_VERSION, id: head.id, name: head.name, updated: head.updated };
  if (isPlainObject(head.source)) out.source = clone(head.source);
  out.teams = recs.map((r) => clone(r.team));
  return out;
}
