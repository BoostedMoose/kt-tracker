import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseWeaponRule, parseWeaponRules, validateWeaponRules, weaponProfile, knownRulesFromPack, CORE_WEAPON_RULES,
} from '../../app/src/engine/weapon-rules.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const core = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'data', 'packs', 'core.json'), 'utf8'));

describe('parseWeaponRule (token format)', () => {
  test('bare ids and numeric params', () => {
    assert.deepEqual(parseWeaponRule('saturate').rule, { id: 'saturate', token: 'saturate' });
    assert.equal(parseWeaponRule('accurate:1').rule.x, 1);
    assert.equal(parseWeaponRule('piercing-crits:1').rule.x, 1);
    assert.equal(parseWeaponRule('limited:1').rule.x, 1);
  });

  test('threshold (lethal:5 = Lethal 5+), lenient trailing +', () => {
    assert.equal(parseWeaponRule('lethal:5').rule.x, 5);
    assert.equal(parseWeaponRule('lethal:5+').rule.x, 5);
    assert.equal(parseWeaponRule('lethal:7').ok, false);
  });

  test('distances in inches (range, blast, torrent)', () => {
    assert.equal(parseWeaponRule('range:6').rule.x, 6);
    assert.equal(parseWeaponRule('blast:2').rule.x, 2);
    assert.equal(parseWeaponRule('torrent:1"').rule.x, 1);
  });

  test('devastating with optional distance: devastating:3@1 = 1" Devastating 3', () => {
    assert.deepEqual(parseWeaponRule('devastating:3@1').rule, { id: 'devastating', token: 'devastating:3@1', x: 3, distance: 1 });
    assert.equal(parseWeaponRule('devastating:2').rule.distance, undefined);
  });

  test('heavy with optional move action', () => {
    assert.equal(parseWeaponRule('heavy').rule.only, undefined);
    assert.equal(parseWeaponRule('heavy:dash').rule.only, 'dash');
    assert.equal(parseWeaponRule('heavy:reposition').rule.only, 'reposition');
  });

  test('team rules prefixed * pass through untouched', () => {
    assert.deepEqual(parseWeaponRule('*poison').rule, { id: 'poison', token: '*poison', custom: true });
    assert.equal(parseWeaponRule('*fictional-thing:2"').rule.raw, '2"');
  });

  test('errors: unknown id, missing/bad/unexpected params', () => {
    assert.equal(parseWeaponRule('laser-eyes').error, 'unknown-rule');
    assert.equal(parseWeaponRule('piercing').error, 'missing-param');
    assert.equal(parseWeaponRule('piercing:x').error, 'bad-param');
    assert.equal(parseWeaponRule('balanced:1').error, 'unexpected-param');
    assert.equal(parseWeaponRule('').error, 'empty-token');
  });

  test('parseWeaponRules / validateWeaponRules on the core frag/krak grenades', () => {
    const eq = core.collections.equipment.find((e) => e.id === 'explosive-grenades');
    for (const w of eq.weapons) assert.deepEqual(validateWeaponRules(w.wr), [], w.id);
    const { rules, errors } = parseWeaponRules(['range:6', 'blast:2', 'saturate', 'bogus']);
    assert.equal(rules.length, 3);
    assert.deepEqual(errors, [{ token: 'bogus', error: 'unknown-rule', id: 'bogus' }]);
    assert.equal(validateWeaponRules('nope')[0].error, 'not-an-array');
  });

  test('every core pack weapon rule id is known with a matching param kind', () => {
    const known = knownRulesFromPack(core.collections.weaponRules);
    for (const e of core.collections.weaponRules) assert.ok(known[e.id], e.id);
    for (const id of Object.keys(CORE_WEAPON_RULES)) {
      assert.ok(core.collections.weaponRules.some((e) => e.id === id), `${id} missing in core pack`);
      assert.equal(known[id], CORE_WEAPON_RULES[id], id);
    }
  });

  test('knownRulesFromPack lets imported packs add rules', () => {
    const known = knownRulesFromPack([{ id: 'fictional-zap', param: 'number' }]);
    assert.equal(parseWeaponRule('fictional-zap:2', known).rule.x, 2);
  });
});

describe('weaponProfile', () => {
  test('flags and params', () => {
    const p = weaponProfile(['accurate:1', 'lethal:5', 'piercing:1', 'devastating:3@1', 'hot', 'stun', 'seek-light', '*poison']);
    assert.equal(p.accurate, 1);
    assert.equal(p.lethal, 5);
    assert.equal(p.piercing, 1);
    assert.deepEqual(p.devastating, { x: 3, distance: 1 });
    assert.ok(p.hot && p.stun && p.seekLight);
    assert.equal(p.custom[0].id, 'poison');
  });

  test('several Accurate instances may be treated as Accurate 2 (core/weaponRules:accurate multipleInstances)', () => {
    assert.equal(weaponProfile(['accurate:1', 'accurate:1']).accurate, 2);
    assert.equal(weaponProfile(['accurate:2', 'accurate:1']).accurate, 2);
  });

  test('duplicate rules with x: the best x is used (core-rules.md §6 General)', () => {
    assert.equal(weaponProfile(['lethal:5', 'lethal:4']).lethal, 4);
    assert.equal(weaponProfile(['piercing:1', 'piercing:2']).piercing, 2);
  });
});
