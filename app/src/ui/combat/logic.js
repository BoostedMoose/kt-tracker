// Pure helpers for the combat assistant (no DOM): weapon lists, dice entry, allocation editing, CP checks and the
// mapping from a finished engine state to the outcome the game screen applies. Rules logic stays in the engine;
// these helpers only reshape engine data for display and for the caller. Unit-tested in tests/ui/combat-logic.test.mjs.

import { parseWeaponRule, CORE_WEAPON_RULES } from '../../engine/weapon-rules.js';
import { isDieValue } from '../../engine/dice.js';
import { REROLL_SOURCES } from '../../engine/combat-pool.js';
import { i18n } from '../../core/i18n.js';

// ---------------------------------------------------------------------------------------------------------------
// Weapons

/** Weapons of one type ('R' ranged, 'M' melee). Weapons without a type are offered for both. */
export function weaponsOfType(op, type) {
  return (op?.weapons || []).filter((w) => w && Array.isArray(w.profiles) && w.profiles.length && (!w.type || w.type === type));
}

/** The first selectable { weaponId, profileIndex } when there is exactly one choice, else null. */
export function onlyChoice(weapons) {
  if (weapons.length !== 1 || weapons[0].profiles.length !== 1) return null;
  return { weaponId: weapons[0].id, profileIndex: 0 };
}

/** Display name of a weapon profile: "Weapon" or "Weapon (profile)". */
export function profileName(weapon, profileIndex) {
  const p = weapon?.profiles?.[profileIndex];
  if (!weapon) return '';
  return p && p.name ? `${weapon.name} (${p.name})` : weapon.name;
}

/** Engine weapon input ({name, atk, hit, dmg, wr}) from a ktpack weapon + profile index. */
export function engineWeapon(weapon, profileIndex) {
  const p = weapon?.profiles?.[profileIndex];
  if (!p) return null;
  return {
    name: profileName(weapon, profileIndex),
    atk: Number(p.atk),
    hit: Number(p.hit),
    dmg: Array.isArray(p.dmg) ? p.dmg.map(Number) : p.dmg,
    wr: Array.isArray(p.wr) ? [...p.wr] : [],
  };
}

/**
 * Weapon-rule chips for display. Parses tokens with the engine parser; unknown tokens are kept verbatim
 * (DATA_FORMAT: "never dropped").
 * @returns {{token, id?, ref?, x?, distance?, only?, custom?, raw?, unknown?}[]}
 */
export function weaponRuleChips(tokens, known = CORE_WEAPON_RULES) {
  return (tokens || []).map((token) => {
    const r = parseWeaponRule(token, known);
    if (!r.ok) return { token: String(token), unknown: true, error: r.error };
    const rule = r.rule;
    if (rule.custom) return { token, custom: true, id: rule.id, raw: rule.raw ?? null };
    return { token, id: rule.id, ref: `core/weaponRules:${rule.id}`, x: rule.x ?? null, distance: rule.distance ?? null, only: rule.only ?? null };
  });
}

/** Parameter kind of a weapon rule (to format x as threshold, distance or number). */
export const ruleParamKind = (id, known = CORE_WEAPON_RULES) => known[id] || 'none';

// ---------------------------------------------------------------------------------------------------------------
// Dice entry (physical dice): a row of slots filled from a 1–6 keypad.

/** New entry with `count` empty slots. */
export function createDiceEntry(count) {
  const n = Math.max(0, count | 0);
  return { values: Array(n).fill(null), active: n ? 0 : -1 };
}

function nextEmpty(values, from) {
  for (let i = from + 1; i < values.length; i++) if (values[i] == null) return i;
  for (let i = 0; i < values.length; i++) if (values[i] == null) return i;
  return -1;
}

/** Put value v into the active slot and move to the next empty slot. Invalid values are ignored. */
export function entryInput(entry, v) {
  const value = Number(v);
  if (!isDieValue(value) || entry.active < 0 || entry.active >= entry.values.length) return entry;
  const values = [...entry.values];
  values[entry.active] = value;
  return { values, active: nextEmpty(values, entry.active) };
}

/** Make slot i the active one (to correct it). */
export function entrySelect(entry, i) {
  if (!Number.isInteger(i) || i < 0 || i >= entry.values.length) return entry;
  return { ...entry, active: i };
}

/** Clear the active slot (or the last filled slot when all are filled). */
export function entryBackspace(entry) {
  const values = [...entry.values];
  let i = entry.active;
  if (i < 0 || values[i] == null) {
    const filled = values.map((v, k) => (v != null ? k : -1)).filter((k) => k >= 0);
    if (i >= 0 && values[i] == null) {
      const before = filled.filter((k) => k < i);
      i = before.length ? before[before.length - 1] : filled[filled.length - 1] ?? -1;
    } else i = filled[filled.length - 1] ?? -1;
  }
  if (i < 0) return entry;
  values[i] = null;
  return { values, active: i };
}

export const entryComplete = (entry) => entry.values.every((v) => v != null);

/**
 * Parse typed dice ("5 3 6", "5,3,6" or "536") into values. Returns null if anything is not a 1–6 result.
 */
export function parseDiceText(text) {
  const s = String(text ?? '').trim();
  if (!s) return [];
  const parts = /[\s,;]/.test(s) ? s.split(/[\s,;]+/).filter(Boolean) : [...s];
  const out = parts.map(Number);
  return out.every(isDieValue) ? out : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Re-rolls, cover, allocation

/** How many dice a re-roll source re-rolls: 'one' | 'any' | 'all-of-value' (engine REROLL_SOURCES). */
export const rerollMode = (source) => REROLL_SOURCES[source]?.dice || 'one';

/** Values shown on the re-rollable dice (choices for Ceaseless). */
export function rerollableValues(dice, rerollable) {
  const ids = new Set(rerollable);
  return [...new Set(dice.filter((d) => ids.has(d.id)).map((d) => d.value))].sort((a, b) => a - b);
}

/** Dice ids a re-roll action will affect (for entering the new values in physical mode). */
export function rerollTargets(dice, rerollable, { source, dice: picked = [], value = null }) {
  if (rerollMode(source) === 'all-of-value') {
    const ids = new Set(rerollable);
    return dice.filter((d) => ids.has(d.id) && d.value === value).map((d) => d.id);
  }
  return [...picked];
}

/** Toggle a die in a re-roll pick, respecting the source's die count. */
export function togglePick(picked, id, source) {
  if (picked.includes(id)) return picked.filter((x) => x !== id);
  return rerollMode(source) === 'one' ? [id] : [...picked, id];
}

/**
 * Number of defence dice retained unrolled for a cover option. Mirrors the engine's defenceDice action
 * (combat-shoot.js: none 0, double 2, otherwise 1).
 */
export const coverAutoCount = (cover) => (cover === 'none' || cover == null ? 0 : cover === 'double' ? 2 : 1);

/** Assign defence dice `by` (1 or 2 ids) to block attack die `atkId`; drops conflicting blocks. */
export function assignBlock(blocks, by, atkId) {
  const used = new Set(by);
  const rest = (blocks || []).filter((b) => b.blocks !== atkId && !b.by.some((id) => used.has(id)));
  return [...rest, { by: [...by], blocks: atkId }];
}

/** Remove the block on attack die `atkId`. */
export const removeBlock = (blocks, atkId) => (blocks || []).filter((b) => b.blocks !== atkId);

/** Map defence-die id → attack-die id it blocks. */
export function blockIndex(blocks) {
  const byDef = new Map();
  const byAtk = new Map();
  for (const b of blocks || []) {
    byAtk.set(b.blocks, b.by);
    for (const id of b.by) byDef.set(id, b.blocks);
  }
  return { byDef, byAtk };
}

// ---------------------------------------------------------------------------------------------------------------
// Command points

/**
 * CP check for one more Command Re-roll (1 CP each, core/ploys:command-re-roll).
 * @param {{A?:number,B?:number}|null} cp current CP per player (unknown = null)
 * @param {'A'|'B'} player
 * @param {number} spent Command Re-rolls this player already used in this combat
 */
export function cpStatus(cp, player, spent = 0) {
  const have = cp && Number.isFinite(cp[player]) ? cp[player] : null;
  if (have == null) return { known: false, have: null, remaining: null, enough: true };
  const remaining = have - spent;
  return { known: true, have, remaining, enough: remaining >= 1 };
}

// ---------------------------------------------------------------------------------------------------------------
// Outcomes

const addTo = (map, id, n) => {
  if (id == null || !Number.isFinite(n) || n <= 0) return;
  map[id] = (map[id] || 0) + n;
};

/**
 * Localize summary lines ({key, params}) with a translate function. Distances go through one formatter
 * (default: i18n.distance, i.e. "{n} Zoll").
 */
export const localizeSummary = (lines, tr, distance = (n) => i18n.distance(n)) =>
  lines.map((l) => tr(l.key, l.params && l.params.distance != null ? { ...l.params, distance: distance(l.params.distance) } : l.params));

/** Summary lines ({key, params}) of a finished shoot state. */
export function shootSummary(state, { attacker, target }) {
  const r = state.result;
  const lines = [];
  const kinds = (dice, pred) => dice.reduce((a, d) => (pred(d) ? (a[d.kind] = (a[d.kind] || 0) + 1, a) : a), { normal: 0, crit: 0 });
  const succ = kinds(state.attack.dice, (d) => d.kind);
  lines.push({ key: 'combat.sum.shootHeader', params: { attacker: attacker.name, target: target.name, weapon: state.weapon.name } });
  lines.push({ key: 'combat.sum.successes', params: { crit: succ.crit, normal: succ.normal } });
  if (r.blocked && (r.blocked.crit || r.blocked.normal)) lines.push({ key: 'combat.sum.blocked', params: { crit: r.blocked.crit, normal: r.blocked.normal } });
  if (r.devastatingDamage > 0) lines.push({ key: 'combat.sum.devastating', params: { n: r.devastatingDamage, name: target.name } });
  if (r.incapacitatedByDevastating) lines.push({ key: 'combat.sum.incapByDevastating' });
  lines.push({ key: 'combat.sum.damage', params: { name: target.name, n: r.damage, before: r.target.woundsBefore, after: Math.max(0, r.target.woundsAfter) } });
  if (r.target.incapacitated) lines.push({ key: 'combat.sum.incapacitated', params: { name: target.name } });
  else if (r.target.becameInjured) lines.push({ key: 'combat.sum.becameInjured', params: { name: target.name } });
  if (r.stun && !r.target.incapacitated) lines.push({ key: 'combat.sum.stunned', params: { name: target.name } });
  if (r.devastatingSplash) lines.push({ key: 'combat.sum.splash', params: { n: r.devastatingSplash.damage, distance: r.devastatingSplash.distance, name: target.name } });
  if (r.hot) {
    lines.push(r.hot.damage > 0
      ? { key: 'combat.sum.hot', params: { roll: r.hot.roll, hit: r.hot.hit, n: r.hot.damage, name: attacker.name } }
      : { key: 'combat.sum.hotNone', params: { roll: r.hot.roll, hit: r.hot.hit, name: attacker.name } });
    if (r.attacker?.incapacitated) lines.push({ key: 'combat.sum.incapacitated', params: { name: attacker.name } });
  }
  if (r.commandRerolls.attacker) lines.push({ key: 'combat.sum.cp', params: { player: attacker.player, n: r.commandRerolls.attacker } });
  if (r.commandRerolls.defender) lines.push({ key: 'combat.sum.cp', params: { player: target.player, n: r.commandRerolls.defender } });
  return lines;
}

/**
 * ShootOutcome from a finished shoot state (state.step === 'done').
 * @returns {{kind:'shoot', weaponId, profileIndex, damage, stunned, incapacitated, commandRerolls, devastatingSplash, summary, log}}
 */
export function shootOutcome({ state, attacker, target, weaponId, profileIndex, tr = (k) => k }) {
  const r = state.result;
  if (!r || state.step !== 'done') throw new Error('shoot not finished');
  const damage = {};
  addTo(damage, target.id, r.damage);
  if (r.hot) addTo(damage, attacker.id, r.hot.damage);
  const commandRerolls = { A: 0, B: 0 };
  commandRerolls[attacker.player] += r.commandRerolls.attacker || 0;
  commandRerolls[target.player] += r.commandRerolls.defender || 0;
  const incapacitated = [];
  if (r.target.incapacitated) incapacitated.push(target.id);
  if (r.attacker?.incapacitated) incapacitated.push(attacker.id);
  return {
    kind: 'shoot',
    weaponId,
    profileIndex,
    damage,
    stunned: r.stun && !r.target.incapacitated ? [target.id] : [],
    incapacitated,
    commandRerolls,
    devastatingSplash: r.devastatingSplash ? { from: target.id, ...r.devastatingSplash } : null,
    summary: localizeSummary(shootSummary(state, { attacker, target }), tr),
    log: state.log,
  };
}

const SIDE_KEYS = ['attacker', 'defender'];

/** Summary lines of a finished fight state. */
export function fightSummary(state, ops) {
  const r = state.result;
  const lines = [{ key: 'combat.sum.fightHeader', params: { attacker: ops.attacker.name, defender: ops.defender.name } }];
  for (const s of SIDE_KEYS) {
    const x = r[s];
    const name = ops[s].name;
    lines.push({ key: 'combat.sum.damage', params: { name, n: x.damageTaken, before: x.woundsBefore, after: Math.max(0, x.woundsAfter) } });
    if (x.incapacitated) lines.push({ key: 'combat.sum.incapacitated', params: { name } });
    else if (x.becameInjured) lines.push({ key: 'combat.sum.becameInjured', params: { name } });
    if (x.stunned && !x.incapacitated) lines.push({ key: 'combat.sum.stunned', params: { name } });
    if (x.hot) {
      lines.push(x.hot.damage > 0
        ? { key: 'combat.sum.hot', params: { roll: x.hot.roll, hit: x.hot.hit, n: x.hot.damage, name } }
        : { key: 'combat.sum.hotNone', params: { roll: x.hot.roll, hit: x.hot.hit, name } });
    }
    if (x.devastatingSplash) {
      const other = s === 'attacker' ? ops.defender : ops.attacker;
      lines.push({ key: 'combat.sum.splash', params: { n: x.devastatingSplash.damage, distance: x.devastatingSplash.distance, name: other.name } });
    }
    if (x.commandRerolls) lines.push({ key: 'combat.sum.cp', params: { player: ops[s].player, n: x.commandRerolls } });
  }
  if (r.endedBy === 'incapacitated') lines.push({ key: 'combat.sum.fightEnded' });
  return lines;
}

/**
 * FightOutcome from a finished fight state.
 * @returns {{kind:'fight', weaponIds:{attacker, defender}, profileIndexes, damage, stunned, incapacitated, commandRerolls, devastatingSplash, summary, log}}
 */
export function fightOutcome({ state, attacker, defender, weapons, tr = (k) => k }) {
  const r = state.result;
  if (!r || state.step !== 'done') throw new Error('fight not finished');
  const ops = { attacker, defender };
  const damage = {};
  const stunned = [];
  const incapacitated = [];
  const commandRerolls = { A: 0, B: 0 };
  const devastatingSplash = [];
  for (const s of SIDE_KEYS) {
    const x = r[s];
    const op = ops[s];
    addTo(damage, op.id, x.damageTaken); // includes Hot damage (engine rebuilds the result after the Hot roll)
    if (x.stunned && !x.incapacitated) stunned.push(op.id);
    if (x.incapacitated) incapacitated.push(op.id);
    commandRerolls[op.player] += x.commandRerolls || 0;
    if (x.devastatingSplash) devastatingSplash.push({ from: ops[s === 'attacker' ? 'defender' : 'attacker'].id, ...x.devastatingSplash });
  }
  return {
    kind: 'fight',
    weaponIds: { attacker: weapons?.attacker?.weaponId ?? null, defender: weapons?.defender?.weaponId ?? null },
    profileIndexes: { attacker: weapons?.attacker?.profileIndex ?? null, defender: weapons?.defender?.profileIndex ?? null },
    damage,
    stunned,
    incapacitated,
    commandRerolls,
    devastatingSplash,
    summary: localizeSummary(fightSummary(state, ops), tr),
    log: state.log,
  };
}
