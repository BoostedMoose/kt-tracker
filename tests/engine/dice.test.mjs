import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  rollD6, rollDice, rollD3, d3FromD6, classifyDie, modifyStat, assertDieValues, createSeededRng, fixedDiceRng, isDieValue,
} from '../../app/src/engine/dice.js';

describe('dice primitives (core/concepts:dice)', () => {
  test('rollD6 maps rng [0,1) onto 1..6', () => {
    assert.equal(rollD6(() => 0), 1);
    assert.equal(rollD6(() => 0.9999), 6);
    assert.equal(rollD6(() => 0.5), 4);
    assert.throws(() => rollD6(() => 1), RangeError);
    assert.throws(() => rollD6(), TypeError);
  });

  test('seeded rng is deterministic and in range', () => {
    const a = rollDice(50, createSeededRng(42));
    const b = rollDice(50, createSeededRng(42));
    assert.deepEqual(a, b);
    assert.ok(a.every(isDieValue));
    assert.ok(new Set(a).size > 3);
  });

  test('fixedDiceRng replays exact values', () => {
    assert.deepEqual(rollDice(6, fixedDiceRng([1, 2, 3, 4, 5, 6])), [1, 2, 3, 4, 5, 6]);
  });

  test('D3 = D6 halved, rounded up (core/concepts:dice d3)', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(d3FromD6), [1, 1, 2, 2, 3, 3]);
    assert.equal(rollD3(fixedDiceRng([5])), 3);
  });

  test('assertDieValues validates count and range', () => {
    assert.deepEqual(assertDieValues([1, 6], 2), [1, 6]);
    assert.throws(() => assertDieValues([0], 1));
    assert.throws(() => assertDieValues([7], 1));
    assert.throws(() => assertDieValues([2.5], 1));
    assert.throws(() => assertDieValues([1, 2], 3));
  });
});

describe('classifyDie (core-rules.md §5a step 3)', () => {
  test('success on x+, 6 always crit, 1 always fail', () => {
    assert.equal(classifyDie(4, 4), 'normal');
    assert.equal(classifyDie(3, 4), 'fail');
    assert.equal(classifyDie(6, 4), 'crit');
    assert.equal(classifyDie(1, 4), 'fail');
  });

  test('1 fails even with Hit improved below 2+ (no general cap, OPEN_QUESTIONS C2)', () => {
    assert.equal(classifyDie(1, 1), 'fail');
    assert.equal(classifyDie(1, 0), 'fail');
    assert.equal(classifyDie(2, 1), 'normal');
  });

  test('6 is a crit even when Hit is worse than 6+', () => {
    assert.equal(classifyDie(6, 7), 'crit');
    assert.equal(classifyDie(5, 7), 'fail');
  });

  test('Lethal 5+ makes successes of 5+ crits, but only successes (core/weaponRules:lethal)', () => {
    assert.equal(classifyDie(5, 4, 5), 'crit');
    assert.equal(classifyDie(4, 4, 5), 'normal');
    assert.equal(classifyDie(5, 6, 5), 'fail');
  });

  test('modifyStat: improve lowers, worsen raises, no clamp', () => {
    assert.equal(modifyStat(4, { improve: 1 }), 3);
    assert.equal(modifyStat(4, { worsen: 1 }), 5);
    assert.equal(modifyStat(2, { improve: 2 }), 0);
  });
});
