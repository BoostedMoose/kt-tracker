// Interaction audit of the combat engine: one describe per checklist item (rules that influence each other).
// All weapon profiles are invented and fictional (no datacard data, CLAUDE.md rule 2).
// Sources cited per test:
//   [CR]   docs/research/core-rules.md (section given)
//   [LITE] official Kill Team Lite Rules, Jul 2025 (local/sources/gw/*lite_rules*.txt), Shoot/Fight/Weapon rules
//   [LOG]  official Core Rules Update Log / Rules Commentary, Nov '26 (local/sources/gw/*core_rules_update_log*.txt)
//   [EQ]   official Universal Equipment, Nov '26
//   [OQ]   docs/OPEN_QUESTIONS.md (logged interpretation, pinned here so a change is deliberate)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  createShoot, applyShoot, runShoot, shootOptions, planShootSequences, defenceDiceCount, coverOptions,
  createFight, applyFight, runFight, fightOptions, legalBlockTargets, SIDES,
  optimalAllocation, validateAllocation, allocationDamage, retainOptions, hotDamage, CombatError,
} from '../../app/src/engine/combat.js';
import { weaponProfile } from '../../app/src/engine/weapon-rules.js';

const gun = (wr = [], o = {}) => ({ name: 'Funkenwerfer (fiktiv)', atk: 4, hit: 4, dmg: [3, 4], wr, ...o });
const tgt = (o = {}) => ({ save: 4, wounds: { current: 12, max: 12 }, order: 'engage', ...o });
const mk = (wr, o = {}) => createShoot({ weapon: gun(wr, o.weapon), attacker: o.attacker, target: tgt(o.target), context: o.context });
const throwsCode = (fn, code) => assert.throws(fn, (e) => e instanceof CombatError && e.code === code);
const kinds = (dice) => dice.map((d) => d.kind);

/** roll attack dice, end re-rolls, retain */
function toDefence(s, values, retain = {}, accurate) {
  s = applyShoot(s, { type: 'attackDice', values, ...(accurate != null ? { accurate } : {}) });
  if (s.sub === 'reroll') s = applyShoot(s, { type: 'endRerolls', side: 'attack' });
  return applyShoot(s, { type: 'retain', ...retain });
}
/** roll defence dice and end re-rolls; stops at the allocation step (or later if nothing can block) */
function toAllocate(s, values, cover) {
  s = applyShoot(s, { type: 'defenceDice', values, ...(cover ? { cover } : {}) });
  if (s.step === 'roll-defence-dice' && s.sub === 'reroll') s = applyShoot(s, { type: 'endRerolls', side: 'defence' });
  return s;
}

const blade = (wr = [], o = {}) => ({ name: 'Splitterklinge (fiktiv)', atk: 4, hit: 3, dmg: [4, 5], wr, ...o });
const club = (wr = [], o = {}) => ({ name: 'Schrottkeule (fiktiv)', atk: 3, hit: 4, dmg: [3, 4], wr, ...o });
const W = (current, max = 12) => ({ current, max });
function mkFight({ a = blade(), d = club(), aw = W(12), dw = W(12), aOpts = {}, dOpts = {}, context } = {}) {
  return createFight({ attacker: { weapon: a, wounds: aw, ...aOpts }, defender: { weapon: d, wounds: dw, ...dOpts }, context });
}
function toResolve(f, aVals, dVals, retain = {}) {
  let s = applyFight(f, { type: 'attackDice', side: 'attacker', values: aVals });
  if (s.sides.defender.canRetaliate) s = applyFight(s, { type: 'attackDice', side: 'defender', values: dVals });
  for (const side of SIDES) if (s.sub === 'reroll' && !s.sides[side].rerolls.done) s = applyFight(s, { type: 'endRerolls', side });
  for (const side of SIDES) if (s.sub === 'retain' && !s.sides[side].retained) s = applyFight(s, { type: 'retain', side, ...(retain[side] || {}) });
  return s;
}
const strike = (side, die, extra = {}) => ({ type: 'strike', side, die, ...extra });
const block = (side, die, target) => ({ type: 'block', side, die, target });

// ---------------------------------------------------------------------------------------------------------------
describe('1. Shoot: roll → re-rolls → retain; Accurate', () => {
  test('re-rolls come before retaining, in any order of sources; no die is ever re-rolled twice, whatever the source', () => {
    // [CR §3 Re-roll rules] never more than once per die; re-rolled before retained. [LITE] Command Re-roll: one die.
    let s = applyShoot(mk(['balanced', 'ceaseless', 'relentless'], { context: { ammoResupply: true } }), { type: 'attackDice', values: [1, 2, 2, 3] });
    s = applyShoot(s, { type: 'reroll', side: 'attack', source: 'command', dice: ['a0'], values: [1] });
    // the new result stands even if it is no better; no other source may touch that die again
    for (const source of ['balanced', 'relentless', 'ammo-resupply', 'command']) {
      throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source, dice: ['a0'], values: [6] }), 'reroll-twice');
    }
    s = applyShoot(s, { type: 'reroll', side: 'attack', source: 'balanced', dice: ['a1'], values: [2] });
    // Ceaseless on "2": a1 shows 2 again but was already re-rolled, so only a2 is rolled (1 value expected)
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'ceaseless', value: 2, values: [5, 5] }), 'bad-dice-values');
    s = applyShoot(s, { type: 'reroll', side: 'attack', source: 'ceaseless', value: 2, values: [5] });
    assert.deepEqual(s.attack.dice.map((d) => d.value), [1, 2, 5, 3]);
    assert.deepEqual(shootOptions(s).rerollable, ['a3']);
    throwsCode(() => applyShoot(s, { type: 'retain' }), 'wrong-step'); // retaining needs endRerolls first
    s = applyShoot(s, { type: 'endRerolls', side: 'attack' });
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'relentless', dice: ['a3'], values: [6] }), 'wrong-step');
  });

  test('Accurate dice are part of the Atk total, are normal successes with no value and cannot be re-rolled', () => {
    // [LITE] Accurate x: retain up to x attack dice as normal successes without rolling them.
    // [LOG] commentary: auto-retained dice cannot be re-rolled and have no numerical result.
    let s = applyShoot(mk(['accurate:2', 'relentless', 'lethal:2']), { type: 'attackDice', accurate: 2, values: [1, 1] });
    assert.equal(s.attack.dice.length, 4); // Atk 4 = 2 Accurate + 2 rolled
    assert.deepEqual(s.attack.dice.map((d) => [d.auto, d.value, d.roll]), [[true, null, 'normal'], [true, null, 'normal'], [false, 1, 'fail'], [false, 1, 'fail']]);
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'relentless', dice: ['a0'], values: [6] }), 'reroll-auto-die');
    // no value → Lethal 2+ cannot make an Accurate die a crit
    s = applyShoot(applyShoot(s, { type: 'endRerolls', side: 'attack' }), { type: 'retain' });
    assert.deepEqual(kinds(s.attack.dice), ['normal', 'normal', null, null]);
  });

  test('several Accurate instances (printed + printed, printed + Vantage) are one Accurate 2', () => {
    // [LITE] "more than one instance of Accurate x: you can treat it as one instance of Accurate 2 instead"; [OQ C9]
    assert.equal(weaponProfile(['accurate:1', 'accurate:1']).accurate, 2);
    assert.equal(weaponProfile(['accurate:1', 'accurate:1', 'accurate:2']).accurate, 2);
    assert.equal(mk(['accurate:2'], { context: { vantageAccurate: 2 } }).attack.accurateMax, 2);
    assert.equal(mk(['accurate:1'], { context: { vantageAccurate: 1 } }).attack.accurateMax, 2);
    throwsCode(() => applyShoot(mk(['accurate:2'], { context: { vantageAccurate: 2 } }), { type: 'attackDice', accurate: 3, values: [1] }), 'accurate-bad-count');
    // "can … instead" is an option: it never lowers a single higher x (hypothetical Accurate 3)
    assert.equal(weaponProfile(['accurate:3', 'accurate:1']).accurate, 3);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('2. Lethal with Rending, Punishing, Severe', () => {
  test('a Lethal crit counts as a retained crit: it enables Rending and Punishing and switches Severe off', () => {
    // [LITE] Lethal x+: successes ≥ x are critical. Rending/Punishing: "if you retain any critical successes".
    // Severe: "if you don't retain any critical successes".
    let s = applyShoot(mk(['lethal:5', 'rending', 'punishing', 'severe']), { type: 'attackDice', values: [5, 4, 4, 2] });
    s = applyShoot(s, { type: 'endRerolls', side: 'attack' });
    const o = shootOptions(s);
    assert.equal(o.rending.available, true);
    assert.equal(o.punishing.available, true);
    assert.deepEqual([o.severe.available, o.severe.reason], [false, 'crit-retained']);
    s = applyShoot(s, { type: 'retain', rending: 'a1', punishing: 'a3' });
    assert.deepEqual(kinds(s.attack.dice), ['crit', 'crit', 'normal', 'normal']);
    throwsCode(() => runShoot(mk(['lethal:5', 'severe']), [{ type: 'attackDice', values: [5, 4, 4, 2] }, { type: 'endRerolls' }, { type: 'retain', severe: 'a1' }]), 'severe-unavailable');
  });

  test('after Severe: Punishing and Rending do not take effect, Devastating, Piercing Crits and Stun do', () => {
    // [LOG] Appendix, Weapon rules, Severe: "The Devastating and Piercing Crits weapon rules still take effect, but
    // Punishing and Rending don't." Stun needs "any retained critical success" [LITE]; the Severe die is one.
    const wr = ['severe', 'punishing', 'rending', 'devastating:2', 'piercing-crits:1', 'stun'];
    for (const extra of [{ punishing: 'a2' }, { rending: 'a1' }]) {
      throwsCode(() => toDefence(mk(wr), [4, 5, 2, 1], { severe: 'a0', ...extra }), `${Object.keys(extra)[0]}-unavailable`);
    }
    const s = toDefence(mk(wr), [4, 5, 2, 1], { severe: 'a0' });
    assert.deepEqual(kinds(s.attack.dice), ['crit', 'normal', null, null]);
    assert.equal(s.devastating.damage, 2);
    assert.equal(s.defence.count, 2); // Piercing Crits 1
    assert.equal(toAllocate(s, [1, 1]).result.stun, true); // no save succeeded: resolved straight away
  });

  test('Severe is the attacker\'s choice and needs a normal success; without any success nothing happens', () => {
    // [LITE] Severe: "you can change one of your normal successes".
    const s = applyShoot(applyShoot(mk(['severe']), { type: 'attackDice', values: [1, 2, 3, 3] }), { type: 'endRerolls' });
    assert.equal(shootOptions(s).severe.available, false);
    const unused = toDefence(mk(['severe', 'piercing-crits:2']), [4, 4, 1, 1], {});
    assert.equal(unused.attack.critRetained, false);
    assert.equal(unused.defence.count, 3);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('3. Rending + Punishing, 1s and 6s, injured vs Lethal', () => {
  test('one retained crit enables both; Punishing turns a fail (even a 1) into a normal, Rending a different normal into a crit', () => {
    // [LITE] Punishing: retain one of your fails as a normal success. Rending: retain one normal as a critical.
    // [LOG] a die can only be retained once → Rending cannot upgrade the die Punishing retained ([OQ C8]).
    let s = applyShoot(applyShoot(mk(['rending', 'punishing']), { type: 'attackDice', values: [6, 4, 1, 2] }), { type: 'endRerolls' });
    throwsCode(() => applyShoot(s, { type: 'retain', punishing: 'a2', rending: 'a2' }), 'rending-bad-die');
    s = applyShoot(s, { type: 'retain', punishing: 'a2', rending: 'a1' });
    assert.deepEqual(kinds(s.attack.dice), ['crit', 'crit', 'normal', null]);
    assert.equal(s.attack.dice[2].value, 1); // [LOG] the numerical result does not change
  });

  test('without a retained crit neither applies; with only a crit and fails Rending has no die', () => {
    let s = applyShoot(applyShoot(mk(['rending', 'punishing']), { type: 'attackDice', values: [5, 4, 1, 2] }), { type: 'endRerolls' });
    assert.deepEqual([shootOptions(s).rending.reason, shootOptions(s).punishing.reason], ['no-crit-retained', 'no-crit-retained']);
    s = applyShoot(applyShoot(mk(['rending', 'punishing']), { type: 'attackDice', values: [6, 3, 1, 2] }), { type: 'endRerolls' });
    assert.equal(shootOptions(s).rending.available, false);
    assert.equal(shootOptions(s).punishing.available, true);
  });

  test('1 always fails, 6 is always a critical success, whatever the Hit stat', () => {
    // [LITE] Shoot: "results of 6 are always successes and are critical … results of 1 are always a fail".
    const worse = applyShoot(mk([], { weapon: { hit: 6 }, attacker: { injured: true, hitWorsen: 1 } }), { type: 'attackDice', values: [6, 5, 6, 1] });
    assert.equal(worse.hit, 8);
    assert.deepEqual(worse.attack.dice.map((d) => d.roll), ['crit', 'fail', 'crit', 'fail']);
    const better = applyShoot(mk([], { weapon: { hit: 2 }, attacker: { hitImprove: 2 } }), { type: 'attackDice', values: [1, 2, 3, 6] });
    assert.deepEqual(better.attack.dice.map((d) => d.roll), ['fail', 'normal', 'normal', 'crit']);
  });

  test('Lethal only upgrades SUCCESSES: an injured operative\'s worsened Hit can put a result below Hit but above Lethal → fail', () => {
    // [LITE] Lethal x+: "Your successes equal to or greater than x are critical successes"; Damage: injured → worsen
    // the Hit stat of their weapons by 1. Hit 5+ injured = 6+, Lethal 5+: a 5 is no success, so no crit.
    const s = applyShoot(mk(['lethal:5'], { weapon: { hit: 5 }, attacker: { injured: true } }), { type: 'attackDice', values: [5, 6, 4, 5] });
    assert.deepEqual(s.attack.dice.map((d) => d.roll), ['fail', 'crit', 'fail', 'fail']);
    // Hit 4+ injured = 5+, Lethal 5+: every success is a crit
    const t = applyShoot(mk(['lethal:5'], { attacker: { injured: true } }), { type: 'attackDice', values: [5, 6, 4, 2] });
    assert.deepEqual(t.attack.dice.map((d) => d.roll), ['crit', 'crit', 'fail', 'fail']);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('4. Piercing, Piercing Crits, cover save, Saturate, smoke', () => {
  test('Piercing Crits counts crits created by Rending and Severe, and a rolled 6', () => {
    // [LITE] Piercing Crits x: "only comes into effect if you retain any critical successes".
    assert.equal(toDefence(mk(['piercing-crits:1']), [6, 1, 1, 1]).defence.count, 2);
    assert.equal(toDefence(mk(['piercing-crits:1', 'severe']), [4, 1, 1, 1], { severe: 'a0' }).defence.count, 2);
    assert.equal(toDefence(mk(['piercing-crits:1', 'lethal:5']), [5, 1, 1, 1]).defence.count, 2);
    assert.equal(toDefence(mk(['piercing-crits:1']), [5, 4, 1, 1]).defence.count, 3);
  });

  test('Piercing x and Piercing Crits y on one weapon: the larger applies, they do not add up', () => {
    // [OQ C9] logged interpretation (sources do not address stacking).
    assert.equal(toDefence(mk(['piercing:1', 'piercing-crits:2']), [6, 4, 1, 1]).defence.count, 1);
    assert.equal(toDefence(mk(['piercing:1', 'piercing-crits:2']), [5, 4, 1, 1]).defence.count, 2);
    assert.equal(toDefence(mk(['piercing:2', 'piercing-crits:1']), [6, 4, 1, 1]).defence.count, 1);
  });

  test('the cover save is one of the collected dice: after Piercing 1 the defender rolls only one more die', () => {
    // [LITE] Shoot 4: "the Defender can retain one of their defence dice as a normal success without rolling it".
    let s = toDefence(mk(['piercing:1'], { context: { inCover: true } }), [4, 4, 1, 1]);
    assert.deepEqual(coverOptions(s), ['none', 'normal']);
    throwsCode(() => applyShoot(s, { type: 'defenceDice', cover: 'normal', values: [5, 5] }), 'bad-dice-values');
    s = applyShoot(s, { type: 'defenceDice', cover: 'normal', values: [1] });
    assert.deepEqual(s.defence.dice.map((d) => [d.auto, d.roll]), [[true, 'normal'], [false, 'fail']]);
  });

  test('Piercing that leaves no defence dice leaves no die to retain as a cover save', () => {
    // [LITE] the cover save is "one of their defence dice"; Piercing: "collects x less defence dice".
    let s = toDefence(mk(['piercing:3'], { context: { inCover: true, improvedCoverSave: true } }), [4, 4, 1, 1]);
    assert.equal(s.defence.count, 0);
    assert.deepEqual(coverOptions(s), ['none']);
    throwsCode(() => applyShoot(s, { type: 'defenceDice', cover: 'normal', values: [] }), 'cover-unavailable');
    s = applyShoot(s, { type: 'defenceDice', values: [] });
    assert.equal(s.result.damage, 6);
  });

  test('improved cover save with fewer dice than it would retain: one die left → no second cover save', () => {
    // [CR §4d Vantage] improved cover save: retain it as a critical success, or retain one additional cover save.
    const s = toDefence(mk(['piercing:2'], { context: { inCover: true, improvedCoverSave: true } }), [4, 4, 1, 1]);
    assert.equal(s.defence.count, 1);
    assert.deepEqual(coverOptions(s), ['none', 'normal', 'crit']);
    throwsCode(() => applyShoot(s, { type: 'defenceDice', cover: 'double', values: [] }), 'cover-unavailable');
  });

  test('Saturate: no cover save of any kind, but the defence dice are still rolled; Seek alone keeps the cover save', () => {
    // [LITE] Saturate: "The defender cannot retain cover saves." Seek: "it doesn't remove their cover save".
    const sat = toDefence(mk(['saturate'], { context: { inCover: true, improvedCoverSave: true } }), [4, 4, 1, 1]);
    assert.deepEqual(coverOptions(sat), ['none']);
    assert.equal(sat.defence.count, 3);
    const seek = toDefence(mk(['seek'], { context: { inCover: true } }), [4, 4, 1, 1]);
    assert.deepEqual(coverOptions(seek), ['none', 'normal']);
  });

  test('smoke: exactly Piercing 2 / Piercing Crits 2 become 1; other values are untouched', () => {
    // [EQ] Smoke Grenade (Nov '26): "weapons with the Piercing 2 or Piercing Crits 2 weapon rule have the Piercing 1
    // or Piercing Crits 1 weapon rule (respectively) instead, unless they're within 2\" of each other."
    assert.equal(defenceDiceCount(weaponProfile(['piercing:2']), false, true), 2);
    assert.equal(defenceDiceCount(weaponProfile(['piercing-crits:2']), true, true), 2);
    assert.equal(defenceDiceCount(weaponProfile(['piercing-crits:2']), false, true), 3);
    assert.equal(defenceDiceCount(weaponProfile(['piercing:1']), false, true), 2);
    assert.equal(defenceDiceCount(weaponProfile(['piercing:3']), false, true), 0);
    assert.equal(defenceDiceCount(weaponProfile(['piercing:2']), false, false), 1);
    assert.equal(toDefence(mk(['piercing:2'], { context: { targetInSmoke: true } }), [4, 4, 1, 1]).defence.count, 2);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('5. Cover and Obscured together; Obscured vs retain rules', () => {
  test('a target can be in cover and obscured (different terrain features): discard + downgrade, then a cover save', () => {
    // [CR §4d Obscured / §5a step 3] obscured: discard one success of the attacker's choice, all crits are retained
    // as normal successes. [LOG] cover and obscured from the SAME feature: defender picks one (caller's input).
    let s = toDefence(mk([], { context: { inCover: true, obscured: true } }), [6, 6, 4, 1], { discard: 'a2' });
    assert.deepEqual(kinds(s.attack.dice), ['normal', 'normal', null, null]);
    assert.deepEqual(coverOptions(s), ['none', 'normal']);
    s = toAllocate(s, [4, 1], 'normal');
    s = applyShoot(s, { type: 'allocate', blocks: shootOptions(s).suggestion.blocks });
    assert.equal(s.result.damage, 0);
  });

  test('obscured: the discard is mandatory and the attacker picks ANY success, including an Accurate die', () => {
    // [CR §5a] "the attacker discards one success of their choice"; [OQ C7].
    let s = applyShoot(mk(['accurate:1'], { context: { obscured: true } }), { type: 'attackDice', accurate: 1, values: [6, 4, 1] });
    s = applyShoot(s, { type: 'endRerolls' });
    assert.deepEqual(shootOptions(s).discard, { required: true, candidates: ['a0', 'a1', 'a2'] });
    throwsCode(() => applyShoot(s, { type: 'retain' }), 'obscured-discard-required');
    throwsCode(() => applyShoot(s, { type: 'retain', discard: 'a3' }), 'obscured-discard-bad-die');
    s = applyShoot(s, { type: 'retain', discard: 'a0' });
    assert.deepEqual(kinds(s.attack.dice), [null, 'normal', 'normal', null]);
  });

  test('obscured takes precedence over Lethal, Rending, Punishing, Severe: no crit is retained, so no crit-dependent rule triggers', () => {
    // [CR §5a] crits "cannot become crits. This takes precedence over all rules"; [OQ C7] logged reading.
    const wr = ['lethal:5', 'rending', 'punishing', 'severe', 'devastating:3', 'piercing-crits:2', 'stun'];
    let s = applyShoot(applyShoot(mk(wr, { context: { obscured: true } }), { type: 'attackDice', values: [6, 5, 4, 1] }), { type: 'endRerolls' });
    const o = shootOptions(s);
    assert.deepEqual([o.rending.available, o.punishing.available, o.severe.available], [false, false, false]);
    for (const k of ['rending', 'punishing', 'severe']) throwsCode(() => applyShoot(s, { type: 'retain', discard: 'a2', [k]: 'a3' }), `${k}-unavailable`);
    s = applyShoot(s, { type: 'retain', discard: 'a2' });
    assert.deepEqual(kinds(s.attack.dice), ['normal', 'normal', null, null]);
    assert.equal(s.attack.critRetained, false);
    assert.equal(s.devastating.damage, 0);
    assert.equal(s.defence.count, 3);
    s = toAllocate(s, [1, 1, 1]);
    assert.equal(s.result.stun, false);
    assert.equal(s.result.damage, 6); // two normals at Normal Dmg 3
  });

  test('not obscured (e.g. Heavy terrain within 1", Vantage on the same feature): the caller passes obscured:false and nothing is discarded', () => {
    // [CR §4d] the exceptions are positional; the engine only receives the outcome.
    const s = toDefence(mk([], { context: { obscured: false } }), [6, 4, 1, 1]);
    assert.deepEqual(kinds(s.attack.dice), ['crit', 'normal', null, null]);
    throwsCode(() => toDefence(mk([]), [6, 4, 1, 1], { discard: 'a0' }), 'discard-unavailable');
  });

  test('Vantage improved cover save: a crit cover save or two normal cover saves, defender\'s explicit choice', () => {
    // [CR §4d Vantage, second feature]; [LOG] Seek Light may be used instead to deny it (caller passes the flag).
    const s = toDefence(mk([], { context: { inCover: true, improvedCoverSave: true } }), [6, 4, 1, 1]);
    assert.deepEqual(coverOptions(s), ['none', 'normal', 'crit', 'double']);
    throwsCode(() => applyShoot(s, { type: 'defenceDice', values: [1, 1, 1] }), 'cover-choice-required');
    const dbl = applyShoot(s, { type: 'defenceDice', cover: 'double', values: [1] });
    assert.deepEqual(dbl.defence.dice.map((d) => d.roll), ['normal', 'normal', 'fail']);
    const crit = applyShoot(s, { type: 'defenceDice', cover: 'crit', values: [1, 1] });
    assert.deepEqual(crit.defence.dice.map((d) => d.roll), ['crit', 'fail', 'fail']);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('6. Defence allocation and the optimal-block suggestion', () => {
  const dice = (prefix, n, c) => [
    ...Array.from({ length: n }, (_, i) => ({ id: `${prefix}n${i}`, kind: 'normal' })),
    ...Array.from({ length: c }, (_, i) => ({ id: `${prefix}c${i}`, kind: 'crit' })),
  ];

  /** Exhaustive minimum over every legal allocation (each defence die: unused, alone on a hit, or paired on a crit). */
  function bruteForce(attack, defence, dmg, opts) {
    let best = Infinity;
    const rec = (i, blocks) => {
      if (i === defence.length) {
        if (validateAllocation(attack, defence, blocks, opts).length === 0) best = Math.min(best, allocationDamage(attack, blocks, dmg).damage);
        return;
      }
      const d = defence[i];
      if (blocks.some((b) => b.by.includes(d.id))) return rec(i + 1, blocks);
      rec(i + 1, blocks);
      const taken = new Set(blocks.map((b) => b.blocks));
      const seenKind = new Set();
      for (const a of attack) {
        if (taken.has(a.id) || seenKind.has(a.kind)) continue; // identical hits are interchangeable
        seenKind.add(a.kind);
        rec(i + 1, [...blocks, { by: [d.id], blocks: a.id }]);
        for (let j = i + 1; j < defence.length; j++) {
          if (blocks.some((b) => b.by.includes(defence[j].id))) continue;
          rec(i + 1, [...blocks, { by: [d.id, defence[j].id], blocks: a.id }]);
        }
      }
    };
    rec(0, []);
    return best;
  }

  test('block rules: normal↔normal, two normals → crit, crit → either; nothing else', () => {
    // [LITE] Shoot 5: "A normal success can block a normal success. Two normal successes can block a critical
    // success. A critical success can block a normal success or a critical success."
    const atk = dice('a', 1, 1);
    const def = dice('d', 2, 1);
    const ok = (blocks) => validateAllocation(atk, def, blocks);
    assert.deepEqual(ok([{ by: ['dn0'], blocks: 'an0' }]), []);
    assert.deepEqual(ok([{ by: ['dn0', 'dn1'], blocks: 'ac0' }]), []);
    assert.deepEqual(ok([{ by: ['dc0'], blocks: 'ac0' }]), []);
    assert.deepEqual(ok([{ by: ['dc0'], blocks: 'an0' }]), []);
    assert.deepEqual(ok([{ by: ['dn0'], blocks: 'ac0' }]), ['normal-cannot-block-crit']);
    assert.deepEqual(ok([{ by: ['dn0', 'dn1'], blocks: 'an0' }]), ['pair-only-blocks-crit']);
    assert.deepEqual(ok([{ by: ['dn0', 'dc0'], blocks: 'ac0' }]), ['pair-must-be-two-normals']);
    assert.ok(ok([{ by: ['dn0'], blocks: 'an0' }, { by: ['dn0', 'dn1'], blocks: 'ac0' }]).includes('defence-die-used-twice'));
    assert.ok(ok([{ by: ['dn0'], blocks: 'an0' }, { by: ['dc0'], blocks: 'an0' }]).includes('attack-die-blocked-twice'));
  });

  test('the suggestion is truly damage-optimal: brute force over all pools up to 4 hits × 3 saves, incl. Normal Dmg ≥ Crit Dmg, Brutal, melee rule', () => {
    const profiles = [[3, 4], [2, 6], [1, 7], [4, 5], [3, 3], [5, 3], [4, 1], [2, 5], [3, 5], [1, 1]];
    let cases = 0;
    for (let an = 0; an <= 4; an++) for (let ac = 0; an + ac <= 4; ac++) {
      for (let dn = 0; dn <= 3; dn++) for (let dc = 0; dn + dc <= 3; dc++) {
        const attack = dice('a', an, ac);
        const defence = dice('d', dn, dc);
        for (const dmg of profiles) {
          for (const opts of [{}, { brutal: true }, { twoNormalsBlockCrit: false }]) {
            const opt = optimalAllocation({ attack, defence, dmg, ...opts });
            assert.deepEqual(validateAllocation(attack, defence, opt.blocks, opts), [], 'suggested allocation must be legal');
            assert.equal(opt.damage, bruteForce(attack, defence, dmg, opts), `an${an} ac${ac} dn${dn} dc${dc} dmg${dmg} ${JSON.stringify(opts)}`);
            cases++;
          }
        }
      }
    }
    assert.ok(cases > 4000);
  });

  test('worked examples where the greedy choice is wrong', () => {
    // dmg 3/4, crit + 2 normals vs 2 normal saves: pairing on the crit leaves 6, blocking both normals leaves 4
    assert.equal(optimalAllocation({ attack: dice('a', 2, 1), defence: dice('d', 2, 0), dmg: [3, 4] }).damage, 4);
    // dmg 2/6, same pools: pairing on the crit leaves 4, blocking the normals leaves 6
    assert.equal(optimalAllocation({ attack: dice('a', 2, 1), defence: dice('d', 2, 0), dmg: [2, 6] }).damage, 4);
    // Normal Dmg > Crit Dmg (5/3): the crit save belongs on a normal hit
    const odd = optimalAllocation({ attack: dice('a', 1, 1), defence: dice('d', 0, 1), dmg: [5, 3] });
    assert.deepEqual(odd.blocks, [{ by: ['dc0'], blocks: 'an0' }]);
    // equal damage (3/3): crit + normal vs 2 normal saves → one normal blocked (3 left), never the wasteful pair… both leave 3
    assert.equal(optimalAllocation({ attack: dice('a', 1, 1), defence: dice('d', 2, 0), dmg: [3, 3] }).damage, 3);
  });

  test('shootOptions suggestion in a live sequence is optimal and never applied automatically', () => {
    let s = toDefence(mk([], { weapon: { dmg: [2, 6] } }), [6, 4, 4, 1]);
    s = toAllocate(s, [4, 4, 1]);
    assert.equal(s.step, 'resolve-defence-dice'); // waits for the defender
    const o = shootOptions(s);
    assert.equal(o.expectedDamage, 4);
    const worse = applyShoot(s, { type: 'allocate', blocks: [{ by: ['d0'], blocks: 'a1' }, { by: ['d1'], blocks: 'a2' }] });
    assert.equal(worse.result.damage, 6); // the defender may allocate differently
    assert.equal(applyShoot(s, o.suggestion).result.damage, 4);
  });

  test('Brutal when shooting: normal saves cannot block at all, not even in pairs', () => {
    // [LITE] Brutal: "Your opponent can only block with critical successes." [OQ C5]: literal reading also at range.
    let s = toDefence(mk(['brutal']), [6, 4, 1, 1]);
    s = toAllocate(s, [6, 4, 4]);
    throwsCode(() => applyShoot(s, { type: 'allocate', blocks: [{ by: ['d1', 'd2'], blocks: 'a0' }] }), 'brutal-crit-only');
    throwsCode(() => applyShoot(s, { type: 'allocate', blocks: [{ by: ['d1'], blocks: 'a1' }] }), 'brutal-crit-only');
    assert.deepEqual(shootOptions(s).suggestion.blocks, [{ by: ['d0'], blocks: 'a0' }]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('7. Devastating', () => {
  test('x per retained crit immediately; the crit is not discarded: blocked → only the Devastating damage remains', () => {
    // [LITE] Devastating x: "Each retained critical success immediately inflicts x damage … success isn't discarded
    // after doing so – it can still be resolved later in the sequence."
    let s = toDefence(mk(['devastating:2']), [6, 6, 4, 1]);
    assert.equal(s.target.wounds.current, 8); // 12 − 2×2 before any defence die
    s = toAllocate(s, [6, 6, 4]);
    s = applyShoot(s, { type: 'allocate', blocks: [{ by: ['d0'], blocks: 'a0' }, { by: ['d1'], blocks: 'a1' }, { by: ['d2'], blocks: 'a2' }] });
    assert.deepEqual([s.result.devastatingDamage, s.result.attackDamage, s.result.damage], [4, 0, 4]);
    assert.equal(s.result.target.woundsAfter, 8);
  });

  test('unblocked Devastating crits deal Devastating AND Critical Dmg', () => {
    let s = toDefence(mk(['devastating:2']), [6, 1, 1, 1]);
    s = toAllocate(s, [1, 1, 1]);
    assert.deepEqual([s.result.devastatingDamage, s.result.attackDamage, s.result.damage], [2, 4, 6]);
  });

  test('crits created by Severe, Rending and Lethal count for Devastating', () => {
    // [LOG] Severe: Devastating still takes effect. Rending/Lethal dice are retained critical successes [LITE].
    assert.equal(toDefence(mk(['devastating:3', 'severe']), [4, 4, 1, 1], { severe: 'a0' }).devastating.damage, 3);
    assert.equal(toDefence(mk(['devastating:3', 'rending']), [6, 4, 1, 1], { rending: 'a1' }).devastating.damage, 6);
    assert.equal(toDefence(mk(['devastating:3', 'lethal:4']), [4, 5, 1, 1]).devastating.damage, 6);
  });

  test('obscured: crits are retained as normals, so Devastating inflicts nothing', () => {
    // [CR §5a] obscured crits are retained as normal successes; Devastating needs a retained critical; [OQ C7].
    const s = toDefence(mk(['devastating:3', 'devastating:1'], { context: { obscured: true } }), [6, 6, 4, 1], { discard: 'a2' });
    assert.equal(s.devastating.damage, 0);
    assert.equal(s.target.wounds.current, 12);
  });

  test('distance Devastating reports the splash (x per retained crit) for the other operatives', () => {
    // [LITE] "1\" Devastating x: inflict x damage on that operative and each other operative visible to and within
    // that distance of it"; [OQ C15] splash = x × retained crits.
    const s = toDefence(mk(['devastating:2@1']), [6, 6, 1, 1]);
    assert.deepEqual(s.devastating, { damage: 4, splash: { damage: 4, distance: 1 } });
    assert.equal(toDefence(mk(['devastating:2@1']), [4, 4, 1, 1]).devastating.splash, null);
  });

  test('target incapacitated by Devastating before defence dice: sequence ends, remaining attack dice are not resolved', () => {
    // [OQ C11] logged handling. Hot is still rolled afterwards ("after an operative uses this weapon" [LITE]).
    const s = toDefence(mk(['devastating:3', 'hot'], { target: { wounds: { current: 3, max: 12 } } }), [6, 4, 4, 1]);
    assert.equal(s.step, 'hot');
    assert.equal(s.defence, null);
    assert.deepEqual([s.result.devastatingDamage, s.result.attackDamage, s.result.target.incapacitated, s.result.incapacitatedByDevastating], [3, 0, true, true]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('8. Stun, Shock, Brutal, Lethal and re-rolls in a fight', () => {
  test('Stun needs a retained crit; each fighter\'s Stun affects only the opponent', () => {
    // [LITE] Stun: "If you retain any critical successes, subtract 1 from the APL stat of the operative this weapon
    // is being used against until the end of its next activation."
    let s = toResolve(mkFight({ a: blade(['stun']), d: club(['stun']) }), [6, 3, 1, 1], [5, 4, 1]);
    s = runFight(s, [strike('attacker', 'a0'), strike('defender', 'd0'), strike('attacker', 'a1'), strike('defender', 'd1')]);
    assert.equal(s.result.defender.stunned, true); // the attacker retained a crit
    assert.equal(s.result.attacker.stunned, false); // the defender did not
    const sev = toResolve(mkFight({ a: blade(['stun', 'severe']) }), [3, 1, 1, 1], [1, 1, 1], { attacker: { severe: 'a0' } });
    assert.equal(runFight(sev, [strike('attacker', 'a0')]).result.defender.stunned, true); // a Severe crit is a retained crit
  });

  test('Shock: only the FIRST crit strike of the sequence, only a strike (not a block), normals before crits', () => {
    // [LITE] Shock: "The first time you strike with a critical success in each sequence, also discard one of your
    // opponent's unresolved normal successes (or one of their critical successes if there are none)."
    let s = toResolve(mkFight({ a: blade(['shock']), d: club([], { atk: 4 }), dw: W(30, 30) }), [6, 6, 3, 1], [6, 4, 4, 4]);
    s = applyFight(s, block('attacker', 'a0', 'd0')); // blocking with a crit does not trigger Shock
    assert.equal(s.sides.attacker.shockUsed, false);
    assert.equal(s.sides.defender.dice.filter((d) => d.resolved === 'shock').length, 0);
    s = applyFight(s, strike('defender', 'd1'));
    throwsCode(() => applyFight(s, strike('attacker', 'a1', { shockDiscard: 'd0' })), 'shock-bad-die'); // d0 is already blocked
    s = applyFight(s, strike('attacker', 'a1', { shockDiscard: 'd3' }));
    assert.equal(s.sides.defender.dice.find((d) => d.id === 'd3').resolved, 'shock');
    assert.equal(s.sides.attacker.shockUsed, true);
    s = applyFight(s, strike('defender', 'd2'));
    assert.equal(s.turn, 'attacker'); // defender is out of dice
    const crit2 = toResolve(mkFight({ a: blade(['shock', 'lethal:5']), d: club([], { atk: 4 }), dw: W(30, 30) }), [6, 5, 1, 1], [4, 4, 4, 6]);
    const after = runFight(crit2, [strike('attacker', 'a0'), strike('defender', 'd1'), strike('attacker', 'a1')]);
    assert.equal(after.sides.defender.dice.filter((d) => d.resolved === 'shock').length, 1); // second crit strike: no Shock
  });

  test('Shock with a normal available cannot take a crit; with no normals it takes a crit', () => {
    let s = toResolve(mkFight({ a: blade(['shock']), dw: W(30, 30) }), [6, 1, 1, 1], [6, 4, 1]);
    throwsCode(() => applyFight(s, strike('attacker', 'a0', { shockDiscard: 'd0' })), 'shock-bad-die');
    s = toResolve(mkFight({ a: blade(['shock']), dw: W(30, 30) }), [6, 1, 1, 1], [6, 6, 1]);
    s = applyFight(s, strike('attacker', 'a0', { shockDiscard: 'd1' }));
    assert.equal(s.sides.defender.dice[1].resolved, 'shock');
  });

  test('Brutal restricts only the OPPONENT of the Brutal weapon; its user still blocks normally', () => {
    // [LITE] Brutal: "Your opponent can only block with critical successes."
    let s = toResolve(mkFight({ a: blade(['brutal']) }), [3, 3, 1, 1], [6, 4, 1]);
    assert.deepEqual(legalBlockTargets(s, 'attacker', 'a0'), ['d1']); // attacker's normal may block the defender's normal
    assert.deepEqual(legalBlockTargets(s, 'defender', 'd1'), []); // defender's normal cannot block
    assert.deepEqual(legalBlockTargets(s, 'defender', 'd0'), ['a0', 'a1']); // defender's crit can
    s = applyFight(s, strike('attacker', 'a0'));
    throwsCode(() => applyFight(s, block('defender', 'd1', 'a1')), 'brutal-crit-only');
    s = applyFight(s, block('defender', 'd0', 'a1'));
    assert.equal(s.sides.attacker.dice[1].resolved, 'blocked');
  });

  test('two normals can never combine to block a crit in a fight', () => {
    // [LITE] Fight 4, Block: "A normal success can block a normal success. A critical success can block a normal or
    // critical success." (no two-normals clause, unlike Shoot).
    const s = toResolve(mkFight(), [6, 1, 1, 1], [4, 4, 1]);
    const afterStrike = applyFight(applyFight(s, block('attacker', 'a0', 'd0')), strike('defender', 'd1'));
    assert.equal(afterStrike.step, 'done');
    const t = toResolve(mkFight({ d: club([], { atk: 4 }) }), [6, 6, 1, 1], [4, 4, 1, 1]);
    assert.deepEqual(legalBlockTargets(applyFight(t, strike('attacker', 'a0')), 'defender', 'd0'), []);
  });

  test('each fighter\'s Lethal, re-rolls and retain rules apply to their own dice only', () => {
    // [LITE] weapon rules apply to "your" attack dice; Fight 2: both players select a weapon.
    let s = mkFight({ a: blade(['lethal:5', 'balanced']), d: club(['ceaseless', 'rending']) });
    s = applyFight(s, { type: 'attackDice', side: 'attacker', values: [5, 2, 2, 1] });
    s = applyFight(s, { type: 'attackDice', side: 'defender', values: [5, 2, 2] });
    assert.deepEqual(s.sides.attacker.dice.map((d) => d.roll), ['crit', 'fail', 'fail', 'fail']); // Lethal 5+ (Hit 3+)
    assert.deepEqual(s.sides.defender.dice.map((d) => d.roll), ['normal', 'fail', 'fail']); // no Lethal for the defender
    const o = fightOptions(s);
    assert.deepEqual(o.sides.attacker.sources, ['balanced', 'command']);
    assert.deepEqual(o.sides.defender.sources, ['ceaseless', 'command']);
    throwsCode(() => applyFight(s, { type: 'reroll', side: 'attacker', source: 'ceaseless', value: 2, values: [6, 6] }), 'reroll-source-unavailable');
    s = applyFight(s, { type: 'reroll', side: 'defender', source: 'ceaseless', value: 2, values: [6, 4] });
    s = applyFight(s, { type: 'reroll', side: 'attacker', source: 'balanced', dice: ['a3'], values: [4] });
    s = applyFight(applyFight(s, { type: 'endRerolls', side: 'attacker' }), { type: 'endRerolls', side: 'defender' });
    throwsCode(() => applyFight(s, { type: 'retain', side: 'attacker', rending: 'a3' }), 'rending-unavailable');
    s = applyFight(s, { type: 'retain', side: 'attacker' });
    s = applyFight(s, { type: 'retain', side: 'defender', rending: 'd0' });
    assert.deepEqual(kinds(s.sides.defender.dice), ['crit', 'crit', 'normal']);
  });

  test('Command Re-roll in a fight: both players may use it, each die once, counted per side for CP', () => {
    // [CR §3] simultaneous re-rolls alternate, initiative player first; [OQ C12]: the engine accepts either order,
    // the UI guides the official order.
    let s = mkFight();
    s = applyFight(s, { type: 'attackDice', side: 'attacker', values: [1, 1, 3, 3] });
    s = applyFight(s, { type: 'attackDice', side: 'defender', values: [1, 1, 4] });
    s = applyFight(s, { type: 'reroll', side: 'defender', source: 'command', dice: ['d0'], values: [6] });
    s = applyFight(s, { type: 'reroll', side: 'attacker', source: 'command', dice: ['a0'], values: [2] });
    s = applyFight(s, { type: 'reroll', side: 'defender', source: 'command', dice: ['d1'], values: [1] });
    throwsCode(() => applyFight(s, { type: 'reroll', side: 'defender', source: 'command', dice: ['d1'], values: [6] }), 'reroll-twice');
    s = applyFight(s, { type: 'endRerolls', side: 'defender' });
    throwsCode(() => applyFight(s, { type: 'reroll', side: 'defender', source: 'command', dice: ['d2'], values: [6] }), 'rerolls-ended');
    s = applyFight(s, { type: 'endRerolls', side: 'attacker' });
    assert.equal(s.sub, 'retain');
    assert.deepEqual([s.sides.attacker.rerolls.command, s.sides.defender.rerolls.command], [1, 2]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('9. Fight alternation', () => {
  test('attacker first, strictly alternating one die each; acting out of turn is rejected', () => {
    // [LITE] Fight 4: "Starting with the attacker, players alternate resolving their successful unblocked attack dice".
    let s = toResolve(mkFight({ aw: W(30, 30), dw: W(30, 30) }), [3, 3, 3, 1], [4, 4, 4]);
    assert.equal(s.turn, 'attacker');
    throwsCode(() => applyFight(s, strike('defender', 'd0')), 'not-your-turn');
    s = applyFight(s, strike('attacker', 'a0'));
    assert.equal(s.turn, 'defender');
    throwsCode(() => applyFight(s, strike('attacker', 'a1')), 'not-your-turn');
    s = applyFight(s, block('defender', 'd0', 'a1'));
    assert.equal(s.turn, 'attacker');
    throwsCode(() => applyFight(s, strike('attacker', 'a1')), 'bad-die'); // a blocked die is gone
    throwsCode(() => applyFight(s, strike('attacker', 'a0')), 'bad-die'); // a resolved die cannot be used again
  });

  test('a player with no successes left: the opponent resolves all remaining dice in a row', () => {
    // [LITE] "(or all remaining if their opponent has none)".
    let s = toResolve(mkFight({ aw: W(30, 30), dw: W(30, 30) }), [1, 1, 1, 1], [4, 4, 6]);
    assert.equal(s.turn, 'defender'); // attacker has nothing: defender starts and keeps going
    s = runFight(s, [strike('defender', 'd0'), strike('defender', 'd1'), strike('defender', 'd2')]);
    assert.equal(s.step, 'done');
    assert.equal(s.endedBy, 'all-resolved');
    assert.equal(s.result.attacker.damageTaken, 10);
  });

  test('block legality: only an UNRESOLVED opponent success of a kind the die may block', () => {
    // [LITE] Block: "Allocate this dice to block one of your opponent's unresolved successes."
    let s = toResolve(mkFight({ aw: W(30, 30), dw: W(30, 30) }), [6, 3, 1, 1], [6, 4, 1]);
    throwsCode(() => applyFight(s, block('attacker', 'a1', 'd0')), 'block-illegal'); // normal vs crit
    throwsCode(() => applyFight(s, block('attacker', 'a1', 'zz')), 'block-illegal');
    throwsCode(() => applyFight(s, block('attacker', 'a1', null)), 'block-target-required'); // it could block d1
    s = applyFight(s, block('attacker', 'a0', 'd0'));
    s = applyFight(s, strike('defender', 'd1'));
    throwsCode(() => applyFight(s, block('attacker', 'a1', 'd1')), 'block-illegal'); // already resolved
    throwsCode(() => applyFight(s, block('attacker', 'a1', 'd0')), 'block-illegal'); // already blocked
  });

  test('the fight ends the moment either operative is incapacitated; unresolved dice stay unresolved', () => {
    // [LOG] errata Fight: the action ends as soon as either operative is incapacitated ([CR §10]).
    let s = toResolve(mkFight({ aw: W(3), dw: W(30, 30) }), [6, 6, 4, 4], [4, 1, 1]); // attacker is injured: Hit 4+
    s = applyFight(s, strike('attacker', 'a0'));
    s = applyFight(s, strike('defender', 'd0')); // Normal Dmg 3 ≥ 3 wounds
    assert.equal(s.step, 'done');
    assert.equal(s.endedBy, 'incapacitated');
    assert.equal(s.result.attacker.incapacitated, true);
    assert.equal(s.sides.attacker.dice.filter((d) => d.kind && !d.resolved).length, 3);
    throwsCode(() => applyFight(s, strike('attacker', 'a1')), 'wrong-step');
  });

  test('an operative that cannot retaliate rolls nothing; the attacker resolves alone', () => {
    // [CR §5b step 2] "cannot retaliate" → can still be fought, rolls no dice.
    let s = createFight({ attacker: { weapon: blade(), wounds: W(12) }, defender: { weapon: club(), wounds: W(30, 30), canRetaliate: false } });
    throwsCode(() => applyFight(s, { type: 'attackDice', side: 'defender', values: [6, 6, 6] }), 'cannot-retaliate');
    s = applyFight(s, { type: 'attackDice', side: 'attacker', values: [3, 3, 1, 1] });
    s = applyFight(s, { type: 'endRerolls', side: 'attacker' });
    s = applyFight(s, { type: 'retain', side: 'attacker' });
    s = runFight(s, [strike('attacker', 'a0'), strike('attacker', 'a1')]);
    assert.equal(s.result.defender.damageTaken, 8);
    assert.equal(s.result.attacker.damageTaken, 0);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('10. Hot and Limited', () => {
  test('damage = 2 × result only if the result is LESS than the Hit stat', () => {
    // [LITE] Hot: "roll one D6: if the result is less than the weapon's Hit stat, inflict damage on that operative
    // equal to the result multiplied by two."
    assert.deepEqual([1, 2, 3, 4, 5, 6].map((r) => hotDamage(4, r).damage), [2, 4, 6, 0, 0, 0]);
    assert.deepEqual([1, 2, 3].map((r) => hotDamage(2, r).damage), [2, 0, 0]);
  });

  test('the Hit stat used is the one in effect for the action (injured, other Hit modifiers), not the printed one', () => {
    // [LOG] commentary: "Do changes to a weapon's Hit stat while shooting affect the D6 rolled for the Hot weapon
    // rule? A: Yes." Injured worsens "the Hit stat of their weapons" [LITE Damage].
    const run = (attacker, roll) => {
      let s = toDefence(mk(['hot'], { attacker: { wounds: { current: 12, max: 12 }, ...attacker } }), [1, 1, 1, 1]);
      assert.equal(s.step, 'hot');
      return applyShoot(s, { type: 'hotRoll', value: roll }).result;
    };
    assert.equal(run({}, 4).hot.damage, 0); // printed 4+: a 4 is safe
    assert.equal(run({ injured: true }, 4).hot.damage, 8); // 5+ when injured
    assert.equal(run({ hitWorsen: 1, injured: true }, 5).hot.damage, 10); // 6+
    assert.equal(run({ hitImprove: 1 }, 3).hot.damage, 0); // 3+
    assert.deepEqual(run({}, 3).attacker, { woundsBefore: 12, woundsAfter: 6, incapacitated: false });
  });

  test('one Hot roll per action with Blast or Torrent: only the last planned sequence asks for it', () => {
    // [LITE] Hot: "If it's used multiple times in one action (e.g. Blast), still only roll one D6."
    for (const rule of ['blast:2', 'torrent:2']) {
      const plan = planShootSequences({ weapon: gun(['hot', rule]), primary: { target: tgt() }, secondaries: [{ target: tgt() }, { target: tgt() }] });
      assert.deepEqual(plan.map((p) => p.context.hotCheck), [false, false, true]);
      const steps = plan.map((p) => toDefence(createShoot(p), [1, 1, 1, 1]).step);
      assert.deepEqual(steps, ['done', 'done', 'hot']);
    }
    const single = planShootSequences({ weapon: gun(['hot', 'blast:2']), primary: { target: tgt() } });
    assert.deepEqual(single.map((p) => p.context.hotCheck), [true]);
  });

  test('Hot in a fight uses each fighter\'s own effective Hit; a fighter taken out does not roll', () => {
    // [LITE] Hot "after an operative uses this weapon"; [OQ C13] logged handling for fights.
    let s = toResolve(mkFight({ a: blade(['hot']), d: club(['hot']), aw: W(5, 12), dw: W(30, 30) }), [1, 1, 1, 1], [1, 1, 1]);
    assert.equal(s.step, 'hot');
    assert.deepEqual(s.pendingHot, ['attacker', 'defender']);
    s = applyFight(s, { type: 'hotRoll', side: 'attacker', value: 3 }); // Hit 3+ injured → 4+: a 3 hurts
    assert.equal(s.result.attacker.hot.damage, 6);
    s = applyFight(s, { type: 'hotRoll', side: 'defender', value: 4 }); // Hit 4+: safe
    assert.equal(s.result.defender.hot.damage, 0);
    assert.equal(s.step, 'done');
    let k = toResolve(mkFight({ a: blade(['hot']), d: club(['hot']), dw: W(4) }), [3, 1, 1, 1], [1, 1, 1]);
    k = applyFight(k, strike('attacker', 'a0'));
    assert.deepEqual(k.pendingHot, ['attacker']);
  });

  test('Limited, Heavy, Silent and Range are parsed for the caller; they do not change the dice sequence', () => {
    // [LITE] Limited x: multiple uses in one action count as one use (tracked by the game layer, one use per action).
    const p = weaponProfile(['limited:1', 'heavy:dash', 'silent', 'range:6', 'blast:2']);
    assert.deepEqual([p.limited, p.heavy, p.silent, p.range, p.blast], [1, { only: 'dash' }, true, 6, 2]);
    const s = mk(['limited:1', 'heavy', 'silent', 'range:6']);
    assert.deepEqual(s.warnings, []);
    assert.equal(toAllocate(toDefence(s, [4, 1, 1, 1]), [1, 1, 1]).result.damage, 3);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('11. Blast and Torrent sequence planning', () => {
  test('Blast secondaries are in cover / obscured exactly if the primary was, whatever their own situation', () => {
    // [LITE] Blast: "Secondary targets are in cover and obscured if the primary target was."
    // [LOG] commentary: not in cover/obscured if the primary was not, and they are if it was; the improved cover
    // save of the primary is inherited too.
    const yes = planShootSequences({
      weapon: gun(['blast:2']),
      primary: { target: tgt(), context: { inCover: true, obscured: true, improvedCoverSave: true } },
      secondaries: [{ target: tgt(), context: { inCover: false, obscured: false } }],
    });
    assert.deepEqual([yes[1].context.inCover, yes[1].context.obscured, yes[1].context.improvedCoverSave], [true, true, true]);
    const no = planShootSequences({
      weapon: gun(['blast:2']),
      primary: { target: tgt(), context: {} },
      secondaries: [{ target: tgt(), context: { inCover: true, obscured: true, improvedCoverSave: true, protective: true } }],
    });
    assert.deepEqual([no[1].context.inCover, no[1].context.obscured, no[1].context.improvedCoverSave], [false, false, false]);
    assert.equal(no[1].context.protective, true); // [OQ C16] other per-target context is not inherited
    // the inherited flags drive the secondary sequence
    const s = toDefence(createShoot(yes[1]), [6, 4, 1, 1], { discard: 'a1' });
    assert.deepEqual(kinds(s.attack.dice), ['normal', null, null, null]);
    assert.deepEqual(coverOptions(s), ['none', 'normal', 'crit', 'double']);
  });

  test('Blast + Saturate: the inherited cover gives no cover save', () => {
    // [LITE] Saturate + Blast (fictional grenade-like profile).
    const plan = planShootSequences({ weapon: gun(['blast:2', 'saturate']), primary: { target: tgt(), context: { inCover: true } }, secondaries: [{ target: tgt() }] });
    assert.deepEqual(coverOptions(toDefence(createShoot(plan[1]), [4, 4, 1, 1])), ['none']);
  });

  test('Torrent secondaries are separate valid targets with their own cover / obscured', () => {
    // [LITE] Torrent x: "select any number of other valid targets … (roll each sequence separately)": no inheritance.
    const plan = planShootSequences({
      weapon: gun(['torrent:2']),
      primary: { target: tgt(), context: { inCover: true, obscured: true } },
      secondaries: [{ target: tgt(), context: { inCover: false } }, { target: tgt(), context: { obscured: true } }],
    });
    assert.deepEqual(plan.map((p) => [!!p.context.inCover, !!p.context.obscured]), [[true, true], [false, false], [false, true]]);
  });

  test('each sequence is rolled separately and targets a different operative; other weapons have no secondaries', () => {
    const plan = planShootSequences({ weapon: gun(['blast:1']), primary: { target: tgt({ save: 3 }) }, secondaries: [{ target: tgt({ save: 5 }) }] });
    assert.deepEqual(plan.map((p) => p.target.save), [3, 5]);
    throwsCode(() => planShootSequences({ weapon: gun([]), primary: { target: tgt() }, secondaries: [{ target: tgt() }] }), 'no-secondaries');
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('12. Injured and other Hit modifiers', () => {
  test('injured worsens Hit by exactly 1 for ranged and melee weapons, derived from wounds < half', () => {
    // [LITE] Damage: "fewer than half of their starting wounds are injured: … worsen the Hit stat of their weapons by 1".
    assert.equal(mk([], { attacker: { wounds: { current: 5, max: 12 } } }).hit, 5);
    assert.equal(mk([], { attacker: { wounds: { current: 6, max: 12 } } }).hit, 4); // exactly half is not injured
    assert.equal(mk([], { attacker: { wounds: { current: 3, max: 7 } } }).hit, 5);
    assert.equal(mk([], { attacker: { wounds: { current: 4, max: 7 } } }).hit, 4);
    const f = mkFight({ aw: W(5, 12), dw: W(2, 12) });
    assert.deepEqual([f.sides.attacker.hit, f.sides.defender.hit], [4, 5]);
  });

  test('Hit modifiers add up: injured + point-blank Guard shot + an improvement', () => {
    // [CR §4b On Guard] point-blank shot: worsen Hit by 1. Modifiers are plain +1/−1 steps [CR §3 Weapon stats].
    assert.equal(mk([], { attacker: { injured: true, hitWorsen: 1 } }).hit, 6);
    assert.equal(mk([], { attacker: { injured: true, hitWorsen: 1, hitImprove: 1 } }).hit, 5);
    assert.equal(mkFight({ aw: W(5, 12), aOpts: { assists: 2 } }).sides.attacker.hit, 2); // 3+ −2 assists +1 injured
  });

  test('no general 2+ floor or 6+ ceiling on Hit: only the natural 1 / 6 rules bound the outcome', () => {
    // [CR §3 Stat modification limits] no general cap found in the current core text; [OQ C2] logged.
    const good = applyShoot(mk([], { weapon: { hit: 2 }, attacker: { hitImprove: 3 } }), { type: 'attackDice', values: [1, 2, 2, 2] });
    assert.equal(good.hit, -1);
    assert.deepEqual(good.attack.dice.map((d) => d.roll), ['fail', 'normal', 'normal', 'normal']);
    const bad = applyShoot(mk([], { weapon: { hit: 6 }, attacker: { injured: true } }), { type: 'attackDice', values: [6, 5, 5, 5] });
    assert.equal(bad.hit, 7);
    assert.deepEqual(bad.attack.dice.map((d) => d.roll), ['crit', 'fail', 'fail', 'fail']);
  });

  test('becoming injured during the action does not change this action\'s Hit', () => {
    // [LOG] errata Datacards: stat changes during an action apply after the action ([CR §3 Timing]).
    let s = toResolve(mkFight({ aw: W(7, 12), dw: W(30, 30) }), [3, 3, 3, 1], [4, 4, 1]);
    s = runFight(s, [strike('attacker', 'a0'), strike('defender', 'd0')]);
    assert.equal(s.sides.attacker.wounds.current, 4); // 4 × 2 < 12: now below half
    assert.equal(s.sides.attacker.hit, 3); // still the Hit the dice were rolled with
    s = runFight(s, [strike('attacker', 'a1'), strike('defender', 'd1'), strike('attacker', 'a2')]);
    assert.equal(s.result.attacker.becameInjured, true);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe('13. Duplicate rules and rules granted by context', () => {
  test('the same rule twice with different x: the best x is used, nothing adds up', () => {
    // [CR §6 General] "A weapon gains nothing from having the same rule twice, unless the rule has an x; then you
    // pick which x to use." [OQ C9]
    const p = weaponProfile(['lethal:5', 'lethal:4', 'piercing:1', 'piercing:2', 'piercing-crits:1', 'piercing-crits:1',
      'devastating:1', 'devastating:3', 'blast:1', 'blast:2', 'range:6', 'range:9', 'limited:1', 'limited:2', 'balanced', 'balanced']);
    assert.deepEqual([p.lethal, p.piercing, p.piercingCrits, p.devastating.x, p.blast, p.range, p.limited, p.balanced], [4, 2, 1, 3, 2, 9, 2, true]);
  });

  test('a duplicated re-roll rule gives one re-roll, not two', () => {
    let s = applyShoot(mk(['balanced'], { attacker: { rerolls: ['balanced'] } }), { type: 'attackDice', values: [1, 1, 1, 1] });
    assert.deepEqual(shootOptions(s).sources, ['balanced', 'command']);
    s = applyShoot(s, { type: 'reroll', side: 'attack', source: 'balanced', dice: ['a0'], values: [1] });
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'balanced', dice: ['a1'], values: [6] }), 'reroll-source-used');
  });

  test('context-granted Lethal 5+ (close quarters) combines with a printed Lethal: the lower threshold applies', () => {
    // [CR §6 Killzone-added effects] close quarters: Blast / Torrent / x" Devastating weapons gain Lethal 5+.
    const granted = applyShoot(mk(['blast:2'], { context: { extraWr: ['lethal:5'] } }), { type: 'attackDice', values: [5, 4, 6, 1] });
    assert.deepEqual(granted.attack.dice.map((d) => d.roll), ['crit', 'normal', 'crit', 'fail']);
    const printedBetter = applyShoot(mk(['blast:2', 'lethal:4'], { context: { extraWr: ['lethal:5'] } }), { type: 'attackDice', values: [5, 4, 6, 1] });
    assert.deepEqual(printedBetter.attack.dice.map((d) => d.roll), ['crit', 'crit', 'crit', 'fail']);
    const printedWorse = applyShoot(mk(['blast:2', 'lethal:6'], { context: { extraWr: ['lethal:5'] } }), { type: 'attackDice', values: [5, 4, 6, 1] });
    assert.deepEqual(printedWorse.attack.dice.map((d) => d.roll), ['crit', 'normal', 'crit', 'fail']);
  });

  test('Vantage Accurate plus a printed Accurate is Accurate 2; Vantage alone gives its own value', () => {
    // [CR §4d Vantage] Accurate 1 (≥2" lower) / Accurate 2 (≥4" lower); [LITE] several instances = Accurate 2.
    assert.equal(mk([], { context: { vantageAccurate: 1 } }).attack.accurateMax, 1);
    assert.equal(mk(['accurate:1'], { context: { vantageAccurate: 1 } }).attack.accurateMax, 2);
    assert.equal(mk(['accurate:1'], { context: { vantageAccurate: 2 } }).attack.accurateMax, 2);
    assert.equal(mk(['accurate:2'], { context: { vantageAccurate: 1 } }).attack.accurateMax, 2);
  });

  test('context-granted rules in a fight (extraWr) merge the same way', () => {
    const f = mkFight({ a: blade(['lethal:5']), aOpts: { extraWr: ['lethal:4', 'brutal'] } });
    assert.deepEqual([f.sides.attacker.profile.lethal, f.sides.attacker.profile.brutal], [4, true]);
    assert.deepEqual(retainOptions([], f.sides.attacker.profile).rending.reason, 'no-rule');
  });
});
