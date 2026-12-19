// Shared dice-pool logic for the Shoot and Fight resolvers: building attack/defence dice, entering rolls,
// re-rolls and the retain step (Accurate, Lethal, Punishing, Rending, Severe, Obscured).
// Pure functions over plain JSON objects. Every function returns new objects; inputs are never mutated.
//
// Die shape (JSON):
//   { id, value: 1..6|null, auto: bool, rerolled: bool, rerolledBy: string|null, original: number|null,
//     roll: 'crit'|'normal'|'fail'|null,   // classification of the current value (auto dice: their fixed kind)
//     kind: 'crit'|'normal'|null,          // retained kind after the retain step (null = not retained)
//     via: 'roll'|'accurate'|'cover'|'punishing'|'rending'|'severe'|null,
//     downgraded?: true,                   // crit retained as normal because the target is obscured
//     discarded?: true }                   // discarded success (obscured)

import { classifyDie, assertDieValues, rollDice } from './dice.js';

export class CombatError extends Error {
  /** @param {string} code machine-readable code for the UI (i18n key suffix) */
  constructor(code, message, details) {
    super(message || code);
    this.name = 'CombatError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function fail(code, message, details) {
  throw new CombatError(code, message, details);
}

/** Successes/fails of a list of dice by retained kind. */
export function countKinds(dice) {
  let normal = 0;
  let crit = 0;
  for (const d of dice) {
    if (d.kind === 'normal') normal++;
    else if (d.kind === 'crit') crit++;
  }
  return { normal, crit };
}

/**
 * Attack dice for one sequence. Accurate dice come first: auto-retained normal successes without a value
 * (core/weaponRules:accurate; core-rules.md §3: unrolled dice have no value and cannot be re-rolled).
 */
export function makeDice(prefix, total, autoCount = 0, autoKind = 'normal', autoVia = 'accurate') {
  const dice = [];
  for (let i = 0; i < total; i++) {
    const auto = i < autoCount;
    dice.push({
      id: `${prefix}${i}`,
      value: null,
      auto,
      rerolled: false,
      rerolledBy: null,
      original: null,
      roll: auto ? autoKind : null,
      kind: null,
      via: auto ? autoVia : null,
    });
  }
  return dice;
}

/** Number of dice that still need a rolled value. */
export function rolledCount(dice) {
  return dice.filter((d) => !d.auto).length;
}

/**
 * Get values either from the action (player entered physical dice) or by rolling with opts.rng.
 */
export function obtainValues(values, count, rng) {
  if (values != null) {
    try {
      return assertDieValues(values, count);
    } catch (e) {
      return fail('bad-dice-values', e.message);
    }
  }
  if (typeof rng === 'function') return rollDice(count, rng);
  return fail('values-required', `enter ${count} dice values or provide an rng`);
}

/** Fill the non-auto dice with values and classify them. */
export function enterValues(dice, values, threshold, lethal) {
  let k = 0;
  return dice.map((d) => {
    if (d.auto) return { ...d };
    const value = values[k++];
    return { ...d, value, roll: classifyDie(value, threshold, lethal) };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Re-rolls (core/concepts:re-roll): max once per die, must accept the new result, happen before retaining,
// unrolled dice cannot be re-rolled.

/** Re-roll sources and how many dice each re-rolls. `command` = Command Re-roll ploy (core/ploys:command-re-roll). */
export const REROLL_SOURCES = Object.freeze({
  balanced: { dice: 'one', repeatable: false }, // core/weaponRules:balanced
  // Ceaseless: any dice showing ONE chosen result; Relentless: any dice. Both may be used one die at a time, seeing each
  // result (core-rules.md §3 re-roll rules); the once-per-die rule bounds them. Ceaseless stays locked to its first result.
  ceaseless: { dice: 'any-of-value', repeatable: true }, // core/weaponRules:ceaseless
  relentless: { dice: 'any', repeatable: true }, // core/weaponRules:relentless
  command: { dice: 'one', repeatable: true }, // core/ploys:command-re-roll (1CP each, usable repeatedly)
  'ammo-resupply': { dice: 'one', repeatable: false }, // core/equipment:ammo-cache (one attack die)
});

/**
 * Build a re-roll tracker.
 * @param {string[]} sources available source ids (deduplicated: the same rule twice gains nothing, §6 General)
 */
export function makeRerollState(sources) {
  const available = [...new Set(sources.filter((s) => REROLL_SOURCES[s]))];
  if (!available.includes('command')) available.push('command');
  return { available, used: {}, command: 0, done: false };
}

/** Ids of dice that may still be re-rolled. */
export function rerollableIds(dice) {
  return dice.filter((d) => !d.auto && !d.rerolled && d.value != null).map((d) => d.id);
}

/**
 * Apply a re-roll action.
 * action: { source, dice?: string[], value?: number (ceaseless), values?: number[] }
 * Ceaseless: `value` is the chosen result; `dice` optionally narrows it to some of the dice showing it (default: all).
 * @returns {{ dice, rerolls, entry }}
 */
export function applyReroll(dice, rerolls, action, { threshold, lethal = null, rng } = {}) {
  const source = action.source;
  const def = REROLL_SOURCES[source];
  if (!def) fail('unknown-reroll-source', `unknown re-roll source: ${source}`);
  if (!rerolls.available.includes(source)) fail('reroll-source-unavailable', `re-roll source not available: ${source}`);
  if (!def.repeatable && rerolls.used[source]) fail('reroll-source-used', `${source} already used`);

  const can = new Set(rerollableIds(dice));
  let ids;
  if (def.dice === 'any-of-value') {
    const v = action.value;
    if (!Number.isInteger(v) || v < 1 || v > 6) fail('reroll-value-required', 'Ceaseless needs the chosen result (1-6)');
    if (rerolls.ceaselessValue != null && rerolls.ceaselessValue !== v) fail('reroll-value-locked', `Ceaseless is locked to results of ${rerolls.ceaselessValue}`);
    const showing = dice.filter((d) => can.has(d.id) && d.value === v).map((d) => d.id);
    if (showing.length === 0) fail('reroll-no-dice', `no re-rollable dice showing ${v}`);
    ids = Array.isArray(action.dice) && action.dice.length ? action.dice : showing;
    if (new Set(ids).size !== ids.length) fail('reroll-duplicate-die', 'a die can only be re-rolled once');
    for (const id of ids) if (!showing.includes(id)) fail('reroll-wrong-value', `die ${id} is not a re-rollable die showing ${v}`);
  } else {
    ids = action.dice;
    if (!Array.isArray(ids) || ids.length === 0) fail('reroll-no-dice', 'choose dice to re-roll');
    if (new Set(ids).size !== ids.length) fail('reroll-duplicate-die', 'a die can only be re-rolled once');
    if (def.dice === 'one' && ids.length !== 1) fail('reroll-one-die', `${source} re-rolls exactly one die`);
    for (const id of ids) {
      const d = dice.find((x) => x.id === id);
      if (!d) fail('unknown-die', `unknown die ${id}`);
      if (d.auto) fail('reroll-auto-die', 'dice retained without rolling cannot be re-rolled');
      if (d.rerolled) fail('reroll-twice', 'a die can never be re-rolled more than once');
    }
  }
  const newValues = obtainValues(action.values, ids.length, rng);
  const byId = new Map(ids.map((id, i) => [id, newValues[i]]));
  const out = dice.map((d) => {
    if (!byId.has(d.id)) return d;
    const value = byId.get(d.id);
    return {
      ...d, value, original: d.value, rerolled: true, rerolledBy: source,
      roll: classifyDie(value, threshold, lethal),
    };
  });
  const used = { ...rerolls.used, [source]: true };
  const next = { ...rerolls, used, command: rerolls.command + (source === 'command' ? 1 : 0) };
  if (source === 'ceaseless') next.ceaselessValue = action.value;
  const entry = { event: 'reroll', source, dice: ids, from: ids.map((id) => dice.find((d) => d.id === id).value), to: newValues };
  return { dice: out, rerolls: next, entry };
}

/** Sources still usable right now (with at least one re-rollable die). */
export function usableRerollSources(dice, rerolls) {
  if (rerollableIds(dice).length === 0) return [];
  const can = new Set(rerollableIds(dice));
  return rerolls.available.filter((s) => {
    if (s === 'ceaseless' && rerolls.ceaselessValue != null) return dice.some((d) => can.has(d.id) && d.value === rerolls.ceaselessValue);
    return REROLL_SOURCES[s].repeatable || !rerolls.used[s];
  });
}

/**
 * Heuristic re-roll suggestion: re-roll failed dice. Relentless → all fails; Ceaseless → the failing result shown
 * on most re-rollable dice; one-die sources → one fail. Returns null when nothing is worth re-rolling.
 * Command Re-roll costs CP, so it is suggested only if no free source applies.
 */
export function suggestReroll(dice, rerolls) {
  const usable = usableRerollSources(dice, rerolls);
  const can = new Set(rerollableIds(dice));
  const fails = dice.filter((d) => can.has(d.id) && d.roll === 'fail');
  if (fails.length === 0 || usable.length === 0) return null;
  if (usable.includes('relentless')) return { type: 'reroll', source: 'relentless', dice: fails.map((d) => d.id) };
  if (usable.includes('ceaseless')) {
    const counts = {};
    for (const d of fails) counts[d.value] = (counts[d.value] || 0) + 1;
    if (rerolls.ceaselessValue != null) return counts[rerolls.ceaselessValue] ? { type: 'reroll', source: 'ceaseless', value: rerolls.ceaselessValue } : null;
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    return { type: 'reroll', source: 'ceaseless', value: Number(best[0]) };
  }
  for (const s of ['balanced', 'ammo-resupply', 'command']) {
    if (usable.includes(s)) return { type: 'reroll', source: s, dice: [fails[0].id] };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Retain step

/** Base retained kind before optional rules: auto dice keep their kind, rolled dice their classification. */
function baseKind(d) {
  if (d.auto) return d.roll;
  return d.roll === 'fail' ? null : d.roll;
}

/**
 * Which optional retain choices are available (attack dice).
 * Interpretations (docs/research/core-rules.md §3, §5a, §6; core/weaponRules:*):
 *  - Punishing / Rending need a retained crit; Severe needs none (core/weaponRules:severe requiresNoRetainedCrit),
 *    so Severe and Punishing/Rending never combine (a Severe crit does not trigger them).
 *  - Rending upgrades a *rolled* normal only: Accurate dice are already retained (§3 "retained once").
 *    Severe "changes a retained die", so it may target an Accurate die.
 *  - Rending cannot target the die Punishing retained (that die is already retained as a normal).
 *  - Obscured (core/concepts:obscured): every crit is retained as a normal and nothing can become a crit;
 *    this takes precedence over all rules. So no crit is retained: Punishing and Rending do not trigger, and Severe
 *    (whose crit would become a normal again) has no effect and is not offered. The attacker must discard one success.
 */
export function retainOptions(dice, profile, { obscured = false } = {}) {
  const kinds = dice.map((d) => ({ d, k: baseKind(d) }));
  const anyCrit = !obscured && kinds.some((x) => x.k === 'crit');
  const successes = kinds.filter((x) => x.k).map((x) => x.d.id);
  const opt = (available, candidates, reason) => ({ available: available && candidates.length > 0, candidates: available ? candidates : [], ...(reason ? { reason } : {}) });
  const reason = (rule, needCrit) => {
    if (!profile[rule]) return 'no-rule';
    if (obscured) return 'obscured';
    if (needCrit && !anyCrit) return 'no-crit-retained';
    if (!needCrit && anyCrit) return 'crit-retained';
    return null;
  };
  const punR = reason('punishing', true);
  const renR = reason('rending', true);
  const sevR = reason('severe', false);
  return {
    anyCrit,
    punishing: opt(!punR, kinds.filter((x) => !x.d.auto && x.k == null).map((x) => x.d.id), punR),
    rending: opt(!renR, kinds.filter((x) => !x.d.auto && x.k === 'normal').map((x) => x.d.id), renR),
    severe: opt(!sevR, kinds.filter((x) => x.k === 'normal').map((x) => x.d.id), sevR),
    discard: { required: obscured && successes.length > 0, candidates: obscured ? successes : [] },
  };
}

/**
 * Apply the retain step. choices: { punishing?: id, rending?: id, severe?: id, discard?: id } (null/undefined = not used).
 * Returns { dice, critRetained, entries }.
 */
export function applyRetain(dice, profile, choices = {}, { obscured = false } = {}) {
  const opts = retainOptions(dice, profile, { obscured });
  const entries = [];
  const pick = (name) => {
    const id = choices[name];
    if (id == null) return null;
    const o = opts[name];
    if (!o.available) fail(`${name}-unavailable`, `${name} cannot be used${o.reason ? ` (${o.reason})` : ''}`);
    if (!o.candidates.includes(id)) fail(`${name}-bad-die`, `${name} cannot be applied to die ${id}`);
    return id;
  };
  const pun = pick('punishing');
  const ren = pick('rending');
  const sev = pick('severe');
  if (pun != null && pun === ren) fail('rending-bad-die', 'Rending cannot upgrade the die retained by Punishing');
  let out = dice.map((d) => {
    const k = baseKind(d);
    const n = { ...d, kind: k, via: k ? d.via || 'roll' : null };
    if (obscured && k === 'crit') {
      // core/concepts:obscured critsRetainedAsNormal
      n.kind = 'normal';
      n.downgraded = true;
    }
    return n;
  });
  const set = (id, kind, via) => {
    out = out.map((d) => (d.id === id ? { ...d, kind, via } : d));
    entries.push({ event: via, die: id });
  };
  if (pun != null) set(pun, 'normal', 'punishing'); // core/weaponRules:punishing
  if (ren != null) set(ren, 'crit', 'rending'); // core/weaponRules:rending
  if (sev != null) set(sev, 'crit', 'severe'); // core/weaponRules:severe
  if (obscured) {
    // core/concepts:obscured discardSuccesses: 1 (attacker's choice)
    if (opts.discard.required) {
      const id = choices.discard;
      if (id == null) fail('obscured-discard-required', 'target is obscured: choose one success to discard');
      if (!opts.discard.candidates.includes(id)) fail('obscured-discard-bad-die', `die ${id} is not a success`);
      out = out.map((d) => (d.id === id ? { ...d, kind: null, discarded: true } : d));
      entries.push({ event: 'obscured-discard', die: id });
    }
    if (out.some((d) => d.downgraded)) entries.push({ event: 'obscured-crits-downgraded', dice: out.filter((d) => d.downgraded).map((d) => d.id) });
  } else if (choices.discard != null) {
    fail('discard-unavailable', 'discarding a success only applies to obscured targets');
  }
  const critRetained = out.some((d) => d.kind === 'crit');
  return { dice: out, critRetained, entries };
}

/**
 * Retain suggestion: use every crit-producing option that is available (Rending, Severe, Punishing) and, when
 * obscured, discard an Accurate/normal die (all successes are normals then, so the choice does not change damage).
 */
export function suggestRetain(dice, profile, { obscured = false } = {}) {
  const o = retainOptions(dice, profile, { obscured });
  const s = {};
  if (o.punishing.available) s.punishing = o.punishing.candidates[0];
  if (o.rending.available) s.rending = o.rending.candidates[0];
  if (o.severe.available) {
    // prefer a rolled die over an Accurate die (no difference in effect; keeps the log readable)
    const rolled = o.severe.candidates.filter((id) => !dice.find((d) => d.id === id).auto);
    s.severe = (rolled[0] ?? o.severe.candidates[0]);
  }
  if (o.discard.required) s.discard = o.discard.candidates[o.discard.candidates.length - 1];
  return s;
}
