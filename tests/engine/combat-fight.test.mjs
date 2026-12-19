// Fight resolver tests. All weapon profiles are invented and fictional (no datacard data, CLAUDE.md rule 2).
// Spec: docs/research/core-rules.md §5b (Fight), §3 (dice), §6 (weapon rules); core/procedures:fight.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  createFight, applyFight, runFight, fightOptions, suggestFightMove, legalBlockTargets, SIDES, CombatError,
} from '../../app/src/engine/combat.js';

const blade = (wr = [], o = {}) => ({ name: 'Knochenklinge (fiktiv)', atk: 4, hit: 3, dmg: [4, 5], wr, ...o });
const knife = (wr = [], o = {}) => ({ name: 'Rostmesser (fiktiv)', atk: 3, hit: 4, dmg: [3, 4], wr, ...o });
const W = (current, max = 12) => ({ current, max });
const throwsCode = (fn, code) => assert.throws(fn, (e) => e instanceof CombatError && e.code === code);

function mkFight({ a = blade(), d = knife(), aw = W(12), dw = W(12), aOpts = {}, dOpts = {}, context } = {}) {
  return createFight({ attacker: { weapon: a, wounds: aw, ...aOpts }, defender: { weapon: d, wounds: dw, ...dOpts }, context });
}

/** roll both, end re-rolls, retain both */
function toResolve(f, aVals, dVals, retain = {}) {
  let s = applyFight(f, { type: 'attackDice', side: 'attacker', values: aVals, ...(retain.accA != null ? { accurate: retain.accA } : {}) });
  if (s.sides.defender.canRetaliate) s = applyFight(s, { type: 'attackDice', side: 'defender', values: dVals });
  for (const side of SIDES) if (s.sub === 'reroll' && !s.sides[side].rerolls.done) s = applyFight(s, { type: 'endRerolls', side });
  for (const side of SIDES) if (s.sub === 'retain' && !s.sides[side].retained) s = applyFight(s, { type: 'retain', side, ...(retain[side] || {}) });
  return s;
}
const strike = (side, die, extra = {}) => ({ type: 'strike', side, die, ...extra });
const block = (side, die, target) => ({ type: 'block', side, die, target });

describe('fight: rolling (core/procedures:fight roll-attack-dice)', () => {
  test('both roll; success/crit/fail as in shooting', () => {
    const s = toResolve(mkFight(), [5, 3, 1, 2], [4, 6, 2]);
    assert.deepEqual(s.sides.attacker.dice.map((d) => d.kind), ['normal', 'normal', null, null]);
    assert.deepEqual(s.sides.defender.dice.map((d) => d.kind), ['normal', 'crit', null]);
    assert.equal(s.step, 'resolve-attack-dice');
    assert.equal(s.turn, 'attacker');
  });

  test('assists improve Hit by 1 each, no cap, for both sides (core/procedures:fight assist cap null; C3)', () => {
    const s = mkFight({ aOpts: { assists: 2 }, dOpts: { assists: 4 } });
    assert.equal(s.sides.attacker.hit, 1);
    assert.equal(s.sides.defender.hit, 0);
    const r = applyFight(s, { type: 'attackDice', side: 'defender', values: [1, 2, 1] });
    assert.deepEqual(r.sides.defender.dice.map((d) => d.roll), ['fail', 'normal', 'fail']); // 1 always fails
  });

  test('injured worsens Hit by 1 (core/concepts:injured), combined with assists', () => {
    assert.equal(mkFight({ aw: W(5, 12) }).sides.attacker.hit, 4);
    assert.equal(mkFight({ aw: W(5, 12), aOpts: { assists: 1 } }).sides.attacker.hit, 3);
    assert.equal(mkFight({ aw: W(6, 12) }).sides.attacker.hit, 3); // 6*2 = 12 → not injured
  });

  test('re-rolls per side, once per die (core/concepts:re-roll)', () => {
    let s = mkFight({ a: blade(['balanced']), d: knife(['relentless']) });
    s = applyFight(s, { type: 'attackDice', side: 'attacker', values: [1, 3, 3, 3] });
    s = applyFight(s, { type: 'attackDice', side: 'defender', values: [1, 1, 4] });
    assert.equal(s.sub, 'reroll');
    s = applyFight(s, { type: 'reroll', side: 'attacker', source: 'balanced', dice: ['a0'], values: [6] });
    s = applyFight(s, { type: 'reroll', side: 'defender', source: 'relentless', dice: ['d0', 'd1'], values: [5, 2] });
    throwsCode(() => applyFight(s, { type: 'reroll', side: 'attacker', source: 'command', dice: ['a0'], values: [1] }), 'reroll-twice');
    s = applyFight(s, { type: 'endRerolls', side: 'attacker' });
    throwsCode(() => applyFight(s, { type: 'reroll', side: 'attacker', source: 'command', dice: ['a1'], values: [1] }), 'rerolls-ended');
    s = applyFight(s, { type: 'endRerolls', side: 'defender' });
    assert.equal(s.sub, 'retain');
    assert.equal(s.sides.attacker.dice[0].roll, 'crit');
  });

  test('Lethal, Rending, Severe, Punishing work in melee too (core/weaponRules)', () => {
    const s = toResolve(mkFight({ a: blade(['lethal:5', 'rending']), d: knife(['severe']) }), [5, 3, 1, 1], [4, 1, 1], {
      attacker: { rending: 'a1' }, defender: { severe: 'd0' },
    });
    assert.deepEqual(s.sides.attacker.dice.map((d) => d.kind), ['crit', 'crit', null, null]);
    assert.deepEqual(s.sides.defender.dice.map((d) => d.kind), ['crit', null, null]);
  });

  test('Accurate in melee is an explicit choice', () => {
    const f = mkFight({ a: blade(['accurate:1']) });
    throwsCode(() => applyFight(f, { type: 'attackDice', side: 'attacker', values: [1, 1, 1, 1] }), 'accurate-required');
    const s = applyFight(f, { type: 'attackDice', side: 'attacker', accurate: 1, values: [1, 1, 1] });
    assert.equal(s.sides.attacker.dice[0].roll, 'normal');
  });
});

describe('fight: resolving (core/procedures:fight resolve-attack-dice)', () => {
  test('alternate starting with the attacker; strikes inflict Dmg', () => {
    let s = toResolve(mkFight(), [5, 3, 1, 2], [4, 6, 2]);
    throwsCode(() => applyFight(s, strike('defender', 'd1')), 'not-your-turn');
    s = applyFight(s, strike('attacker', 'a0'));
    assert.equal(s.sides.defender.wounds.current, 8);
    assert.equal(s.turn, 'defender');
    s = applyFight(s, strike('defender', 'd1'));
    assert.equal(s.sides.attacker.wounds.current, 8);
    s = applyFight(s, strike('attacker', 'a1'));
    s = applyFight(s, strike('defender', 'd0'));
    assert.equal(s.step, 'done');
    assert.equal(s.result.endedBy, 'all-resolved');
    assert.equal(s.result.attacker.woundsAfter, 5);
    assert.equal(s.result.defender.woundsAfter, 4);
    assert.equal(s.result.attacker.injured, true);
    assert.equal(s.result.attacker.becameInjured, true);
  });

  test('when one side has no dice left, the other resolves the rest', () => {
    let s = toResolve(mkFight(), [3, 3, 3, 1], [4, 1, 1]);
    s = applyFight(s, strike('attacker', 'a0'));
    s = applyFight(s, strike('defender', 'd0'));
    s = applyFight(s, strike('attacker', 'a1'));
    assert.equal(s.turn, 'attacker');
    s = applyFight(s, strike('attacker', 'a2'));
    assert.equal(s.step, 'done');
    assert.equal(s.result.defender.woundsAfter, 0);
  });

  test('the defender resolves first in killzone exceptions (context.defenderResolvesFirst)', () => {
    const s = toResolve(mkFight({ context: { defenderResolvesFirst: true } }), [3, 1, 1, 1], [4, 1, 1]);
    assert.equal(s.turn, 'defender');
  });

  test('blocking: normal blocks normal, crit blocks either, a normal can never block a crit in melee', () => {
    let s = toResolve(mkFight(), [6, 3, 1, 1], [4, 6, 1]);
    throwsCode(() => applyFight(s, block('attacker', 'a1', 'd1')), 'block-illegal');
    assert.deepEqual(legalBlockTargets(s, 'attacker', 'a1'), ['d0']);
    assert.deepEqual(legalBlockTargets(s, 'attacker', 'a0'), ['d0', 'd1']);
    s = applyFight(s, block('attacker', 'a0', 'd1'));
    assert.equal(s.sides.defender.dice[1].resolved, 'blocked');
    // blocked die cannot be used any more
    throwsCode(() => applyFight(s, strike('defender', 'd1')), 'bad-die');
    s = applyFight(s, block('defender', 'd0', 'a1'));
    assert.equal(s.step, 'done');
    assert.equal(s.result.attacker.damageTaken, 0);
    assert.equal(s.result.defender.damageTaken, 0);
  });

  test('a block may cancel nothing only when there is nothing it could block (core-rules.md §5b)', () => {
    let s = toResolve(mkFight(), [3, 3, 1, 1], [4, 1, 1]);
    throwsCode(() => applyFight(s, block('attacker', 'a0', null)), 'block-target-required');
    s = applyFight(s, block('attacker', 'a0', 'd0'));
    // defender has nothing left; attacker may "block" with nothing to avoid finishing the enemy
    s = applyFight(s, block('attacker', 'a1', null));
    assert.equal(s.step, 'done');
    assert.equal(s.result.defender.damageTaken, 0);
  });

  test('the fight ends immediately when an operative is incapacitated', () => {
    let s = toResolve(mkFight({ dw: W(4, 8) }), [3, 3, 1, 1], [6, 6, 6]);
    s = applyFight(s, strike('attacker', 'a0'));
    assert.equal(s.step, 'done');
    assert.equal(s.result.endedBy, 'incapacitated');
    assert.equal(s.result.defender.incapacitated, true);
    assert.equal(s.result.attacker.damageTaken, 0); // defender's crits never resolved
  });

  test('Brutal: the opponent can only block with crits (core/weaponRules:brutal)', () => {
    let t =toResolve(mkFight({ a: blade(['brutal']) }), [3, 3, 1, 1], [4, 6, 1]);
    t = applyFight(t, strike('attacker', 'a0'));
    throwsCode(() => applyFight(t, block('defender', 'd0', 'a1')), 'brutal-crit-only');
    assert.deepEqual(legalBlockTargets(t, 'defender', 'd0'), []);
    t = applyFight(t, block('defender', 'd1', 'a1'));
    assert.equal(t.sides.attacker.dice[1].resolved, 'blocked');
  });

  test('Shock: first crit strike also discards an unresolved normal of the opponent (core/weaponRules:shock)', () => {
    let s = toResolve(mkFight({ a: blade(['shock']) }), [6, 6, 1, 1], [4, 5, 6]);
    s = applyFight(s, strike('attacker', 'a0'));
    assert.equal(s.sides.defender.dice[0].resolved, 'shock');
    assert.equal(s.sides.defender.dice[2].resolved, undefined); // the crit is kept while normals exist
    s = applyFight(s, strike('defender', 'd1'));
    s = applyFight(s, strike('attacker', 'a1')); // second crit strike: no further discard
    assert.equal(s.sides.defender.dice[2].resolved, undefined);
    assert.equal(s.turn, 'defender');
  });

  test('Shock discards a crit if the opponent has no normals; the discard can be chosen', () => {
    let s = toResolve(mkFight({ a: blade(['shock']) }), [6, 3, 1, 1], [6, 1, 1]);
    s = applyFight(s, strike('attacker', 'a0'));
    assert.equal(s.sides.defender.dice[0].resolved, 'shock');
    assert.equal(s.turn, 'attacker'); // defender has nothing left
    let t = toResolve(mkFight({ a: blade(['shock']) }), [6, 1, 1, 1], [4, 5, 6]);
    t = applyFight(t, strike('attacker', 'a0', { shockDiscard: 'd1' }));
    assert.equal(t.sides.defender.dice[1].resolved, 'shock');
    throwsCode(() => applyFight(toResolve(mkFight({ a: blade(['shock']) }), [6, 1, 1, 1], [4, 5, 6]), strike('attacker', 'a0', { shockDiscard: 'd2' })), 'shock-bad-die');
  });

  test('Devastating applies on retain, the crit still strikes (core/weaponRules:devastating)', () => {
    let s = toResolve(mkFight({ a: blade(['devastating:2']) }), [6, 1, 1, 1], [1, 1, 1]);
    assert.equal(s.sides.defender.wounds.current, 10);
    s = applyFight(s, strike('attacker', 'a0'));
    assert.equal(s.result.defender.woundsAfter, 5);
  });

  test('Devastating that incapacitates ends the fight before resolving', () => {
    const s = toResolve(mkFight({ a: blade(['devastating:3']), dw: W(3, 8) }), [6, 1, 1, 1], [6, 6, 6]);
    assert.equal(s.step, 'done');
    assert.equal(s.result.endedBy, 'incapacitated');
  });

  test('Stun: a retained crit stuns the opponent (core/weaponRules:stun)', () => {
    let s = toResolve(mkFight({ a: blade(['stun']), d: knife(['stun']) }), [6, 1, 1, 1], [4, 1, 1]);
    s = runFight(s, [strike('attacker', 'a0'), strike('defender', 'd0')]);
    assert.equal(s.result.defender.stunned, true);
    assert.equal(s.result.attacker.stunned, false);
  });

  test('Hot: each fighter with a Hot weapon rolls after the fight (core/weaponRules:hot)', () => {
    let s = toResolve(mkFight({ a: blade(['hot']) }), [3, 1, 1, 1], [1, 1, 1]);
    s = applyFight(s, strike('attacker', 'a0'));
    assert.equal(s.step, 'hot');
    assert.deepEqual(s.pendingHot, ['attacker']);
    throwsCode(() => applyFight(s, { type: 'hotRoll', side: 'defender', value: 1 }), 'no-hot-pending');
    s = applyFight(s, { type: 'hotRoll', side: 'attacker', value: 2 });
    assert.equal(s.step, 'done');
    assert.equal(s.result.attacker.hot.damage, 4);
    assert.equal(s.result.attacker.woundsAfter, 8);
  });

  test('an operative that cannot retaliate rolls no dice', () => {
    let s = mkFight({ d: null });
    throwsCode(() => applyFight(s, { type: 'attackDice', side: 'defender', values: [1, 1, 1] }), 'cannot-retaliate');
    s = toResolve(s, [3, 3, 1, 1]);
    s = runFight(s, [strike('attacker', 'a0'), strike('attacker', 'a1')]);
    assert.equal(s.result.defender.damageTaken, 8);
  });

  test('state stays JSON-serialisable', () => {
    const s = toResolve(mkFight({ a: blade(['shock', 'devastating:1@2']) }), [6, 3, 1, 1], [4, 1, 1]);
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
    assert.deepEqual(s.sides.attacker.devastating.splash, { damage: 1, distance: 2 });
  });
});

describe('fight: suggestFightMove (heuristic)', () => {
  test('strike if it incapacitates, with the weakest sufficient die', () => {
    const s = toResolve(mkFight({ dw: W(4, 8) }), [6, 3, 1, 1], [6, 1, 1]);
    assert.deepEqual(suggestFightMove(s), { type: 'strike', side: 'attacker', die: 'a1', reason: 'kills' });
  });

  test('block the most damaging enemy success when the enemy could incapacitate me', () => {
    const s = toResolve(mkFight({ aw: W(7, 12) }), [6, 3, 1, 1], [4, 6, 1]); // threat 3+4 = 7 ≥ 7
    assert.deepEqual(suggestFightMove(s), { type: 'block', side: 'attacker', die: 'a0', target: 'd1', reason: 'prevents-lethal-damage' });
  });

  test('otherwise strike with the most damaging die; suggestion is never applied automatically', () => {
    const s = toResolve(mkFight(), [6, 3, 1, 1], [4, 1, 1]);
    assert.deepEqual(suggestFightMove(s), { type: 'strike', side: 'attacker', die: 'a0', reason: 'most-damage' });
    assert.equal(s.turn, 'attacker');
    assert.equal(fightOptions(s).suggestion.die, 'a0');
  });

  test('fightOptions lists per-side expectations during rolling', () => {
    const o = fightOptions(mkFight({ a: blade(['accurate:1']) }));
    assert.equal(o.sides.attacker.accurateMax, 1);
    assert.equal(o.sides.defender.accurateMax, 0);
  });
});
