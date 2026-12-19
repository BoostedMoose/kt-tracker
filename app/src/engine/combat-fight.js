// Fight resolver: one Fight action as an explicit step state machine mirroring core/procedures:fight
// (docs/research/core-rules.md §5b). Step 1 (select enemy) and 2 (select weapons) are the caller's input.
//
// Steps (state.step / state.sub):
//   'roll-attack-dice' sub 'roll'   → { type:'attackDice', side, accurate?, values? }        (both sides, any order)
//                      sub 'reroll' → { type:'reroll', side, source, dice?|value?, values? } | { type:'endRerolls', side }
//                      sub 'retain' → { type:'retain', side, punishing?, rending?, severe? }   (both sides)
//   'resolve-attack-dice'           → { type:'strike', side, die, shockDiscard? } | { type:'block', side, die, target }
//                                     only the side in state.turn may act
//   'hot'                           → { type:'hotRoll', side, value? }                         (each side with a Hot weapon)
//   'done'                          → state.result
// side = 'attacker' (the active operative) | 'defender' (the operative that retaliates).
// applyFight(state, action, { rng }) – actions without `values` are rolled with rng. Invalid actions throw CombatError.
//
// Re-roll order: the rules have both players alternate re-rolling one die or passing, initiative player first
// (core/concepts:re-roll simultaneous). The engine accepts re-rolls from either side in any order; the UI guides the order.

import { modifyStat } from './dice.js';
import { parseWeaponRules, weaponProfile, CORE_WEAPON_RULES } from './weapon-rules.js';
import {
  fail, makeDice, enterValues, obtainValues, rolledCount, makeRerollState, applyReroll, usableRerollSources,
  rerollableIds, suggestReroll, retainOptions, applyRetain, suggestRetain,
} from './combat-pool.js';
import { hotDamage } from './combat-hot.js';

export const SIDES = Object.freeze(['attacker', 'defender']);
const opp = (side) => (side === 'attacker' ? 'defender' : 'attacker');

function injuredFromWounds(w) {
  return w.current * 2 < w.max; // core/concepts:injured
}

function makeSide(side, input, known) {
  if (!input || !input.wounds || !Number.isFinite(input.wounds.current) || !Number.isFinite(input.wounds.max)) {
    fail('bad-fighter', `${side}.wounds {current, max} required`);
  }
  const weapon = input.weapon || null;
  if (side === 'attacker' && !weapon) fail('bad-weapon', 'the attacker needs a melee weapon');
  if (weapon) {
    if (!Number.isInteger(weapon.atk) || weapon.atk < 0) fail('bad-weapon', `${side}.weapon.atk must be an integer ≥ 0`);
    if (!Number.isFinite(weapon.hit)) fail('bad-weapon', `${side}.weapon.hit required`);
    if (!Array.isArray(weapon.dmg) || weapon.dmg.length !== 2) fail('bad-weapon', `${side}.weapon.dmg must be [normal, crit]`);
  }
  const { rules, errors } = parseWeaponRules([...(weapon?.wr || []), ...(input.extraWr || [])], { known });
  const profile = weaponProfile(rules);
  const injured = input.injured ?? injuredFromWounds(input.wounds);
  const assists = input.assists | 0;
  // Assist: improve Hit by 1 per assisting operative, no cap (core/procedures:fight assist cap null; OPEN_QUESTIONS C3).
  // Injured: worsen Hit by 1 (core/concepts:injured).
  const hit = weapon
    ? modifyStat(weapon.hit, { improve: assists + (input.hitImprove || 0), worsen: (input.hitWorsen || 0) + (injured ? 1 : 0) })
    : null;
  const sources = [...(input.rerolls || [])];
  if (profile.balanced) sources.push('balanced');
  if (profile.ceaseless) sources.push('ceaseless');
  if (profile.relentless) sources.push('relentless');
  return {
    weapon: weapon ? { name: weapon.name ?? null, atk: weapon.atk, hit: weapon.hit, dmg: [...weapon.dmg], wr: [...(weapon.wr || [])] } : null,
    canRetaliate: !!weapon && input.canRetaliate !== false,
    profile,
    warnings: errors,
    hit,
    assists,
    injured: !!injured,
    wounds: { ...input.wounds },
    woundsBefore: input.wounds.current,
    injuredBefore: injuredFromWounds(input.wounds),
    accurateUsed: null,
    dice: [],
    rolled: false,
    rerolls: makeRerollState(sources),
    retained: false,
    critRetained: false,
    devastating: null,
    shockUsed: false,
    damageDealt: 0,
    hot: null,
  };
}

/**
 * Create a fight.
 * @param {object} input
 * @param {{weapon, wounds:{current,max}, injured?, assists?, hitImprove?, hitWorsen?, rerolls?, extraWr?}} input.attacker
 * @param {{weapon|null, wounds:{current,max}, injured?, assists?, hitImprove?, hitWorsen?, rerolls?, extraWr?, canRetaliate?}} input.defender
 *   An operative that cannot retaliate (no weapon or canRetaliate:false) rolls no dice (core-rules.md §5b step 2).
 * @param {{defenderResolvesFirst?: boolean}} [input.context] killzone exceptions where the defender resolves first.
 */
export function createFight(input) {
  const { attacker, defender, context = {}, known = CORE_WEAPON_RULES } = input || {};
  const a = makeSide('attacker', attacker, known);
  const d = makeSide('defender', defender, known);
  if (!d.canRetaliate) d.rolled = true;
  let state = {
    kind: 'fight',
    procedure: 'core/procedures:fight',
    step: 'roll-attack-dice',
    sub: 'roll',
    context: { defenderResolvesFirst: !!context.defenderResolvesFirst },
    sides: { attacker: a, defender: d },
    turn: null,
    result: null,
    log: [],
  };
  if (!d.canRetaliate) state = markRerollsDone(state, 'defender');
  return state;
}

function setSide(state, side, patch) {
  return { ...state, sides: { ...state.sides, [side]: { ...state.sides[side], ...patch } } };
}

function push(state, entry) {
  return { ...state, log: [...state.log, { step: state.step, ...entry }] };
}

function markRerollsDone(state, side) {
  const s = state.sides[side];
  return setSide(state, side, { rerolls: { ...s.rerolls, done: true } });
}

function unresolved(side) {
  return side.dice.filter((d) => d.kind && !d.resolved);
}

function checkSide(side) {
  if (!SIDES.includes(side)) fail('bad-side', `side must be attacker|defender, got ${side}`);
}

function afterRolls(state) {
  if (!SIDES.every((s) => state.sides[s].rolled)) return state;
  let next = state;
  for (const s of SIDES) if (rerollableIds(next.sides[s].dice).length === 0) next = markRerollsDone(next, s);
  return afterRerolls({ ...next, sub: 'reroll' });
}

function afterRerolls(state) {
  if (!SIDES.every((s) => state.sides[s].rerolls.done)) return state;
  let next = { ...state, sub: 'retain' };
  // A side without dice (cannot retaliate / Atk 0) has nothing to retain.
  for (const s of SIDES) if (next.sides[s].dice.length === 0) next = setSide(next, s, { retained: true });
  return afterRetain(next);
}

function afterRetain(state) {
  if (!SIDES.every((s) => state.sides[s].retained)) return state;
  if (SIDES.some((s) => state.sides[s].wounds.current <= 0)) return finish(state, 'incapacitated');
  const first = state.context.defenderResolvesFirst ? 'defender' : 'attacker';
  const next = { ...state, step: 'resolve-attack-dice', sub: null, turn: null };
  return advanceTurn(next, opp(first));
}

/** After `lastSide` resolved a die, pass the turn (core/procedures:fight alternate; if one side is out, the other continues). */
function advanceTurn(state, lastSide) {
  const other = opp(lastSide);
  if (unresolved(state.sides[other]).length) return { ...state, turn: other };
  if (unresolved(state.sides[lastSide]).length) return { ...state, turn: lastSide };
  return finish(state, 'all-resolved');
}

function finish(state, endedBy) {
  let next = { ...state, turn: null, endedBy };
  const pendingHot = SIDES.filter((s) => {
    const x = next.sides[s];
    // Hot: rolled after using the weapon, by each fighter that used a Hot weapon and is still in the fight.
    return x.profile.hot && x.canRetaliate && x.wounds.current > 0;
  });
  next.result = buildResult(next, endedBy);
  if (pendingHot.length) return { ...next, step: 'hot', sub: null, pendingHot };
  return { ...next, step: 'done', sub: null, pendingHot: [] };
}

function buildResult(state, endedBy) {
  const per = {};
  for (const s of SIDES) {
    const x = state.sides[s];
    const o = state.sides[opp(s)];
    const injured = injuredFromWounds(x.wounds);
    per[s] = {
      woundsBefore: x.woundsBefore,
      woundsAfter: x.wounds.current,
      damageTaken: x.woundsBefore - x.wounds.current,
      damageDealt: o.woundsBefore - o.wounds.current,
      incapacitated: x.wounds.current <= 0,
      injured, // applies after the action (core/concepts:injured appliesAfterCurrentAction)
      becameInjured: injured && !x.injuredBefore && x.wounds.current > 0,
      stunned: !!o.profile.stun && o.critRetained, // core/weaponRules:stun – −1 APL until end of its next activation
      devastatingSplash: x.devastating?.splash ?? null,
      hot: x.hot,
      commandRerolls: x.rerolls.command,
    };
  }
  return { endedBy, ...per };
}

function damage(state, side, amount) {
  const x = state.sides[side];
  return setSide(state, side, { wounds: { ...x.wounds, current: x.wounds.current - amount } });
}

/**
 * Apply one action. Pure: returns a new state.
 */
export function applyFight(state, action, { rng } = {}) {
  if (!action || typeof action.type !== 'string') fail('bad-action', 'action.type required');
  const { step, sub } = state;
  const expect = (s, u) => {
    if (step !== s || (u !== undefined && sub !== u)) fail('wrong-step', `action ${action.type} not allowed in ${step}/${sub}`);
  };
  const side = action.side;
  switch (action.type) {
    case 'attackDice': {
      expect('roll-attack-dice', 'roll');
      checkSide(side);
      const x = state.sides[side];
      if (!x.canRetaliate) fail('cannot-retaliate', `${side} rolls no dice`);
      if (x.rolled) fail('already-rolled', `${side} already rolled`);
      const max = Math.min(x.profile.accurate, x.weapon.atk);
      let acc = action.accurate;
      if (acc == null) {
        if (max > 0) fail('accurate-required', `choose how many Accurate dice to retain (0–${max})`);
        acc = 0;
      }
      if (!Number.isInteger(acc) || acc < 0 || acc > max) fail('accurate-bad-count', `Accurate: 0–${max}`);
      let dice = makeDice(side === 'attacker' ? 'a' : 'd', x.weapon.atk, acc); // core/weaponRules:accurate
      const values = obtainValues(action.values, rolledCount(dice), rng);
      dice = enterValues(dice, values, x.hit, x.profile.lethal); // core/weaponRules:lethal
      let next = setSide(state, side, { dice, accurateUsed: acc, rolled: true });
      next = push(next, { side, event: 'attack-dice', accurate: acc, values });
      return afterRolls(next);
    }
    case 'reroll': {
      expect('roll-attack-dice', 'reroll');
      checkSide(side);
      const x = state.sides[side];
      if (x.rerolls.done) fail('rerolls-ended', `${side} already ended re-rolls`);
      const r = applyReroll(x.dice, x.rerolls, action, { threshold: x.hit, lethal: x.profile.lethal, rng });
      return push(setSide(state, side, { dice: r.dice, rerolls: r.rerolls }), { side, ...r.entry });
    }
    case 'endRerolls': {
      expect('roll-attack-dice', 'reroll');
      checkSide(side);
      return afterRerolls(markRerollsDone(state, side));
    }
    case 'retain': {
      expect('roll-attack-dice', 'retain');
      checkSide(side);
      const x = state.sides[side];
      if (x.retained) fail('already-retained', `${side} already retained`);
      if (action.discard != null) fail('discard-unavailable', 'no obscured in a fight');
      const r = applyRetain(x.dice, x.profile, action, { obscured: false });
      const crits = r.dice.filter((d) => d.kind === 'crit').length;
      // core/weaponRules:devastating – each retained crit immediately inflicts x on the opponent; crit not discarded.
      const dev = x.profile.devastating;
      const devDamage = dev ? dev.x * crits : 0;
      let next = setSide(state, side, {
        dice: r.dice,
        retained: true,
        critRetained: r.critRetained,
        devastating: { damage: devDamage, splash: dev && dev.distance && crits > 0 ? { damage: devDamage, distance: dev.distance } : null },
      });
      for (const e of r.entries) next = push(next, { side, ...e });
      if (devDamage > 0) {
        next = damage(next, opp(side), devDamage);
        next = push(next, { side, event: 'devastating', damage: devDamage, crits, distance: dev.distance ?? null });
      }
      next = push(next, { side, event: 'attack-retained', dice: r.dice.map((d) => ({ id: d.id, kind: d.kind, via: d.via, value: d.value })) });
      return afterRetain(next);
    }
    case 'strike':
    case 'block': {
      expect('resolve-attack-dice');
      checkSide(side);
      if (state.turn !== side) fail('not-your-turn', `it is ${state.turn}'s turn`);
      const me = state.sides[side];
      const other = opp(side);
      const them = state.sides[other];
      const die = me.dice.find((d) => d.id === action.die);
      if (!die || !die.kind || die.resolved) fail('bad-die', `die ${action.die} is not an unresolved success of ${side}`);
      let next = setSide(state, side, { dice: me.dice.map((d) => (d.id === die.id ? { ...d, resolved: action.type } : d)) });
      if (action.type === 'strike') {
        const dmg = me.weapon.dmg[die.kind === 'crit' ? 1 : 0];
        next = damage(next, other, dmg);
        next = push(next, { side, event: 'strike', die: die.id, kind: die.kind, damage: dmg });
        // core/weaponRules:shock – first crit strike in the sequence also discards an unresolved opponent normal
        // (or a crit if they have no normals).
        if (die.kind === 'crit' && me.profile.shock && !me.shockUsed) {
          next = setSide(next, side, { shockUsed: true });
          const open = unresolved(next.sides[other]);
          const normals = open.filter((d) => d.kind === 'normal');
          const pool = normals.length ? normals : open;
          if (pool.length) {
            let victim = pool[0];
            if (action.shockDiscard != null) {
              victim = pool.find((d) => d.id === action.shockDiscard);
              if (!victim) fail('shock-bad-die', normals.length ? 'Shock must discard a normal success' : 'Shock target must be an unresolved success');
            }
            next = setSide(next, other, { dice: next.sides[other].dice.map((d) => (d.id === victim.id ? { ...d, resolved: 'shock' } : d)) });
            next = push(next, { side, event: 'shock', die: victim.id, kind: victim.kind });
          }
        }
        if (next.sides[other].wounds.current <= 0) return finish(next, 'incapacitated'); // fight ends immediately
      } else {
        // core/procedures:fight block: normal blocks normal, crit blocks normal or crit, no 2-normals-block-crit.
        const brutal = them.profile.brutal; // core/weaponRules:brutal – I may only block with crits
        if (brutal && die.kind !== 'crit') fail('brutal-crit-only', 'opponent weapon is Brutal: block only with crits');
        const legal = legalBlockTargets(state, side, die.id);
        if (action.target == null) {
          // Blocking with nothing to block is allowed (core-rules.md §5b) when no success of the opponent can be blocked.
          if (legal.length) fail('block-target-required', 'choose an opponent success to block');
          next = push(next, { side, event: 'block', die: die.id, target: null });
        } else {
          if (!legal.includes(action.target)) fail('block-illegal', `die ${die.id} cannot block ${action.target}`);
          next = setSide(next, other, { dice: next.sides[other].dice.map((d) => (d.id === action.target ? { ...d, resolved: 'blocked' } : d)) });
          next = push(next, { side, event: 'block', die: die.id, target: action.target });
        }
      }
      return advanceTurn(next, side);
    }
    case 'hotRoll': {
      expect('hot');
      checkSide(side);
      if (!state.pendingHot.includes(side)) fail('no-hot-pending', `${side} has no Hot roll pending`);
      const x = state.sides[side];
      const [value] = obtainValues(action.value != null ? [action.value] : action.values, 1, rng);
      const h = hotDamage(x.hit, value); // core/weaponRules:hot
      let next = setSide(state, side, { hot: h, wounds: { ...x.wounds, current: x.wounds.current - h.damage } });
      next = push(next, { side, event: 'hot', ...h });
      const pendingHot = state.pendingHot.filter((s) => s !== side);
      next = { ...next, pendingHot };
      next.result = buildResult(next, state.endedBy);
      if (!pendingHot.length) next = { ...next, step: 'done' };
      return next;
    }
    default:
      return fail('unknown-action', `unknown action ${action.type}`);
  }
}

/**
 * Ids of the opponent's unresolved successes that die `dieId` of `side` may block.
 * Brutal on the opponent's weapon is respected: only a critical success can block then (core/weaponRules:brutal).
 */
export function legalBlockTargets(state, side, dieId) {
  const die = state.sides[side].dice.find((d) => d.id === dieId);
  if (!die || !die.kind) return [];
  if (state.sides[opp(side)].profile.brutal && die.kind !== 'crit') return [];
  return unresolved(state.sides[opp(side)])
    .filter((t) => die.kind === 'crit' || t.kind === 'normal')
    .map((t) => t.id);
}

/** Apply a list of actions in order. */
export function runFight(state, actions, opts) {
  return actions.reduce((s, a) => applyFight(s, a, opts), state);
}

/**
 * Suggest a resolve move for `side` (default: whose turn it is). Heuristic, never applied automatically:
 *  1. If a strike incapacitates the enemy, strike with the weakest die that does it.
 *  2. Else, if the enemy's unresolved successes could incapacitate me, block the most damaging one I can block
 *     (crit target first), using the cheapest legal die (a normal for a normal, a crit for a crit).
 *  3. Else strike with the most damaging die.
 * Returns an action or null.
 */
export function suggestFightMove(state, side = state.turn) {
  if (state.step !== 'resolve-attack-dice' || !side) return null;
  const me = state.sides[side];
  const them = state.sides[opp(side)];
  const mine = unresolved(me);
  if (!mine.length) return null;
  const myDmg = (d) => me.weapon.dmg[d.kind === 'crit' ? 1 : 0];
  const theirDmg = (d) => them.weapon.dmg[d.kind === 'crit' ? 1 : 0];
  const byDmgAsc = [...mine].sort((a, b) => myDmg(a) - myDmg(b) || (a.kind === 'crit') - (b.kind === 'crit'));
  const killer = byDmgAsc.find((d) => myDmg(d) >= them.wounds.current);
  if (killer) return { type: 'strike', side, die: killer.id, reason: 'kills' };
  const theirs = unresolved(them);
  const threat = theirs.reduce((s, d) => s + theirDmg(d), 0);
  if (theirs.length && threat >= me.wounds.current) {
    const targets = [...theirs].sort((a, b) => theirDmg(b) - theirDmg(a) || (b.kind === 'crit') - (a.kind === 'crit'));
    for (const t of targets) {
      const blocker = byDmgAsc
        .filter((d) => legalBlockTargets(state, side, d.id).includes(t.id))
        .sort((a, b) => (a.kind === 'crit') - (b.kind === 'crit'))[0];
      if (blocker) return { type: 'block', side, die: blocker.id, target: t.id, reason: 'prevents-lethal-damage' };
    }
  }
  const best = byDmgAsc[byDmgAsc.length - 1];
  return { type: 'strike', side, die: best.id, reason: 'most-damage' };
}

/** What the current step expects plus non-binding suggestions. */
export function fightOptions(state) {
  const { step, sub } = state;
  if (step === 'roll-attack-dice') {
    const per = {};
    for (const s of SIDES) {
      const x = state.sides[s];
      if (sub === 'roll') {
        if (x.rolled) continue;
        const max = Math.min(x.profile.accurate, x.weapon.atk);
        per[s] = { actions: ['attackDice'], hit: x.hit, accurateMax: max, suggestion: { type: 'attackDice', side: s, accurate: max } };
      } else if (sub === 'reroll') {
        if (x.rerolls.done) continue;
        const r = suggestReroll(x.dice, x.rerolls);
        per[s] = {
          actions: ['reroll', 'endRerolls'],
          sources: usableRerollSources(x.dice, x.rerolls),
          rerollable: rerollableIds(x.dice),
          suggestion: r ? { ...r, side: s } : { type: 'endRerolls', side: s },
        };
      } else if (sub === 'retain') {
        if (x.retained) continue;
        per[s] = { actions: ['retain'], ...retainOptions(x.dice, x.profile), suggestion: { type: 'retain', side: s, ...suggestRetain(x.dice, x.profile) } };
      }
    }
    return { step, sub, sides: per };
  }
  if (step === 'resolve-attack-dice') {
    const me = state.sides[state.turn];
    const dice = unresolved(me).map((d) => ({ id: d.id, kind: d.kind, blockTargets: legalBlockTargets(state, state.turn, d.id) }));
    return { step, sub, turn: state.turn, actions: ['strike', 'block'], dice, suggestion: suggestFightMove(state) };
  }
  if (step === 'hot') return { step, sub, actions: ['hotRoll'], pendingHot: state.pendingHot };
  return { step, sub, actions: [], result: state.result };
}
