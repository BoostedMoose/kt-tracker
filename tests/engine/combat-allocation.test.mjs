// Defence allocation (shooting). Spec: core/procedures:shoot resolve-defence-dice (1 normal blocks 1 normal,
// 2 normals block 1 crit, 1 crit blocks either); core/weaponRules:brutal (crit saves only).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { optimalAllocation, validateAllocation } from '../../app/src/engine/combat.js';

const dice = (prefix, list) => list.map((kind, i) => ({ id: `${prefix}${i}`, kind }));
const A = (...k) => dice('a', k);
const D = (...k) => dice('d', k);

/** brute force over every valid allocation to cross-check optimalAllocation */
function bruteMin(attack, defence, dmg, opts = {}) {
  const atk = attack.filter((d) => d.kind);
  const def = defence.filter((d) => d.kind);
  let best = Infinity;
  const rec = (ai, usedDef, dmgSoFar) => {
    if (ai === atk.length) { best = Math.min(best, dmgSoFar); return; }
    const a = atk[ai];
    const own = dmg[a.kind === 'crit' ? 1 : 0];
    rec(ai + 1, usedDef, dmgSoFar + own); // not blocked
    const free = def.filter((d) => !usedDef.has(d.id));
    for (let i = 0; i < free.length; i++) {
      const b1 = [free[i].id];
      if (!validateAllocation(atk, def, [{ by: b1, blocks: a.id }], opts).length) rec(ai + 1, new Set([...usedDef, ...b1]), dmgSoFar);
      for (let j = i + 1; j < free.length; j++) {
        const b2 = [free[i].id, free[j].id];
        if (!validateAllocation(atk, def, [{ by: b2, blocks: a.id }], opts).length) rec(ai + 1, new Set([...usedDef, ...b2]), dmgSoFar);
      }
    }
  };
  rec(0, new Set(), 0);
  return best;
}

describe('optimalAllocation (shooting)', () => {
  test('dmg 3/4, crit + normal hit vs 2 normal saves → pair the crit, take 3', () => {
    const r = optimalAllocation({ attack: A('crit', 'normal'), defence: D('normal', 'normal'), dmg: [3, 4] });
    assert.equal(r.damage, 3);
    assert.deepEqual(r.blocks, [{ by: ['d0', 'd1'], blocks: 'a0' }]);
  });

  test('dmg 3/4, crit + 2 normal hits vs 2 normal saves → block both normals, take 4', () => {
    const r = optimalAllocation({ attack: A('crit', 'normal', 'normal'), defence: D('normal', 'normal'), dmg: [3, 4] });
    assert.equal(r.damage, 4);
    assert.equal(r.blocks.length, 2);
    assert.ok(r.blocks.every((b) => b.by.length === 1));
  });

  test('crit save goes on the crit, normal on the normal', () => {
    const r = optimalAllocation({ attack: A('crit', 'normal'), defence: D('crit', 'normal'), dmg: [2, 6] });
    assert.equal(r.damage, 0);
    assert.deepEqual(validateAllocation(A('crit', 'normal'), D('crit', 'normal'), r.blocks), []);
  });

  test('odd profile where normal dmg > crit dmg: crit save on the normal', () => {
    const r = optimalAllocation({ attack: A('crit', 'normal'), defence: D('crit'), dmg: [5, 1] });
    // naive "crit save on the crit" leaves the normal: 5; optimal: crit save on the normal → 1
    assert.equal(r.damage, 1);
    assert.deepEqual(r.blocks, [{ by: ['d0'], blocks: 'a1' }]);
  });

  test('2 crits vs 1 crit save + 2 normal saves → all blocked', () => {
    assert.equal(optimalAllocation({ attack: A('crit', 'crit'), defence: D('crit', 'normal', 'normal'), dmg: [3, 5] }).damage, 0);
  });

  test('3 normal saves vs crit + normal (dmg 4/5): pair on crit + single on normal', () => {
    const r = optimalAllocation({ attack: A('crit', 'normal'), defence: D('normal', 'normal', 'normal'), dmg: [4, 5] });
    assert.equal(r.damage, 0);
  });

  test('Brutal: normal saves are useless (core/weaponRules:brutal)', () => {
    const r = optimalAllocation({ attack: A('normal', 'crit'), defence: D('normal', 'normal', 'crit'), dmg: [3, 4], brutal: true });
    assert.equal(r.damage, 3);
    assert.deepEqual(r.blocks, [{ by: ['d2'], blocks: 'a1' }]);
  });

  test('melee rule (no pairs) is supported: 2 normals cannot block a crit', () => {
    assert.deepEqual(validateAllocation(A('crit'), D('normal', 'normal'), [{ by: ['d0', 'd1'], blocks: 'a0' }], { twoNormalsBlockCrit: false }), ['two-normals-cannot-block-crit']);
    assert.equal(optimalAllocation({ attack: A('crit'), defence: D('normal', 'normal'), dmg: [3, 4], twoNormalsBlockCrit: false }).damage, 4);
  });

  test('matches brute force on many random-ish cases', () => {
    const kindsOf = (n, seed) => Array.from({ length: n }, (_, i) => [null, 'normal', 'crit'][(seed * 7 + i * 13) % 3]);
    for (let s = 0; s < 120; s++) {
      const attack = dice('a', kindsOf(1 + (s % 5), s));
      const defence = dice('d', kindsOf(s % 4, s + 3));
      for (const dmg of [[3, 4], [2, 6], [5, 1], [4, 4]]) {
        for (const brutal of [false, true]) {
          const r = optimalAllocation({ attack, defence, dmg, brutal });
          assert.deepEqual(validateAllocation(attack, defence, r.blocks, { brutal }), []);
          assert.equal(r.damage, bruteMin(attack, defence, dmg, { brutal }), JSON.stringify({ attack, defence, dmg, brutal }));
        }
      }
    }
  });
});

describe('validateAllocation', () => {
  test('rejects illegal blocks', () => {
    const atk = A('crit', 'normal');
    const def = D('normal', 'crit', 'normal');
    assert.deepEqual(validateAllocation(atk, def, [{ by: ['d0'], blocks: 'a0' }]), ['normal-cannot-block-crit']);
    assert.deepEqual(validateAllocation(atk, def, [{ by: ['d0', 'd2'], blocks: 'a1' }]), ['pair-only-blocks-crit']);
    assert.deepEqual(validateAllocation(atk, def, [{ by: ['d0', 'd1'], blocks: 'a0' }]), ['pair-must-be-two-normals']);
    assert.deepEqual(validateAllocation(atk, def, [{ by: ['d1'], blocks: 'a0' }, { by: ['d1'], blocks: 'a1' }]), ['defence-die-used-twice']);
    assert.deepEqual(validateAllocation(atk, def, [{ by: ['d1'], blocks: 'a0' }, { by: ['d0'], blocks: 'a0' }]), ['attack-die-blocked-twice', 'normal-cannot-block-crit']);
    assert.deepEqual(validateAllocation(atk, def, [{ by: ['zz'], blocks: 'a0' }]), ['block-unknown-defence-die']);
    assert.deepEqual(validateAllocation(atk, def, [{ by: [], blocks: 'a0' }]), ['block-bad-shape']);
  });
});
