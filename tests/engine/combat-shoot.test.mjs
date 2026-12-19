// Shoot resolver tests. All weapon profiles are invented and fictional (no datacard data, CLAUDE.md rule 2).
// Spec: docs/research/core-rules.md §3 (dice, re-roll, retain), §5a (Shoot), §6 (weapon rules); app/data/packs/core.json.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  createShoot, applyShoot, runShoot, shootOptions, planShootSequences, defenceDiceCount, coverOptions, CombatError,
} from '../../app/src/engine/combat.js';
import { fixedDiceRng } from '../../app/src/engine/dice.js';

// Fictional weapons
const zapper = (wr = [], o = {}) => ({ name: 'Zap-Schleuder (fiktiv)', atk: 4, hit: 4, dmg: [3, 4], wr, ...o });
const target = (o = {}) => ({ save: 4, wounds: { current: 10, max: 10 }, order: 'engage', ...o });
const mk = (wr, o = {}) => createShoot({ weapon: zapper(wr, o.weapon), attacker: o.attacker, target: target(o.target), context: o.context });

const kinds = (s) => s.attack.dice.map((d) => d.kind);
const rolls = (s) => s.attack.dice.map((d) => d.roll);
const throwsCode = (fn, code) => assert.throws(fn, (e) => e instanceof CombatError && e.code === code);

/** roll attack, end re-rolls, retain with choices */
function toDefence(s, values, retain = {}, accurate) {
  s = applyShoot(s, { type: 'attackDice', values, ...(accurate != null ? { accurate } : {}) });
  if (s.sub === 'reroll') s = applyShoot(s, { type: 'endRerolls', side: 'attack' });
  return applyShoot(s, { type: 'retain', ...retain });
}

describe('shoot: roll attack dice (core/procedures:shoot roll-attack-dice)', () => {
  test('hits, crits and fails with fixed dice', () => {
    const s = applyShoot(mk([]), { type: 'attackDice', values: [6, 4, 3, 1] });
    assert.equal(s.sub, 'reroll');
    assert.deepEqual(rolls(s), ['crit', 'normal', 'fail', 'fail']);
  });

  test('a 1 always fails even when Hit is improved to 1+ (core-rules.md §3: 1s always fail; C2 no cap)', () => {
    const s = applyShoot(mk([], { weapon: { hit: 2 }, attacker: { hitImprove: 1 } }), { type: 'attackDice', values: [1, 2, 1, 5] });
    assert.equal(s.hit, 1);
    assert.deepEqual(rolls(s), ['fail', 'normal', 'fail', 'normal']);
  });

  test('injured attacker worsens Hit by 1 (core/concepts:injured hitWorsen 1)', () => {
    const s = mk([], { attacker: { injured: true } });
    assert.equal(s.hit, 5);
    const d = mk([], { attacker: { wounds: { current: 3, max: 8 } } }); // 3*2 < 8 → injured
    assert.equal(d.hit, 5);
    const h = mk([], { attacker: { wounds: { current: 4, max: 8 } } }); // 4*2 = 8 → not injured
    assert.equal(h.hit, 4);
    const s2 = applyShoot(s, { type: 'attackDice', values: [4, 5, 6, 2] });
    assert.deepEqual(rolls(s2), ['fail', 'normal', 'crit', 'fail']);
  });

  test('Lethal 5+: 5s and 6s are crits (core/weaponRules:lethal)', () => {
    const s = applyShoot(mk(['lethal:5']), { type: 'attackDice', values: [5, 6, 4, 2] });
    assert.deepEqual(rolls(s), ['crit', 'crit', 'normal', 'fail']);
  });

  test('values can be rolled with an injected rng', () => {
    const s = applyShoot(mk([]), { type: 'attackDice' }, { rng: fixedDiceRng([2, 3, 4, 5]) });
    assert.deepEqual(s.attack.dice.map((d) => d.value), [2, 3, 4, 5]);
    throwsCode(() => applyShoot(mk([]), { type: 'attackDice' }), 'values-required');
    throwsCode(() => applyShoot(mk([]), { type: 'attackDice', values: [1, 2] }), 'bad-dice-values');
    throwsCode(() => applyShoot(mk([]), { type: 'attackDice', values: [1, 2, 3, 7] }), 'bad-dice-values');
  });
});

describe('shoot: Accurate (core/weaponRules:accurate, core/terrain:vantage)', () => {
  test('Accurate dice are retained as normal successes without rolling, fewer dice rolled', () => {
    let s = applyShoot(mk(['accurate:2']), { type: 'attackDice', accurate: 2, values: [2, 6] });
    assert.equal(s.attack.dice.length, 4);
    assert.deepEqual(s.attack.dice.map((d) => d.value), [null, null, 2, 6]);
    assert.deepEqual(rolls(s), ['normal', 'normal', 'fail', 'crit']);
    s = applyShoot(s, { type: 'endRerolls', side: 'attack' });
    s = applyShoot(s, { type: 'retain' });
    assert.deepEqual(kinds(s), ['normal', 'normal', null, 'crit']);
    assert.deepEqual(s.attack.dice.slice(0, 2).map((d) => d.via), ['accurate', 'accurate']);
  });

  test('the number of Accurate dice is the attacker\'s explicit choice (up to x)', () => {
    throwsCode(() => applyShoot(mk(['accurate:1']), { type: 'attackDice', values: [1, 2, 3] }), 'accurate-required');
    throwsCode(() => applyShoot(mk(['accurate:1']), { type: 'attackDice', accurate: 2, values: [1, 2] }), 'accurate-bad-count');
    const s = applyShoot(mk(['accurate:1']), { type: 'attackDice', accurate: 0, values: [1, 2, 3, 4] });
    assert.equal(s.attack.accurateUsed, 0);
    assert.equal(shootOptions(mk(['accurate:1'])).suggestion.accurate, 1);
  });

  test('Accurate dice cannot be re-rolled (core/concepts:re-roll unrolledDiceCannotReroll)', () => {
    const s = applyShoot(mk(['accurate:1', 'balanced']), { type: 'attackDice', accurate: 1, values: [1, 2, 3] });
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'balanced', dice: ['a0'], values: [6] }), 'reroll-auto-die');
  });

  test('Vantage Accurate stacks with weapon Accurate into Accurate 2 at most', () => {
    assert.equal(mk(['accurate:1'], { context: { vantageAccurate: 1 } }).attack.accurateMax, 2);
    assert.equal(mk([], { context: { vantageAccurate: 2 } }).attack.accurateMax, 2);
    assert.equal(mk(['accurate:1'], { context: { vantageAccurate: 2 } }).attack.accurateMax, 2);
  });

  test('if all dice are Accurate there is nothing to re-roll: straight to retain', () => {
    const s = applyShoot(mk(['accurate:2'], { weapon: { atk: 2 } }), { type: 'attackDice', accurate: 2, values: [] });
    assert.equal(s.sub, 'retain');
  });
});

describe('shoot: re-rolls (core/concepts:re-roll)', () => {
  test('a die can be re-rolled only once, the new result must be kept', () => {
    let s = applyShoot(mk(['balanced']), { type: 'attackDice', values: [1, 2, 3, 6] });
    s = applyShoot(s, { type: 'reroll', side: 'attack', source: 'balanced', dice: ['a0'], values: [2] });
    assert.equal(s.attack.dice[0].value, 2);
    assert.equal(s.attack.dice[0].original, 1);
    assert.equal(s.attack.dice[0].roll, 'fail'); // worse or not, it stays
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'command', dice: ['a0'], values: [6] }), 'reroll-twice');
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'balanced', dice: ['a1'], values: [6] }), 'reroll-source-used');
  });

  test('Balanced re-rolls exactly one die (core/weaponRules:balanced)', () => {
    const s = applyShoot(mk(['balanced']), { type: 'attackDice', values: [1, 2, 3, 6] });
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'balanced', dice: ['a0', 'a1'], values: [6, 6] }), 'reroll-one-die');
  });

  test('Ceaseless: any of the dice showing one result, one at a time, locked to that result (Lite rules: "re-roll any of your attack dice results of one result")', () => {
    let s = applyShoot(mk(['ceaseless'], { weapon: { atk: 5 } }), { type: 'attackDice', values: [2, 3, 2, 6, 2] });
    s = applyShoot(s, { type: 'reroll', side: 'attack', source: 'ceaseless', value: 2, dice: ['a0'], values: [3] });
    assert.deepEqual(s.attack.dice.map((d) => d.value), [3, 3, 2, 6, 2]);
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'ceaseless', value: 3, values: [6] }), 'reroll-value-locked');
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'ceaseless', value: 2, dice: ['a1'], values: [6] }), 'reroll-wrong-value');
    s = applyShoot(s, { type: 'reroll', side: 'attack', source: 'ceaseless', value: 2, values: [6, 6] });
    assert.deepEqual(s.attack.dice.map((d) => d.value), [3, 3, 6, 6, 6]);
  });

  test('Ceaseless without a dice list re-rolls all dice showing the chosen result (core/weaponRules:ceaseless)', () => {
    let s = applyShoot(mk(['ceaseless'], { weapon: { atk: 5 } }), { type: 'attackDice', values: [2, 3, 2, 6, 2] });
    s = applyShoot(s, { type: 'reroll', side: 'attack', source: 'ceaseless', value: 2, values: [4, 5, 1] });
    assert.deepEqual(s.attack.dice.map((d) => d.value), [4, 3, 5, 6, 1]);
    assert.deepEqual(s.attack.dice.map((d) => d.rerolled), [true, false, true, false, true]);
  });

  test('Relentless re-rolls any dice (core/weaponRules:relentless)', () => {
    let s = applyShoot(mk(['relentless']), { type: 'attackDice', values: [1, 2, 3, 4] });
    s = applyShoot(s, { type: 'reroll', side: 'attack', source: 'relentless', dice: ['a0', 'a1', 'a2'], values: [6, 6, 6] });
    assert.deepEqual(rolls(s), ['crit', 'crit', 'crit', 'normal']);
    // core-rules.md §3: with multiple re-rolls you can do them one at a time and see each result
    s = applyShoot(s, { type: 'reroll', side: 'attack', source: 'relentless', dice: ['a3'], values: [1] });
    assert.deepEqual(rolls(s), ['crit', 'crit', 'crit', 'fail']);
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'relentless', dice: ['a3'], values: [6] }), 'reroll-twice');
  });

  test('Command Re-roll is repeatable on different dice and counted for CP (core/ploys:command-re-roll)', () => {
    let s = applyShoot(mk([]), { type: 'attackDice', values: [1, 1, 3, 4] });
    s = applyShoot(s, { type: 'reroll', side: 'attack', source: 'command', dice: ['a0'], values: [5] });
    s = applyShoot(s, { type: 'reroll', side: 'attack', source: 'command', dice: ['a1'], values: [5] });
    assert.equal(s.attack.rerolls.command, 2);
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'balanced', dice: ['a2'], values: [5] }), 'reroll-source-unavailable');
  });

  test('Ammo Resupply grants one attack re-roll (core/equipment:ammo-cache)', () => {
    let s = applyShoot(mk([], { context: { ammoResupply: true } }), { type: 'attackDice', values: [1, 1, 3, 4] });
    s = applyShoot(s, { type: 'reroll', side: 'attack', source: 'ammo-resupply', dice: ['a0'], values: [4] });
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'ammo-resupply', dice: ['a1'], values: [4] }), 'reroll-source-used');
  });

  test('re-rolls happen before retaining: no re-roll once retained', () => {
    const s = toDefence(mk(['balanced']), [1, 4, 4, 4]);
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'attack', source: 'balanced', dice: ['a0'], values: [6] }), 'wrong-step');
  });

  test('re-roll suggestion targets fails', () => {
    const s = applyShoot(mk(['ceaseless']), { type: 'attackDice', values: [2, 2, 1, 5] });
    assert.deepEqual(shootOptions(s).suggestion, { type: 'reroll', source: 'ceaseless', value: 2, side: 'attack' });
  });
});

describe('shoot: Punishing / Rending / Severe (core/weaponRules:punishing|rending|severe)', () => {
  test('Punishing retains one fail as a normal if a crit is retained', () => {
    const s = toDefence(mk(['punishing']), [6, 1, 2, 3], { punishing: 'a1' });
    assert.deepEqual(kinds(s), ['crit', 'normal', null, null]);
    throwsCode(() => toDefence(mk(['punishing']), [5, 1, 2, 3], { punishing: 'a1' }), 'punishing-unavailable');
  });

  test('Rending upgrades one rolled normal to a crit if a crit is retained', () => {
    const s = toDefence(mk(['rending']), [6, 4, 2, 3], { rending: 'a1' });
    assert.deepEqual(kinds(s), ['crit', 'crit', null, null]);
    throwsCode(() => toDefence(mk(['rending']), [5, 4, 2, 3], { rending: 'a1' }), 'rending-unavailable');
  });

  test('Rending cannot upgrade an Accurate die: a die is retained only once (core-rules.md §3 retain)', () => {
    const s = applyShoot(mk(['rending', 'accurate:1']), { type: 'attackDice', accurate: 1, values: [6, 4, 2] });
    const r = applyShoot(s, { type: 'endRerolls', side: 'attack' });
    throwsCode(() => applyShoot(r, { type: 'retain', rending: 'a0' }), 'rending-bad-die');
  });

  test('Lethal crits enable Rending (core/weaponRules:lethal + rending)', () => {
    const s = toDefence(mk(['lethal:5', 'rending']), [5, 4, 1, 1], { rending: 'a1' });
    assert.deepEqual(kinds(s), ['crit', 'crit', null, null]);
  });

  test('Severe changes one normal to a crit only if no crit was retained', () => {
    const s = toDefence(mk(['severe']), [4, 5, 2, 1], { severe: 'a0' });
    assert.deepEqual(kinds(s), ['crit', 'normal', null, null]);
    assert.equal(s.attack.critRetained, true);
    throwsCode(() => toDefence(mk(['severe']), [6, 5, 2, 1], { severe: 'a1' }), 'severe-unavailable');
  });

  test('Severe may change an Accurate die ("change a retained die", core-rules.md §3)', () => {
    const s = toDefence(mk(['severe', 'accurate:1']), [4, 2, 1], { severe: 'a0' }, 1);
    assert.equal(s.attack.dice[0].kind, 'crit');
  });

  test('Severe blocks Punishing and Rending (core/weaponRules:severe doesNotTrigger)', () => {
    const base = () => {
      let s = applyShoot(mk(['severe', 'rending', 'punishing']), { type: 'attackDice', values: [4, 5, 2, 1] });
      return applyShoot(s, { type: 'endRerolls', side: 'attack' });
    };
    const opts = shootOptions(base());
    assert.equal(opts.severe.available, true);
    assert.equal(opts.rending.available, false);
    assert.equal(opts.punishing.available, false);
    throwsCode(() => applyShoot(base(), { type: 'retain', severe: 'a0', rending: 'a1' }), 'rending-unavailable');
    throwsCode(() => applyShoot(base(), { type: 'retain', severe: 'a0', punishing: 'a2' }), 'punishing-unavailable');
  });

  test('Severe still triggers Devastating and Piercing Crits (core/weaponRules:severe stillTriggers)', () => {
    const s = toDefence(mk(['severe', 'devastating:2', 'piercing-crits:1']), [4, 5, 2, 1], { severe: 'a0' });
    assert.equal(s.devastating.damage, 2);
    assert.equal(s.target.wounds.current, 8);
    assert.equal(s.defence.count, 2);
  });

  test('optional rules are never auto-applied: retain {} leaves dice as rolled', () => {
    const s = toDefence(mk(['rending', 'punishing']), [6, 4, 1, 1]);
    assert.deepEqual(kinds(s), ['crit', 'normal', null, null]);
    const sug = shootOptions(applyShoot(applyShoot(mk(['rending', 'punishing']), { type: 'attackDice', values: [6, 4, 1, 1] }), { type: 'endRerolls', side: 'attack' })).suggestion;
    assert.deepEqual(sug, { type: 'retain', punishing: 'a2', rending: 'a1' });
  });
});

describe('shoot: obscured (core/concepts:obscured)', () => {
  const obsc = (wr, o = {}) => mk(wr, { ...o, context: { obscured: true, ...(o.context || {}) } });

  test('attacker must discard one success of their choice; crits are retained as normals', () => {
    let s = applyShoot(obsc([]), { type: 'attackDice', values: [6, 4, 5, 1] });
    s = applyShoot(s, { type: 'endRerolls', side: 'attack' });
    throwsCode(() => applyShoot(s, { type: 'retain' }), 'obscured-discard-required');
    throwsCode(() => applyShoot(s, { type: 'retain', discard: 'a3' }), 'obscured-discard-bad-die');
    s = applyShoot(s, { type: 'retain', discard: 'a1' });
    assert.deepEqual(kinds(s), ['normal', null, 'normal', null]);
    assert.equal(s.attack.dice[0].downgraded, true);
    assert.equal(s.attack.critRetained, false);
  });

  test('Lethal cannot make crits when obscured (precedence over all rules)', () => {
    const s = toDefence(obsc(['lethal:5']), [5, 6, 4, 1], { discard: 'a2' });
    assert.deepEqual(kinds(s), ['normal', 'normal', null, null]);
  });

  test('Interpretation: Rending/Punishing need a retained crit, none is retained when obscured; Severe has no effect and is not offered', () => {
    let s = applyShoot(obsc(['rending', 'punishing', 'severe']), { type: 'attackDice', values: [6, 4, 1, 1] });
    s = applyShoot(s, { type: 'endRerolls', side: 'attack' });
    const o = shootOptions(s);
    assert.equal(o.rending.reason, 'obscured');
    assert.equal(o.punishing.reason, 'obscured');
    assert.equal(o.severe.reason, 'obscured');
    throwsCode(() => applyShoot(s, { type: 'retain', discard: 'a0', rending: 'a1' }), 'rending-unavailable');
    throwsCode(() => applyShoot(s, { type: 'retain', discard: 'a0', severe: 'a1' }), 'severe-unavailable');
  });

  test('no Devastating, Stun or Piercing Crits when obscured (no crit is retained)', () => {
    const s = toDefence(obsc(['devastating:3', 'stun', 'piercing-crits:1']), [6, 6, 4, 1], { discard: 'a2' });
    assert.equal(s.devastating.damage, 0);
    assert.equal(s.defence.count, 3);
  });

  test('discarding the only success ends the sequence with no damage; discard not allowed if not obscured', () => {
    const s = toDefence(obsc([]), [6, 1, 1, 1], { discard: 'a0' });
    assert.equal(s.step, 'done');
    assert.equal(s.result.damage, 0);
    throwsCode(() => toDefence(mk([]), [6, 1, 1, 1], { discard: 'a0' }), 'discard-unavailable');
  });
});

describe('shoot: defence dice, Piercing, cover (core/procedures:shoot roll-defence-dice)', () => {
  test('3 defence dice, minus Piercing x (core/weaponRules:piercing)', () => {
    assert.equal(toDefence(mk([]), [4, 1, 1, 1]).defence.count, 3);
    assert.equal(toDefence(mk(['piercing:1']), [4, 1, 1, 1]).defence.count, 2);
    assert.equal(toDefence(mk(['piercing:2']), [4, 1, 1, 1]).defence.count, 1);
  });

  test('Piercing Crits only with a retained crit (core/weaponRules:piercing-crits)', () => {
    assert.equal(toDefence(mk(['piercing-crits:1']), [4, 1, 1, 1]).defence.count, 3);
    assert.equal(toDefence(mk(['piercing-crits:1']), [6, 1, 1, 1]).defence.count, 2);
  });

  test('smoke reduces Piercing (Crits) 2 to 1 (core/equipment:utility-grenades smoke)', () => {
    assert.equal(defenceDiceCount({ piercing: 2, piercingCrits: 0 }, false, true), 2);
    assert.equal(defenceDiceCount({ piercing: 0, piercingCrits: 2 }, true, true), 2);
    assert.equal(defenceDiceCount({ piercing: 1, piercingCrits: 0 }, false, true), 2);
  });

  test('cover save: one normal success retained unrolled, as one of the 3 dice; choice is explicit', () => {
    let s = toDefence(mk([], { context: { inCover: true } }), [4, 4, 1, 1]);
    assert.deepEqual(coverOptions(s), ['none', 'normal']);
    throwsCode(() => applyShoot(s, { type: 'defenceDice', values: [1, 1, 1] }), 'cover-choice-required');
    s = applyShoot(s, { type: 'defenceDice', cover: 'normal', values: [5, 2] });
    assert.deepEqual(s.defence.dice.map((d) => [d.auto, d.roll]), [[true, 'normal'], [false, 'normal'], [false, 'fail']]);
    s = applyShoot(s, { type: 'endRerolls', side: 'defence' });
    assert.equal(s.step, 'resolve-defence-dice');
    s = applyShoot(s, { type: 'allocate', blocks: [{ by: ['d0'], blocks: 'a0' }, { by: ['d1'], blocks: 'a1' }] });
    assert.equal(s.result.damage, 0);
  });

  test('Saturate: no cover saves (core/weaponRules:saturate)', () => {
    const s = toDefence(mk(['saturate'], { context: { inCover: true, improvedCoverSave: true } }), [4, 1, 1, 1]);
    assert.deepEqual(coverOptions(s), ['none']);
    throwsCode(() => applyShoot(s, { type: 'defenceDice', cover: 'normal', values: [1, 1] }), 'cover-unavailable');
  });

  test('improved cover save (Vantage): crit cover OR one additional cover save (core/terrain:vantage)', () => {
    const s = toDefence(mk([], { context: { inCover: true, improvedCoverSave: true } }), [6, 1, 1, 1]);
    assert.deepEqual(coverOptions(s), ['none', 'normal', 'crit', 'double']);
    const c = applyShoot(s, { type: 'defenceDice', cover: 'crit', values: [1, 1] });
    assert.equal(c.defence.dice[0].roll, 'crit');
    const d = applyShoot(s, { type: 'defenceDice', cover: 'double', values: [1] });
    assert.deepEqual(d.defence.dice.map((x) => x.auto), [true, true, false]);
    // vs a single crit hit, both options block it fully: crit save, or the 2 normals as a pair
    assert.equal(shootOptions(s).expectedDamage.crit, 0);
    assert.equal(shootOptions(s).expectedDamage.double, 0);
  });

  test('cover die cannot be re-rolled; defender Command Re-roll counted', () => {
    let s = toDefence(mk([], { context: { inCover: true } }), [4, 1, 1, 1]);
    s = applyShoot(s, { type: 'defenceDice', cover: 'normal', values: [1, 2] });
    throwsCode(() => applyShoot(s, { type: 'reroll', side: 'defence', source: 'command', dice: ['d0'], values: [6] }), 'reroll-auto-die');
    s = applyShoot(s, { type: 'reroll', side: 'defence', source: 'command', dice: ['d1'], values: [6] });
    s = applyShoot(s, { type: 'endRerolls', side: 'defence' });
    s = applyShoot(s, { type: 'allocate', blocks: [{ by: ['d0'], blocks: 'a0' }] });
    assert.equal(s.result.commandRerolls.defender, 1);
  });

  test('Protective: Save improved by 1, max 2+ (core/terrain:protective)', () => {
    assert.equal(mk([], { target: { save: 4 }, context: { protective: true } }).save, 3);
    assert.equal(mk([], { target: { save: 2 }, context: { protective: true } }).save, 2);
  });

  test('no attack successes → no defence step, 0 damage', () => {
    const s = toDefence(mk([]), [1, 2, 3, 1]);
    assert.equal(s.step, 'done');
    assert.equal(s.defence, null);
    assert.equal(s.result.damage, 0);
  });
});

describe('shoot: blocking (core/procedures:shoot resolve-defence-dice)', () => {
  const toAllocate = (wr, atk, def, ctx = {}) => {
    let s = toDefence(mk(wr, { context: ctx }), atk);
    s = applyShoot(s, { type: 'defenceDice', ...(ctx.inCover ? { cover: 'none' } : {}), values: def });
    if (s.sub === 'reroll') s = applyShoot(s, { type: 'endRerolls', side: 'defence' });
    return s;
  };

  test('two normal saves block one crit when shooting', () => {
    let s = toAllocate([], [6, 1, 1, 1], [4, 5, 1]);
    s = applyShoot(s, { type: 'allocate', blocks: [{ by: ['d0', 'd1'], blocks: 'a0' }] });
    assert.equal(s.result.damage, 0);
  });

  test('one normal save cannot block a crit; a die cannot be used twice', () => {
    const s = toAllocate([], [6, 4, 1, 1], [4, 5, 1]);
    throwsCode(() => applyShoot(s, { type: 'allocate', blocks: [{ by: ['d0'], blocks: 'a0' }] }), 'normal-cannot-block-crit');
    throwsCode(() => applyShoot(s, { type: 'allocate', blocks: [{ by: ['d0'], blocks: 'a1' }, { by: ['d0', 'd1'], blocks: 'a0' }] }), 'defence-die-used-twice');
  });

  test('suggested allocation is the optimal one', () => {
    const s = toAllocate([], [6, 4, 1, 1], [4, 5, 1]); // 1 crit (4 dmg) + 1 normal (3 dmg) vs 2 normal saves
    const o = shootOptions(s);
    assert.equal(o.expectedDamage, 3); // pair on the crit, take the normal
    const done = applyShoot(s, o.suggestion);
    assert.equal(done.result.damage, 3);
  });

  test('Brutal when shooting: only crit saves can block (core/weaponRules:brutal; OPEN_QUESTIONS C5 per brief)', () => {
    const s = toAllocate(['brutal'], [4, 4, 1, 1], [4, 6, 1]);
    throwsCode(() => applyShoot(s, { type: 'allocate', blocks: [{ by: ['d0'], blocks: 'a0' }] }), 'brutal-crit-only');
    const done = applyShoot(s, { type: 'allocate', blocks: [{ by: ['d1'], blocks: 'a0' }] });
    assert.equal(done.result.damage, 3);
    // only normal saves → no blocking decision, resolved automatically
    const auto = toAllocate(['brutal'], [4, 4, 1, 1], [4, 5, 1]);
    assert.equal(auto.step, 'done');
    assert.equal(auto.result.damage, 6);
  });

  test('defender may choose not to block (partial allocation)', () => {
    const s = applyShoot(toAllocate([], [4, 1, 1, 1], [4, 1, 1]), { type: 'allocate', blocks: [] });
    assert.equal(s.result.damage, 3);
  });
});

describe('shoot: Devastating, Stun, results (core/weaponRules:devastating|stun)', () => {
  test('Devastating x per retained crit immediately; the crit can still be resolved', () => {
    let s = toDefence(mk(['devastating:2']), [6, 6, 1, 1]);
    assert.equal(s.target.wounds.current, 6);
    s = applyShoot(s, { type: 'defenceDice', values: [1, 1, 1] });
    s = applyShoot(s, { type: 'endRerolls', side: 'defence' });
    assert.equal(s.step, 'done');
    assert.equal(s.result.devastatingDamage, 4);
    assert.equal(s.result.attackDamage, 8);
    assert.equal(s.result.damage, 12);
    assert.equal(s.result.target.woundsAfter, -2);
    assert.equal(s.result.target.incapacitated, true);
  });

  test('Devastating with distance reports splash for the UI (devastating:2@1)', () => {
    const s = toDefence(mk(['devastating:2@1']), [6, 1, 1, 1]);
    assert.deepEqual(s.devastating.splash, { damage: 2, distance: 1 });
  });

  test('Devastating that incapacitates the target ends the sequence', () => {
    const s = toDefence(mk(['devastating:3'], { target: { wounds: { current: 3, max: 8 } } }), [6, 4, 1, 1]);
    assert.equal(s.step, 'done');
    assert.equal(s.result.incapacitatedByDevastating, true);
    assert.equal(s.result.target.incapacitated, true);
  });

  test('Stun flag only if a crit is retained', () => {
    const go = (vals) => {
      let s = toDefence(mk(['stun']), vals);
      s = applyShoot(s, { type: 'defenceDice', values: [1, 1, 1] });
      return applyShoot(s, { type: 'endRerolls', side: 'defence' }).result;
    };
    assert.equal(go([6, 1, 1, 1]).stun, true);
    assert.equal(go([5, 1, 1, 1]).stun, false);
  });

  test('injured/incapacitated flags; injury applies after the action', () => {
    let s = toDefence(mk([], { target: { wounds: { current: 8, max: 10 } } }), [4, 4, 1, 1]);
    s = applyShoot(s, { type: 'defenceDice', values: [1, 1, 1] });
    s = applyShoot(s, { type: 'endRerolls', side: 'defence' });
    assert.equal(s.result.target.woundsAfter, 2);
    assert.equal(s.result.target.injured, true); // 2*2 < 10
    assert.equal(s.result.target.becameInjured, true);
    assert.equal(s.result.target.incapacitated, false);
  });
});

describe('shoot: Hot (core/weaponRules:hot)', () => {
  const finish = (s) => {
    s = toDefence(s, [1, 1, 1, 1]);
    return s;
  };
  test('roll < Hit → damage = 2 × roll; else none', () => {
    let s = finish(mk(['hot']));
    assert.equal(s.step, 'hot');
    assert.equal(applyShoot(s, { type: 'hotRoll', value: 3 }).result.hot.damage, 6);
    assert.equal(applyShoot(s, { type: 'hotRoll', value: 4 }).result.hot.damage, 0);
  });

  test('Hit modifiers made during shooting affect the roll (injured: 5+ → a 4 hurts)', () => {
    const s = finish(mk(['hot'], { attacker: { injured: true, wounds: { current: 3, max: 8 } } }));
    const r = applyShoot(s, { type: 'hotRoll', value: 4 }).result;
    assert.equal(r.hot.damage, 8);
    assert.equal(r.attacker.incapacitated, true);
  });

  test('rolled once per action: Blast plan gives the Hot check only to the last sequence', () => {
    const plan = planShootSequences({
      weapon: zapper(['blast:2', 'hot']),
      primary: { target: target(), context: { inCover: true, obscured: true } },
      secondaries: [{ target: target() }, { target: target(), context: { vantageAccurate: 1 } }],
    });
    assert.deepEqual(plan.map((p) => p.context.hotCheck), [false, false, true]);
    // Blast secondaries inherit cover and obscured from the primary (core/weaponRules:blast inheritsCoverObscured)
    assert.ok(plan.every((p) => p.context.inCover && p.context.obscured));
    assert.equal(plan[2].context.vantageAccurate, 1);
    const seqs = plan.map(createShoot);
    assert.equal(finish(seqs[0]).step, 'done');
    assert.equal(toDefence(seqs[2], [1, 1, 1, 1], {}, 0).step, 'hot');
  });

  test('Torrent secondaries keep their own context; non-Blast/Torrent weapons have no secondaries', () => {
    const plan = planShootSequences({
      weapon: zapper(['torrent:1']),
      primary: { target: target(), context: { inCover: true } },
      secondaries: [{ target: target(), context: { inCover: false } }],
    });
    assert.equal(plan[1].context.inCover, false);
    throwsCode(() => planShootSequences({ weapon: zapper([]), primary: { target: target() }, secondaries: [{ target: target() }] }), 'no-secondaries');
  });
});

describe('shoot: state machine hygiene', () => {
  test('state stays JSON-serialisable and inputs are not mutated', () => {
    const s0 = mk(['devastating:1', 'rending']);
    const snap = JSON.stringify(s0);
    let s = toDefence(s0, [6, 4, 1, 1], { rending: 'a1' });
    assert.equal(JSON.stringify(s0), snap);
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  });

  test('wrong-step and unknown actions are rejected', () => {
    throwsCode(() => applyShoot(mk([]), { type: 'retain' }), 'wrong-step');
    throwsCode(() => applyShoot(mk([]), { type: 'fly' }), 'unknown-action');
  });

  test('unknown weapon rules become warnings, not crashes', () => {
    const s = mk(['laser-eyes', '*poison']);
    assert.equal(s.warnings[0].error, 'unknown-rule');
    assert.equal(s.profile.custom[0].id, 'poison');
  });

  test('runShoot full sequence with an rng', () => {
    const s = runShoot(mk([]), [
      { type: 'attackDice' }, { type: 'endRerolls', side: 'attack' }, { type: 'retain' },
      { type: 'defenceDice' }, { type: 'endRerolls', side: 'defence' },
    ], { rng: fixedDiceRng([4, 4, 6, 1, 1, 1, 1]) }); // no defence successes → resolved without an allocation step
    assert.equal(s.step, 'done');
    assert.equal(s.result.damage, 3 + 3 + 4);
  });
});
