// Shoot resolver: one shooting sequence (one target) as an explicit step state machine that mirrors
// core/procedures:shoot (docs/research/core-rules.md §5a). Steps 1–2 (select weapon, select valid target) are done
// by the caller and passed to createShoot(). Every player decision is an explicit action; suggestions are available
// through shootOptions(state) but never applied automatically.
//
// Steps (state.step / state.sub):
//   'roll-attack-dice'   sub 'roll'    → { type:'attackDice', accurate?, values? }
//                        sub 'reroll'  → { type:'reroll', side:'attack', source, dice?|value?, values? } | { type:'endRerolls', side:'attack' }
//                        sub 'retain'  → { type:'retain', punishing?, rending?, severe?, discard? }
//   'roll-defence-dice'  sub 'roll'    → { type:'defenceDice', cover?, values? }
//                        sub 'reroll'  → { type:'reroll', side:'defence', ... } | { type:'endRerolls', side:'defence' }
//   'resolve-defence-dice'             → { type:'allocate', blocks:[{ by:[defId] | [defId,defId], blocks: atkId }] }
//   ('resolve-attack-dice' is automatic: damage is applied as part of 'allocate')
//   'hot'                              → { type:'hotRoll', value? }
//   'done'                             → state.result
// Steps without any decision are skipped automatically (e.g. no attack successes → no defence dice).
// applyShoot(state, action, { rng }) – if an action has no `values`, dice are rolled with rng.
// Invalid actions throw CombatError (code = machine-readable reason).

import { modifyStat } from './dice.js';
import { parseWeaponRules, weaponProfile, CORE_WEAPON_RULES } from './weapon-rules.js';
import {
  fail, makeDice, enterValues, obtainValues, rolledCount, makeRerollState, applyReroll, usableRerollSources,
  rerollableIds, suggestReroll, retainOptions, applyRetain, suggestRetain, countKinds,
} from './combat-pool.js';
import { assertAllocation, allocationDamage, optimalAllocation } from './combat-allocation.js';
import { hotDamage } from './combat-hot.js';

const DEFENCE_DICE = 3; // core/procedures:shoot roll-defence-dice dice: 3

function injuredFromWounds(w) {
  return !!w && Number.isFinite(w.current) && Number.isFinite(w.max) && w.current * 2 < w.max; // core/concepts:injured
}

/**
 * Create a shooting sequence.
 * @param {object} input
 * @param {{atk:number, hit:number, dmg:[number,number], wr?:string[], name?:string}} input.weapon
 * @param {{injured?:boolean, wounds?:{current,max}, hitImprove?:number, hitWorsen?:number, rerolls?:string[]}} [input.attacker]
 *   injured (or derived from wounds) worsens Hit by 1 (core/concepts:injured). hitWorsen covers e.g. point-blank Guard
 *   shots. rerolls: extra re-roll sources from other rules ('balanced'|'ceaseless'|'relentless').
 * @param {{save:number, wounds:{current:number,max:number}, order?:string, saveImprove?:number, saveWorsen?:number, rerolls?:string[]}} input.target
 * @param {object} [input.context]
 *   inCover, obscured (core/concepts:cover, core/concepts:obscured), vantageAccurate 0|1|2 (core/terrain:vantage),
 *   improvedCoverSave (core/terrain:vantage), protective (core/terrain:protective: Save +1, max 2+),
 *   targetInSmoke (target wholly in smoke and shooter not within 2": Piercing (Crits) 2 → 1, core/equipment:utility-grenades),
 *   ammoResupply (core/equipment:ammo-cache: re-roll one attack die), extraWr: extra weapon-rule tokens
 *   (e.g. close-quarters "lethal:5"), hotCheck (default true; false for all but the last sequence of a Blast/Torrent action).
 * @param {Record<string,string>} [input.known] known weapon-rule ids (see knownRulesFromPack)
 */
export function createShoot(input) {
  const { weapon, attacker = {}, target, context = {}, known = CORE_WEAPON_RULES } = input || {};
  if (!weapon || !Number.isInteger(weapon.atk) || weapon.atk < 0) fail('bad-weapon', 'weapon.atk must be an integer ≥ 0');
  if (!Number.isFinite(weapon.hit)) fail('bad-weapon', 'weapon.hit required');
  if (!Array.isArray(weapon.dmg) || weapon.dmg.length !== 2) fail('bad-weapon', 'weapon.dmg must be [normal, crit]');
  if (!target || !Number.isFinite(target.save)) fail('bad-target', 'target.save required');
  if (!target.wounds || !Number.isFinite(target.wounds.current) || !Number.isFinite(target.wounds.max)) {
    fail('bad-target', 'target.wounds {current, max} required');
  }
  const tokens = [...(weapon.wr || []), ...(context.extraWr || [])];
  const vantage = context.vantageAccurate | 0;
  if (vantage > 0) tokens.push(`accurate:${Math.min(2, vantage)}`); // core/terrain:vantage accurateVsEngageLower
  const { rules, errors } = parseWeaponRules(tokens, { known });
  const profile = weaponProfile(rules);

  const injured = attacker.injured ?? injuredFromWounds(attacker.wounds);
  // core/concepts:injured hitWorsen 1; no general 2+ cap (OPEN_QUESTIONS C2)
  const hit = modifyStat(weapon.hit, { improve: attacker.hitImprove || 0, worsen: (attacker.hitWorsen || 0) + (injured ? 1 : 0) });
  let save = modifyStat(target.save, { improve: target.saveImprove || 0, worsen: target.saveWorsen || 0 });
  if (context.protective && save > 2) save -= 1; // core/terrain:protective saveImprove 1, saveCap 2
  const coverSaveAllowed = !!context.inCover && !profile.saturate; // core/weaponRules:saturate

  const attackRerollSources = [...(attacker.rerolls || [])];
  if (profile.balanced) attackRerollSources.push('balanced');
  if (profile.ceaseless) attackRerollSources.push('ceaseless');
  if (profile.relentless) attackRerollSources.push('relentless');
  if (context.ammoResupply) attackRerollSources.push('ammo-resupply');

  return {
    kind: 'shoot',
    procedure: 'core/procedures:shoot',
    step: 'roll-attack-dice',
    sub: 'roll',
    weapon: { name: weapon.name ?? null, atk: weapon.atk, hit: weapon.hit, dmg: [...weapon.dmg], wr: [...(weapon.wr || [])] },
    profile,
    warnings: errors,
    hit,
    save,
    attacker: { injured: !!injured, wounds: attacker.wounds ? { ...attacker.wounds } : null },
    target: {
      order: target.order ?? null,
      wounds: { ...target.wounds },
      woundsBefore: target.wounds.current,
      injuredBefore: injuredFromWounds(target.wounds),
      rerollSources: [...(target.rerolls || [])],
    },
    context: {
      inCover: !!context.inCover,
      obscured: !!context.obscured,
      vantageAccurate: vantage,
      improvedCoverSave: !!context.improvedCoverSave && coverSaveAllowed,
      protective: !!context.protective,
      targetInSmoke: !!context.targetInSmoke,
      ammoResupply: !!context.ammoResupply,
      coverSaveAllowed,
      hotCheck: context.hotCheck !== false,
    },
    attack: { accurateMax: profile.accurate, accurateUsed: null, dice: [], rerolls: makeRerollState(attackRerollSources), critRetained: false },
    devastating: null,
    defence: null,
    allocation: null,
    result: null,
    log: [],
  };
}

function push(state, entry) {
  return [...state.log, { step: state.step, ...entry }];
}

/** Effective number of defence dice: 3 − Piercing x (or Piercing Crits x with a retained crit). */
export function defenceDiceCount(profile, critRetained, targetInSmoke = false) {
  let p = profile.piercing || 0; // core/weaponRules:piercing
  let pc = critRetained ? profile.piercingCrits || 0 : 0; // core/weaponRules:piercing-crits
  // core/equipment:utility-grenades smoke piercingReduce {from 2, to 1}
  if (targetInSmoke) {
    if (p === 2) p = 1;
    if (pc === 2) pc = 1;
  }
  // Interpretation: Piercing and Piercing Crits on one weapon do not add up; the larger applies.
  return Math.max(0, DEFENCE_DICE - Math.max(p, pc));
}

/** Cover-save options for the defender: 'none' | 'normal' | 'crit' | 'double'. */
export function coverOptions(state) {
  const n = state.defence ? state.defence.count : 0;
  if (!state.context.coverSaveAllowed || n === 0) return ['none'];
  const o = ['none', 'normal'];
  if (state.context.improvedCoverSave) {
    o.push('crit'); // core/terrain:vantage improvedCoverSave: retain it as a critical success …
    if (n >= 2) o.push('double'); // … or retain one additional cover save
  }
  return o;
}

function finishOrHot(state) {
  if (state.profile.hot && state.context.hotCheck) return { ...state, step: 'hot', sub: null };
  return { ...state, step: 'done', sub: null };
}

function buildResult(state, attackDamage, unblocked, blocked) {
  const dev = state.devastating || { damage: 0, splash: null };
  const after = state.target.wounds.current;
  const injured = injuredFromWounds(state.target.wounds);
  return {
    damage: dev.damage + attackDamage,
    attackDamage,
    devastatingDamage: dev.damage,
    devastatingSplash: dev.splash, // { damage, distance } per other operative within distance of the target
    unblocked,
    blocked,
    critRetained: state.attack.critRetained,
    stun: !!state.profile.stun && state.attack.critRetained, // core/weaponRules:stun
    target: {
      woundsBefore: state.target.woundsBefore,
      woundsAfter: after,
      incapacitated: after <= 0, // core/concepts:incapacitated
      injured, // core/concepts:injured: applies after the action (appliesAfterCurrentAction)
      becameInjured: injured && !state.target.injuredBefore && after > 0,
    },
    hot: null,
    commandRerolls: {
      attacker: state.attack.rerolls.command,
      defender: state.defence ? state.defence.rerolls.command : 0,
    },
  };
}

function resolveAttack(state, blocks, { skipDamage = false } = {}) {
  const attack = state.attack.dice;
  const total = countKinds(attack);
  const { damage, unblocked } = skipDamage
    ? { damage: 0, unblocked: total }
    : allocationDamage(attack, blocks, state.weapon.dmg);
  const blocked = { normal: total.normal - unblocked.normal, crit: total.crit - unblocked.crit };
  const wounds = { ...state.target.wounds, current: state.target.wounds.current - damage };
  let next = {
    ...state,
    allocation: blocks,
    target: { ...state.target, wounds },
    step: 'resolve-attack-dice',
  };
  next.log = push(next, { event: 'damage', damage, unblocked });
  next.result = buildResult(next, damage, unblocked, blocked);
  if (skipDamage) next.result.incapacitatedByDevastating = true;
  return finishOrHot(next);
}

function afterDefenceRolled(state) {
  // Skip re-roll sub-step when there is nothing to re-roll.
  if (rerollableIds(state.defence.dice).length === 0) return endDefenceRerolls(state);
  return { ...state, step: 'roll-defence-dice', sub: 'reroll' };
}

function retainedDefence(state) {
  return state.defence.dice.map((d) => ({ ...d, kind: d.auto ? d.roll : d.roll === 'fail' ? null : d.roll }));
}

function endDefenceRerolls(state) {
  const dice = retainedDefence(state);
  let next = { ...state, defence: { ...state.defence, dice, rerolls: { ...state.defence.rerolls, done: true } }, step: 'resolve-defence-dice', sub: null };
  next.log = push(next, { event: 'defence-retained', dice: dice.map((d) => ({ id: d.id, kind: d.kind, value: d.value })) });
  const canBlock = dice.some((d) => d.kind === 'crit' || (d.kind === 'normal' && !state.profile.brutal));
  if (!canBlock) return resolveAttack(next, []);
  return next;
}

function afterAttackRolled(state) {
  if (rerollableIds(state.attack.dice).length === 0) return { ...state, sub: 'retain', attack: { ...state.attack, rerolls: { ...state.attack.rerolls, done: true } } };
  return { ...state, sub: 'reroll' };
}

/**
 * Apply one action. Pure: returns a new state.
 * @param {object} state from createShoot
 * @param {object} action see header
 * @param {{rng?: () => number}} [opts]
 */
export function applyShoot(state, action, { rng } = {}) {
  if (!action || typeof action.type !== 'string') fail('bad-action', 'action.type required');
  const { step, sub } = state;
  const expect = (s, u) => {
    if (step !== s || (u !== undefined && sub !== u)) fail('wrong-step', `action ${action.type} not allowed in ${step}/${sub}`);
  };
  switch (action.type) {
    case 'attackDice': {
      expect('roll-attack-dice', 'roll');
      const max = state.attack.accurateMax;
      let acc = action.accurate;
      if (acc == null) {
        if (max > 0) fail('accurate-required', `choose how many Accurate dice to retain (0–${Math.min(max, state.weapon.atk)})`);
        acc = 0;
      }
      if (!Number.isInteger(acc) || acc < 0 || acc > max || acc > state.weapon.atk) fail('accurate-bad-count', `Accurate: 0–${Math.min(max, state.weapon.atk)}`);
      let dice = makeDice('a', state.weapon.atk, acc); // core/weaponRules:accurate
      const values = obtainValues(action.values, rolledCount(dice), rng);
      dice = enterValues(dice, values, state.hit, state.profile.lethal); // core/weaponRules:lethal
      let next = { ...state, attack: { ...state.attack, accurateUsed: acc, dice } };
      next.log = push(next, { event: 'attack-dice', accurate: acc, values });
      return afterAttackRolled(next);
    }
    case 'reroll': {
      const side = action.side || (step === 'roll-defence-dice' ? 'defence' : 'attack');
      if (side === 'attack') {
        expect('roll-attack-dice', 'reroll');
        const r = applyReroll(state.attack.dice, state.attack.rerolls, action, { threshold: state.hit, lethal: state.profile.lethal, rng });
        const next = { ...state, attack: { ...state.attack, dice: r.dice, rerolls: r.rerolls } };
        next.log = push(next, { side, ...r.entry });
        return next;
      }
      expect('roll-defence-dice', 'reroll');
      const r = applyReroll(state.defence.dice, state.defence.rerolls, action, { threshold: state.save, rng });
      const next = { ...state, defence: { ...state.defence, dice: r.dice, rerolls: r.rerolls } };
      next.log = push(next, { side, ...r.entry });
      return next;
    }
    case 'endRerolls': {
      const side = action.side || (step === 'roll-defence-dice' ? 'defence' : 'attack');
      if (side === 'attack') {
        expect('roll-attack-dice', 'reroll');
        return { ...state, sub: 'retain', attack: { ...state.attack, rerolls: { ...state.attack.rerolls, done: true } } };
      }
      expect('roll-defence-dice', 'reroll');
      return endDefenceRerolls(state);
    }
    case 'retain': {
      expect('roll-attack-dice', 'retain');
      const obscured = state.context.obscured;
      const r = applyRetain(state.attack.dice, state.profile, action, { obscured });
      let next = { ...state, attack: { ...state.attack, dice: r.dice, critRetained: r.critRetained } };
      let log = [...state.log, ...r.entries.map((e) => ({ step, ...e }))];
      const crits = r.dice.filter((d) => d.kind === 'crit').length;
      // core/weaponRules:devastating – each retained crit immediately inflicts x; the crit is not discarded.
      const dev = state.profile.devastating;
      const devDamage = dev ? dev.x * crits : 0;
      next.devastating = {
        damage: devDamage,
        splash: dev && dev.distance && crits > 0 ? { damage: devDamage, distance: dev.distance } : null,
      };
      if (devDamage > 0) {
        next.target = { ...next.target, wounds: { ...next.target.wounds, current: next.target.wounds.current - devDamage } };
        log.push({ step, event: 'devastating', damage: devDamage, crits, distance: dev.distance ?? null });
      }
      log.push({ step, event: 'attack-retained', dice: r.dice.map((d) => ({ id: d.id, kind: d.kind, via: d.via, value: d.value })) });
      next.log = log;
      const successes = countKinds(r.dice);
      next.step = 'roll-defence-dice';
      next.sub = 'roll';
      if (successes.normal + successes.crit === 0) {
        // No successes: nothing to save, no decision remains.
        next.defence = null;
        return resolveAttack({ ...next, step: 'resolve-attack-dice', sub: null }, []);
      }
      if (next.target.wounds.current <= 0) {
        // Devastating already incapacitated the target: defence dice would change nothing. The remaining attack
        // dice are not resolved (reported as attackDamage 0, result.incapacitatedByDevastating).
        next.defence = null;
        return resolveAttack({ ...next, step: 'resolve-attack-dice', sub: null }, [], { skipDamage: true });
      }
      const count = defenceDiceCount(state.profile, r.critRetained, state.context.targetInSmoke);
      next.defence = { count, cover: null, dice: [], rerolls: makeRerollState(state.target.rerollSources) };
      return next;
    }
    case 'defenceDice': {
      expect('roll-defence-dice', 'roll');
      const options = coverOptions(state);
      let cover = action.cover;
      if (cover == null) {
        if (options.length > 1) fail('cover-choice-required', `choose a cover save option: ${options.join('|')}`);
        cover = 'none';
      }
      if (!options.includes(cover)) fail('cover-unavailable', `cover option ${cover} not available (${options.join('|')})`);
      const n = state.defence.count;
      const autoCount = cover === 'none' ? 0 : cover === 'double' ? 2 : 1;
      // core/procedures:shoot coverSave: one normal success retained unrolled, counted among the collected dice
      let dice = makeDice('d', n, autoCount, cover === 'crit' ? 'crit' : 'normal', 'cover');
      const values = obtainValues(action.values, rolledCount(dice), rng);
      dice = enterValues(dice, values, state.save, null);
      let next = { ...state, defence: { ...state.defence, cover, dice } };
      next.log = push(next, { event: 'defence-dice', cover, values, count: n });
      return afterDefenceRolled(next);
    }
    case 'allocate': {
      expect('resolve-defence-dice');
      const blocks = action.blocks || [];
      // core/procedures:shoot resolve-defence-dice blocks; Brutal (core/weaponRules:brutal) – crit saves only
      assertAllocation(state.attack.dice, state.defence.dice, blocks, { brutal: state.profile.brutal, twoNormalsBlockCrit: true });
      let next = { ...state };
      next.log = push(next, { event: 'allocate', blocks });
      return resolveAttack(next, blocks);
    }
    case 'hotRoll': {
      expect('hot');
      const [value] = obtainValues(action.value != null ? [action.value] : action.values, 1, rng);
      const h = hotDamage(state.hit, value); // core/weaponRules:hot – uses the modified Hit
      const result = { ...state.result, hot: h };
      if (state.attacker.wounds) {
        const after = state.attacker.wounds.current - h.damage;
        result.attacker = { woundsBefore: state.attacker.wounds.current, woundsAfter: after, incapacitated: after <= 0 };
      }
      let next = { ...state, result, step: 'done', sub: null };
      next.log = push(next, { event: 'hot', ...h });
      return next;
    }
    default:
      return fail('unknown-action', `unknown action ${action.type}`);
  }
}

/** Apply a list of actions in order. */
export function runShoot(state, actions, opts) {
  return actions.reduce((s, a) => applyShoot(s, a, opts), state);
}

/**
 * What the current step expects plus a non-binding suggestion (never applied automatically).
 * @returns {{ step, sub, actions: string[], suggestion?: object, ...info }}
 */
export function shootOptions(state) {
  const { step, sub } = state;
  if (step === 'roll-attack-dice' && sub === 'roll') {
    const max = Math.min(state.attack.accurateMax, state.weapon.atk);
    return { step, sub, actions: ['attackDice'], hit: state.hit, accurateMax: max, suggestion: { type: 'attackDice', accurate: max } };
  }
  if (step === 'roll-attack-dice' && sub === 'reroll') {
    const s = suggestReroll(state.attack.dice, state.attack.rerolls);
    return {
      step, sub, actions: ['reroll', 'endRerolls'],
      sources: usableRerollSources(state.attack.dice, state.attack.rerolls),
      rerollable: rerollableIds(state.attack.dice),
      suggestion: s ? { ...s, side: 'attack' } : { type: 'endRerolls', side: 'attack' },
    };
  }
  if (step === 'roll-attack-dice' && sub === 'retain') {
    const o = retainOptions(state.attack.dice, state.profile, { obscured: state.context.obscured });
    return { step, sub, actions: ['retain'], ...o, suggestion: { type: 'retain', ...suggestRetain(state.attack.dice, state.profile, { obscured: state.context.obscured }) } };
  }
  if (step === 'roll-defence-dice' && sub === 'roll') {
    const cover = coverOptions(state);
    const expected = expectedDamageByCover(state);
    // Suggest the option with the lowest expected damage (ties: normal, double, crit, none – in that order).
    const pref = ['normal', 'double', 'crit', 'none'];
    const best = cover.slice().sort((a, b) => expected[a] - expected[b] || pref.indexOf(a) - pref.indexOf(b))[0];
    return { step, sub, actions: ['defenceDice'], save: state.save, count: state.defence.count, cover, expectedDamage: expected, suggestion: { type: 'defenceDice', cover: best } };
  }
  if (step === 'roll-defence-dice' && sub === 'reroll') {
    const s = suggestReroll(state.defence.dice, state.defence.rerolls);
    return {
      step, sub, actions: ['reroll', 'endRerolls'],
      sources: usableRerollSources(state.defence.dice, state.defence.rerolls),
      rerollable: rerollableIds(state.defence.dice),
      suggestion: s ? { ...s, side: 'defence' } : { type: 'endRerolls', side: 'defence' },
    };
  }
  if (step === 'resolve-defence-dice') {
    const opt = optimalShootAllocation(state);
    return { step, sub, actions: ['allocate'], suggestion: { type: 'allocate', blocks: opt.blocks }, expectedDamage: opt.damage };
  }
  if (step === 'hot') return { step, sub, actions: ['hotRoll'], hit: state.hit };
  return { step, sub, actions: [], result: state.result };
}

/**
 * Expected attack-dice damage (after optimal blocking, ignoring re-rolls) for each cover option, by enumerating all
 * results of the rolled defence dice (≤ 3 dice → ≤ 216 cases). Used only for the cover suggestion.
 */
export function expectedDamageByCover(state) {
  const out = {};
  const n = state.defence.count;
  for (const cover of coverOptions(state)) {
    const autoCount = cover === 'none' ? 0 : cover === 'double' ? 2 : 1;
    const base = makeDice('d', n, autoCount, cover === 'crit' ? 'crit' : 'normal', 'cover')
      .map((d) => (d.auto ? { ...d, kind: d.roll } : d));
    const rolled = n - autoCount;
    const cases = 6 ** rolled;
    let sum = 0;
    for (let c = 0; c < cases; c++) {
      let k = c;
      const values = [];
      for (let i = 0; i < rolled; i++) { values.push((k % 6) + 1); k = Math.floor(k / 6); }
      const dice = enterValues(base, values, state.save, null).map((d) => (d.auto ? d : { ...d, kind: d.roll === 'fail' ? null : d.roll }));
      sum += optimalAllocation({ attack: state.attack.dice, defence: dice, dmg: state.weapon.dmg, brutal: state.profile.brutal }).damage;
    }
    out[cover] = sum / cases;
  }
  return out;
}

/** Optimal allocation for the current shoot state (see optimalAllocation). */
export function optimalShootAllocation(state) {
  return optimalAllocation({
    attack: state.attack.dice,
    defence: state.defence ? state.defence.dice : [],
    dmg: state.weapon.dmg,
    brutal: state.profile.brutal,
    twoNormalsBlockCrit: true,
  });
}

/**
 * Plan the sequences of one Shoot action with Blast or Torrent (core/weaponRules:blast, core/weaponRules:torrent).
 * Target validity and distances are the players' call; this only builds the createShoot inputs.
 * Blast secondaries inherit cover, obscured and the improved cover save from the primary (inheritsCoverObscured);
 * Torrent secondaries use their own context. Hot is rolled once per action: only the last sequence gets hotCheck.
 * @param {{ weapon, attacker?, primary:{target, context?}, secondaries?:{target, context?}[], known? }} p
 * @returns {object[]} createShoot inputs, primary first
 */
export function planShootSequences({ weapon, attacker = {}, primary, secondaries = [], known }) {
  const profile = weaponProfile(parseWeaponRules(weapon.wr || [], known ? { known } : undefined).rules);
  if (secondaries.length && !profile.blast && !profile.torrent) fail('no-secondaries', 'only Blast or Torrent weapons have secondary targets');
  const pctx = primary.context || {};
  const list = [{ weapon, attacker, target: primary.target, context: { ...pctx }, known }];
  for (const s of secondaries) {
    const ctx = { ...(s.context || {}) };
    if (profile.blast) {
      ctx.inCover = !!pctx.inCover;
      ctx.obscured = !!pctx.obscured;
      ctx.improvedCoverSave = !!pctx.improvedCoverSave;
    }
    list.push({ weapon, attacker, target: s.target, context: ctx, known });
  }
  return list.map((inp, i) => ({ ...inp, context: { ...inp.context, hotCheck: i === list.length - 1 } }));
}
