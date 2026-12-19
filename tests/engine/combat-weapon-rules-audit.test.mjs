// Weapon-rules audit (2026-12-19, docs/research/weapon-rules-audit.md): pins the official wording of every core weapon
// rule against the pack data, the texts and the resolvers. All weapon profiles are invented and fictional.
// Sources cited per test:
//   [LITE-EN] Kill Team Lite Rules, Jul 2025, weapon rules (local/sources/gw/eng_jul25_kt_lite_rules-*.txt)
//   [LITE-DE] Kurzregeln für Kill Team, Jul 2025, Waffenregeln (local/sources/gw/ger_jul25_kt_lite_rules-*.txt)
//   [LOG]     Core Rules Update Log Nov '26, errata + rules commentary (local/sources/gw/*core_rules_update_log*.txt)
//   [WP]      Wahapedia appendix, weapon rules (https://wahapedia.ru/kill-team3/the-rules/appendix/, read 2026-12-19)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createShoot, applyShoot, createFight, applyFight, hotDamage, SIDES,
} from '../../app/src/engine/combat.js';
import { weaponProfile, CORE_WEAPON_RULES } from '../../app/src/engine/weapon-rules.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), 'utf8'));
const core = readJson('app', 'data', 'packs', 'core.json');
const texts = { de: readJson('app', 'data', 'i18n', 'de', 'core.json'), en: readJson('app', 'data', 'i18n', 'en', 'core.json') };

const gun = (wr = [], o = {}) => ({ name: 'Glutwerfer (fiktiv)', atk: 4, hit: 4, dmg: [3, 4], wr, ...o });
const tgt = (o = {}) => ({ save: 4, wounds: { current: 12, max: 12 }, order: 'engage', ...o });
const W = (current, max = 12) => ({ current, max });

/** roll the attack dice, end re-rolls, retain (no options) */
function toAfterRetain(s, values, retain = {}) {
  s = applyShoot(s, { type: 'attackDice', values });
  if (s.sub === 'reroll') s = applyShoot(s, { type: 'endRerolls', side: 'attack' });
  return applyShoot(s, { type: 'retain', ...retain });
}

describe('weapon rules: pack data and texts match the official list', () => {
  test('the pack has exactly the official core weapon rules, each with an official source', () => {
    // [LITE-EN]/[LITE-DE] list 22 rules; Piercing Crits and Seek Light are variants inside Piercing / Seek → 24 ids.
    // [WP] (core book appendix) lists the same set; [LOG] adds no new rule.
    const ids = core.collections.weaponRules.filter((e) => !e.retired).map((e) => e.id).sort();
    assert.deepEqual(ids, Object.keys(CORE_WEAPON_RULES).sort());
    assert.equal(ids.length, 24);
    for (const e of core.collections.weaponRules) {
      assert.ok(e.src.some((s) => s.startsWith('gw-lite-')), `${e.id}: official Lite source`);
      assert.equal(e.confidence, 'verified', e.id);
    }
  });

  test('every rule has name, short and text in de and en, and a glossary entry pointing at it', () => {
    for (const e of core.collections.weaponRules) {
      for (const lang of ['de', 'en']) {
        const t = texts[lang].weaponRules[e.id];
        assert.ok(t && t.name && t.short && t.text, `${lang}/${e.id}`);
        assert.ok(texts[lang].glossary[`wr-${e.id}`]?.name === t.name, `${lang} glossary wr-${e.id} name`);
      }
      assert.ok(core.collections.glossary.some((g) => g.id === `wr-${e.id}` && g.ref === `core/weaponRules:${e.id}`), `glossary wr-${e.id}`);
    }
  });

  test('Hot texts name the right condition, multiplier and victim (user doubted the wording)', () => {
    // [LITE-DE] Heiß: W6 nach dem Einsatz; niedriger als der Trefferwert → Schaden gleich dem doppelten Wurfergebnis
    // beim Kämpfer, der die Waffe eingesetzt hat; mehrfacher Einsatz in einer Aktion → trotzdem nur ein W6.
    const de = texts.de.weaponRules.hot.text;
    for (const part of ['einen W6', 'niedriger als der Trefferwert', 'doppelten Wurfergebnisses', 'nicht das Ziel', 'nur einen W6']) {
      assert.ok(de.includes(part), `de hot text: ${part}`);
    }
    const en = texts.en.weaponRules.hot.text;
    for (const part of ['one D6', "lower than the weapon's Hit stat", 'twice the result', 'not the target', 'only one D6']) {
      assert.ok(en.includes(part), `en hot text: ${part}`);
    }
    const hot = core.collections.weaponRules.find((e) => e.id === 'hot');
    assert.deepEqual([hot.damages, hot.oncePerAction, hot.hitIncludesModifiers], ['user', true, true]);
  });
});

describe('weapon rules: Hot in the resolvers', () => {
  test('the Hot damage goes to the shooter only; the target\'s wounds are untouched by it', () => {
    // [LITE-EN] Hot: "inflict damage on that operative" = the operative that used the weapon.
    let s = createShoot({ weapon: gun(['hot']), attacker: { wounds: W(12) }, target: tgt() });
    s = toAfterRetain(s, [1, 1, 1, 1]); // no successes: the weapon was still used
    assert.equal(s.step, 'hot');
    const r = applyShoot(s, { type: 'hotRoll', value: 2 }).result;
    assert.equal(r.target.woundsAfter, 12);
    assert.deepEqual(r.attacker, { woundsBefore: 12, woundsAfter: 8, incapacitated: false });
  });

  test('the threshold is the Hit stat itself: 2+ → only a 1 hurts (2 damage); 6+ → 1–5 hurt (up to 10 damage)', () => {
    // [LITE-EN]/[LITE-DE] "less than the weapon's Hit stat" / "niedriger als der Trefferwert"; damage = result × 2.
    assert.deepEqual([1, 2, 3, 4, 5, 6].map((r) => hotDamage(2, r).damage), [2, 0, 0, 0, 0, 0]);
    assert.deepEqual([1, 2, 3, 4, 5, 6].map((r) => hotDamage(6, r).damage), [2, 4, 6, 8, 10, 0]);
  });

  test('Hot is still rolled after Devastating incapacitated the target before the defence dice', () => {
    // [LITE-EN] Hot triggers "after an operative uses this weapon"; Devastating ending the sequence does not undo the use.
    let s = createShoot({ weapon: gun(['hot', 'devastating:4']), attacker: { wounds: W(12) }, target: tgt({ wounds: W(3) }) });
    s = toAfterRetain(s, [6, 1, 1, 1]);
    assert.equal(s.result.incapacitatedByDevastating, true);
    assert.equal(s.step, 'hot');
  });

  test('in a fight, an operative that does not retaliate did not use its Hot weapon and does not roll', () => {
    // [LITE-EN] Hot: only "after an operative uses this weapon"; [OQ C13] fighters that used a Hot weapon roll.
    let s = createFight({
      attacker: { weapon: { name: 'Klinge (fiktiv)', atk: 3, hit: 3, dmg: [3, 4], wr: [] }, wounds: W(12) },
      defender: { weapon: { name: 'Glutklinge (fiktiv)', atk: 3, hit: 4, dmg: [3, 4], wr: ['hot'] }, wounds: W(12), canRetaliate: false },
    });
    s = applyFight(s, { type: 'attackDice', side: 'attacker', values: [1, 1, 1] });
    for (const side of SIDES) if (s.sub === 'reroll' && !s.sides[side].rerolls.done) s = applyFight(s, { type: 'endRerolls', side });
    for (const side of SIDES) if (s.sub === 'retain' && !s.sides[side].retained) s = applyFight(s, { type: 'retain', side });
    assert.equal(s.step, 'done');
    assert.deepEqual(s.pendingHot, []);
  });
});

describe('weapon rules: Accurate with several instances is an option, not a cap', () => {
  test('Accurate 3 + Accurate 1: pick x = 3 (duplicate rule with x) or treat as Accurate 2 → up to 3 dice', () => {
    // [LITE-EN]/[WP] Accurate: several instances "can" be treated as one Accurate 2 instead; the general duplicate rule
    // lets you pick which x to use. Neither forces a lower value.
    assert.equal(weaponProfile(['accurate:3', 'accurate:1']).accurate, 3);
    assert.equal(createShoot({ weapon: gun(['accurate:3'], { atk: 5 }), target: tgt(), context: { vantageAccurate: 1 } }).attack.accurateMax, 3);
  });
});
