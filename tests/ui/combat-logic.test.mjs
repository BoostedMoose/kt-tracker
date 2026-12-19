// Combat assistant: pure helpers (no DOM). All operatives and weapons are invented and fictional (CLAUDE.md rule 2).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  weaponsOfType, onlyChoice, engineWeapon, profileName, weaponRuleChips, createDiceEntry, entryInput, entrySelect, entryBackspace,
  entryComplete, parseDiceText, rerollTargets, togglePick, rerollableValues, coverAutoCount, assignBlock, removeBlock, blockIndex,
  cpStatus, shootOutcome, fightOutcome, shootSummary, localizeSummary, shootActionOutcome, secondaryCandidates, secondaryOrder,
  remainingSecondaries, nextSequenceContext,
} from '../../app/src/ui/combat/logic.js';
import { createShoot, runShoot, createFight, runFight, applyShoot, coverOptions, SIDES, planShootSequences } from '../../app/src/engine/combat.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const get = (o, k) => k.split('.').reduce((a, p) => (a && typeof a === 'object' ? a[p] : undefined), o);

const rost = () => ({
  id: 'op-a', player: 'A', name: 'Rostgardist (fiktiv)', stats: { apl: 2, move: 6, save: 4, wounds: 8 }, wounds: 8,
  weapons: [
    { id: 'nagel', name: 'Nagelwerfer (fiktiv)', type: 'R', profiles: [{ name: '', atk: 4, hit: 3, dmg: [3, 4], wr: ['hot'] }] },
    { id: 'klinge', name: 'Rostklinge (fiktiv)', type: 'M', profiles: [{ name: '', atk: 3, hit: 3, dmg: [4, 5], wr: [] }] },
  ],
});
const asche = () => ({
  id: 'op-b', player: 'B', name: 'Aschenwächter (fiktiv)', stats: { apl: 2, move: 6, save: 4, wounds: 10 }, wounds: 10,
  weapons: [{ id: 'beil', name: 'Kettenbeil (fiktiv)', type: 'M', profiles: [{ name: 'Hieb', atk: 3, hit: 4, dmg: [3, 4], wr: [] }, { name: 'Stoß', atk: 2, hit: 3, dmg: [4, 5], wr: ['lethal:5'] }] }],
});

describe('weapons', () => {
  test('filters by type and builds the engine weapon', () => {
    const a = rost();
    assert.deepEqual(weaponsOfType(a, 'R').map((w) => w.id), ['nagel']);
    assert.deepEqual(weaponsOfType(a, 'M').map((w) => w.id), ['klinge']);
    assert.deepEqual(onlyChoice(weaponsOfType(a, 'R')), { weaponId: 'nagel', profileIndex: 0 });
    assert.equal(onlyChoice(weaponsOfType(asche(), 'M')), null); // two profiles: the player chooses
    const b = asche().weapons[0];
    assert.equal(profileName(b, 1), 'Kettenbeil (fiktiv) (Stoß)');
    assert.deepEqual(engineWeapon(b, 1), { name: 'Kettenbeil (fiktiv) (Stoß)', atk: 2, hit: 3, dmg: [4, 5], wr: ['lethal:5'] });
    assert.equal(engineWeapon(b, 5), null);
  });

  test('weapon-rule chips keep unknown and custom tokens', () => {
    const chips = weaponRuleChips(['lethal:5', 'devastating:3@1', 'heavy:dash', '*glut', 'quatsch']);
    assert.deepEqual(chips[0], { token: 'lethal:5', id: 'lethal', ref: 'core/weaponRules:lethal', x: 5, distance: null, only: null });
    assert.equal(chips[1].distance, 1);
    assert.equal(chips[2].only, 'dash');
    assert.equal(chips[3].custom, true);
    assert.equal(chips[4].unknown, true);
    assert.equal(chips[4].token, 'quatsch');
  });
});

describe('dice entry (physical dice)', () => {
  test('fills slots in order, ignores invalid values', () => {
    let e = createDiceEntry(3);
    e = entryInput(e, 5);
    e = entryInput(e, 7); // ignored
    e = entryInput(e, 0); // ignored
    e = entryInput(e, '6');
    assert.deepEqual(e.values, [5, 6, null]);
    assert.equal(e.active, 2);
    e = entryInput(e, 1);
    assert.ok(entryComplete(e));
    assert.equal(e.active, -1);
    assert.deepEqual(entryInput(e, 3).values, [5, 6, 1]); // nothing active: no change
  });

  test('select a slot to correct it, backspace clears', () => {
    let e = createDiceEntry(3);
    e = entryInput(entryInput(entryInput(e, 2), 3), 4);
    e = entrySelect(e, 0);
    e = entryInput(e, 6);
    assert.deepEqual(e.values, [6, 3, 4]);
    e = entryBackspace(e);
    assert.deepEqual(e.values, [6, 3, null]);
    assert.equal(e.active, 2);
    e = entryBackspace(e);
    assert.deepEqual(e.values, [6, null, null]);
    assert.equal(e.active, 1);
    assert.deepEqual(entryBackspace(createDiceEntry(2)).values, [null, null]);
    assert.equal(createDiceEntry(0).active, -1);
  });

  test('parse typed dice', () => {
    assert.deepEqual(parseDiceText('5 3 6'), [5, 3, 6]);
    assert.deepEqual(parseDiceText('5,3;6'), [5, 3, 6]);
    assert.deepEqual(parseDiceText('536'), [5, 3, 6]);
    assert.deepEqual(parseDiceText(''), []);
    assert.equal(parseDiceText('5 7'), null);
    assert.equal(parseDiceText('5a'), null);
  });
});

describe('re-roll helpers', () => {
  const dice = [{ id: 'a0', value: 2 }, { id: 'a1', value: 2 }, { id: 'a2', value: 5 }, { id: 'a3', value: null }];
  test('targets per source', () => {
    assert.deepEqual(rerollTargets(dice, ['a0', 'a1', 'a2'], { source: 'ceaseless', value: 2, dice: ['a0', 'a1'] }), ['a0', 'a1']);
    assert.deepEqual(rerollTargets(dice, ['a0', 'a1', 'a2'], { source: 'ceaseless', value: 2, dice: ['a1', 'a2'] }), ['a1'], 'only dice showing the chosen result');
    assert.deepEqual(rerollTargets(dice, ['a0', 'a1', 'a2'], { source: 'balanced', dice: ['a2'] }), ['a2']);
    assert.deepEqual(rerollableValues(dice, ['a0', 'a1', 'a2']), [2, 5]);
  });
  test('one-die sources replace the pick, relentless adds', () => {
    assert.deepEqual(togglePick(['a0'], 'a1', 'command'), ['a1']);
    assert.deepEqual(togglePick(['a0'], 'a1', 'relentless'), ['a0', 'a1']);
    assert.deepEqual(togglePick(['a0', 'a1'], 'a0', 'relentless'), ['a1']);
  });
});

describe('cover auto count matches the engine', () => {
  test('rolled defence dice = count − coverAutoCount(cover)', () => {
    let s = createShoot({ weapon: { atk: 4, hit: 3, dmg: [3, 4], wr: [] }, target: { save: 4, wounds: { current: 10, max: 10 } }, context: { inCover: true, improvedCoverSave: true } });
    s = runShoot(s, [{ type: 'attackDice', values: [5, 5, 5, 5] }, { type: 'endRerolls', side: 'attack' }, { type: 'retain' }]);
    for (const cover of coverOptions(s)) {
      const n = s.defence.count - coverAutoCount(cover);
      const next = applyShoot(s, { type: 'defenceDice', cover, values: Array(n).fill(2) });
      assert.equal(next.defence.dice.filter((d) => !d.auto).length, n, cover);
    }
  });
});

describe('allocation editing', () => {
  test('assign replaces conflicting blocks; remove; index', () => {
    let b = assignBlock([], ['d0'], 'a0');
    b = assignBlock(b, ['d1', 'd2'], 'a1');
    assert.equal(b.length, 2);
    b = assignBlock(b, ['d0'], 'a2'); // d0 moves from a0 to a2
    assert.deepEqual(b.map((x) => x.blocks).sort(), ['a1', 'a2']);
    const idx = blockIndex(b);
    assert.equal(idx.byDef.get('d2'), 'a1');
    assert.deepEqual(idx.byAtk.get('a2'), ['d0']);
    assert.deepEqual(removeBlock(b, 'a1').map((x) => x.blocks), ['a2']);
  });
});

describe('CP check (core/ploys:command-re-roll costs 1 CP each)', () => {
  test('known and unknown CP', () => {
    assert.deepEqual(cpStatus(null, 'A', 3), { known: false, have: null, remaining: null, enough: true });
    assert.equal(cpStatus({ A: 2, B: 0 }, 'A', 1).enough, true);
    assert.equal(cpStatus({ A: 2, B: 0 }, 'A', 2).enough, false);
    assert.equal(cpStatus({ A: 2, B: 0 }, 'B', 0).enough, false);
  });
});

describe('outcomes', () => {
  test('shoot: damage, Hot to the attacker, Command Re-rolls per player', () => {
    const a = rost();
    const b = asche();
    let s = createShoot({ weapon: engineWeapon(a.weapons[0], 0), attacker: { wounds: { current: 8, max: 8 } }, target: { save: 4, wounds: { current: 10, max: 10 } } });
    s = runShoot(s, [
      { type: 'attackDice', values: [6, 4, 2, 1] },
      { type: 'reroll', side: 'attack', source: 'command', dice: ['a2'], values: [5] },
      { type: 'endRerolls', side: 'attack' },
      { type: 'retain' },
      { type: 'defenceDice', values: [4, 1, 1] },
      { type: 'reroll', side: 'defence', source: 'command', dice: ['d1'], values: [2] },
      { type: 'endRerolls', side: 'defence' },
    ]);
    assert.equal(s.step, 'resolve-defence-dice');
    s = runShoot(s, [{ type: 'allocate', blocks: [{ by: ['d0'], blocks: 'a1' }] }, { type: 'hotRoll', value: 2 }]);
    assert.equal(s.step, 'done');
    const o = shootOutcome({ state: s, attacker: a, target: b, weaponId: 'nagel', profileIndex: 0 });
    assert.equal(o.kind, 'shoot');
    assert.equal(o.weaponId, 'nagel');
    // crit 4 + one unblocked normal 3 = 7; Hot: roll 2 < 3 → 4 damage to the attacker
    assert.deepEqual(o.damage, { 'op-b': 7, 'op-a': 4 });
    assert.deepEqual(o.commandRerolls, { A: 1, B: 1 });
    assert.deepEqual(o.stunned, []);
    assert.deepEqual(o.incapacitated, []);
    assert.ok(o.summary.includes('combat.sum.damage'));
    assert.ok(Array.isArray(o.log) && o.log.length > 0);
  });

  test('shoot summary keys and params; distances go through the formatter', () => {
    let s = createShoot({ weapon: { name: 'Glutwerfer (fiktiv)', atk: 2, hit: 3, dmg: [3, 4], wr: ['devastating:2@1', 'stun'] }, target: { save: 6, wounds: { current: 10, max: 10 } } });
    s = runShoot(s, [{ type: 'attackDice', values: [6, 1] }, { type: 'endRerolls', side: 'attack' }, { type: 'retain' }, { type: 'defenceDice', values: [1, 1, 1] }, { type: 'endRerolls', side: 'defence' }]);
    const lines = shootSummary(s, { attacker: rost(), target: asche() });
    const keys = lines.map((l) => l.key);
    assert.ok(keys.includes('combat.sum.devastating'));
    assert.ok(keys.includes('combat.sum.stunned'));
    assert.ok(keys.includes('combat.sum.splash'));
    const out = localizeSummary(lines, (k, p) => `${k}|${p?.distance ?? ''}`, (n) => `${n}in`);
    assert.ok(out.includes('combat.sum.splash|1in'));
    const o = shootOutcome({ state: s, attacker: rost(), target: asche(), weaponId: 'x', profileIndex: 0 });
    assert.deepEqual(o.damage, { 'op-b': 6 }); // Devastating 2 + crit 4
    assert.deepEqual(o.stunned, ['op-b']);
    assert.deepEqual(o.devastatingSplash, { from: 'op-b', damage: 2, distance: 1 });
  });

  test('fight: damage per side, weapon ids, incapacitated', () => {
    const a = rost();
    const b = asche();
    b.wounds = 4;
    let f = createFight({ attacker: { weapon: engineWeapon(a.weapons[1], 0), wounds: { current: 8, max: 8 } }, defender: { weapon: engineWeapon(b.weapons[0], 0), wounds: { current: 4, max: 10 } } });
    f = runFight(f, [
      { type: 'attackDice', side: 'attacker', values: [4, 2, 1] },
      { type: 'attackDice', side: 'defender', values: [5, 1, 1] },
    ]);
    for (const side of SIDES) if (f.sub === 'reroll' && !f.sides[side].rerolls.done) f = runFight(f, [{ type: 'endRerolls', side }]);
    for (const side of SIDES) if (f.sub === 'retain' && !f.sides[side].retained) f = runFight(f, [{ type: 'retain', side }]);
    assert.equal(f.turn, 'attacker');
    f = runFight(f, [{ type: 'strike', side: 'attacker', die: 'a0' }]); // 4 damage: defender at 0
    assert.equal(f.step, 'done');
    const o = fightOutcome({ state: f, attacker: a, defender: b, weapons: { attacker: { weaponId: 'klinge', profileIndex: 0 }, defender: { weaponId: 'beil', profileIndex: 0 } } });
    assert.equal(o.kind, 'fight');
    assert.deepEqual(o.weaponIds, { attacker: 'klinge', defender: 'beil' });
    assert.deepEqual(o.damage, { 'op-b': 4 });
    assert.deepEqual(o.incapacitated, ['op-b']);
    assert.deepEqual(o.commandRerolls, { A: 0, B: 0 });
  });

  test('outcome of an unfinished combat throws', () => {
    const s = createShoot({ weapon: { atk: 1, hit: 3, dmg: [1, 1] }, target: { save: 4, wounds: { current: 1, max: 1 } } });
    assert.throws(() => shootOutcome({ state: s, attacker: rost(), target: asche() }));
  });
});

describe('i18n coverage for runtime-built combat keys', () => {
  const de = readJson('app/data/i18n/de/ui-combat.json');
  const en = readJson('app/data/i18n/en/ui-combat.json');
  const engineDir = path.join(ROOT, 'app', 'src', 'engine');
  const src = fs.readdirSync(engineDir).filter((f) => f.startsWith('combat')).map((f) => fs.readFileSync(path.join(engineDir, f), 'utf8')).join('\n');
  const codes = new Set([
    ...[...src.matchAll(/\bfail\(\s*'([a-z-]+)'/g)].map((m) => m[1]),
    ...[...src.matchAll(/errors\.push\(\s*'([a-z-]+)'/g)].map((m) => m[1]),
    ...[...src.matchAll(/fail\(`\$\{name\}-(unavailable|bad-die)`/g)].flatMap((m) => ['punishing', 'rending', 'severe'].map((r) => `${r}-${m[1]}`)),
  ]);

  test('every engine combat error code has a message in de and en', () => {
    assert.ok(codes.size > 30);
    for (const c of codes) for (const [loc, j] of [['de', de], ['en', en]]) assert.equal(typeof get(j, `combat.err.${c}`), 'string', `${loc}: combat.err.${c}`);
  });

  test('key families built at runtime exist in de and en', () => {
    const families = {
      'combat.cover': ['none', 'normal', 'crit', 'double'],
      'combat.kind': ['crit', 'normal', 'fail'],
      'combat.via': ['roll', 'auto', 'accurate', 'cover', 'punishing', 'rending', 'severe'],
      'combat.resolved': ['strike', 'block', 'blocked', 'shock'],
      'combat.retain.reason': ['no-rule', 'obscured', 'no-crit-retained', 'crit-retained', 'none'],
      'combat.retain.what': ['punishing', 'rending', 'severe'],
      'combat.reroll.mode': ['one', 'any', 'any-of-value'],
      'combat.fight.suggest': ['strike', 'block'],
      'combat.fight.reason': ['kills', 'prevents-lethal-damage', 'most-damage'],
      'combat.sum': ['shootHeader', 'fightHeader', 'successes', 'blocked', 'devastating', 'incapByDevastating', 'damage', 'incapacitated', 'becameInjured', 'stunned', 'splash', 'hot', 'hotNone', 'cp', 'fightEnded'],
      'combat.fact': ['cover', 'coverImproved', 'noCover'],
      'combat.reroll': ['pickOne', 'pickAny'],
      'combat.role': ['attacker', 'defender', 'retaliates'],
    };
    for (const [fam, ks] of Object.entries(families)) for (const k of ks) for (const [loc, j] of [['de', de], ['en', en]]) assert.equal(typeof get(j, `${fam}.${k}`), 'string', `${loc}: ${fam}.${k}`);
  });

  test('plural keys used with a count have one/other', () => {
    for (const k of ['combat.rollNow', 'combat.entry.title', 'combat.fight.willRoll']) for (const j of [de, en]) {
      const v = get(j, k);
      assert.ok(v && typeof v.one === 'string' && typeof v.other === 'string', k);
    }
  });
});

describe('Blast / Torrent: several sequences in one Shoot action', () => {
  // Invented operatives. Rules: core/weaponRules:blast, core/weaponRules:torrent, core/weaponRules:hot
  // (docs/research/core-rules.md §weapon rules: each sequence rolled separately, Hot once per action).
  const russ = () => ({ id: 'op-c', player: 'B', name: 'Rußläufer (fiktiv)', stats: { apl: 2, move: 6, save: 5, wounds: 7 }, wounds: 7 });
  const glut = () => ({ id: 'op-d', player: 'A', name: 'Glutträger (fiktiv)', stats: { apl: 2, move: 6, save: 4, wounds: 8 }, wounds: 3 });
  const tin = (op, context = {}) => ({ target: { save: op.stats.save, wounds: { current: op.wounds, max: op.stats.wounds } }, context });
  const MISS = [{ type: 'attackDice', values: [1, 1] }, { type: 'endRerolls', side: 'attack' }, { type: 'retain' }];
  const HIT = [{ type: 'attackDice', values: [6, 4] }, { type: 'endRerolls', side: 'attack' }, { type: 'retain' }];
  const NO_SAVE = [{ type: 'defenceDice', values: [1, 1, 1] }, { type: 'endRerolls', side: 'defence' }];
  const finish = (s) => (s.step === 'resolve-defence-dice' ? applyShoot(s, { type: 'allocate', blocks: [] }) : s);

  test('candidates: no attacker, no primary, no duplicates, no incapacitated operatives', () => {
    const dead = { ...russ(), id: 'op-x', wounds: 0 };
    const c = secondaryCandidates([rost(), asche(), russ(), russ(), dead, null, glut()], 'op-a', 'op-b');
    assert.deepEqual(c.map((o) => o.id), ['op-c', 'op-d']);
    assert.deepEqual(secondaryCandidates(undefined, 'op-a', 'op-b'), []);
  });

  test('plan order: done first, then the current one, then the open ones; remaining excludes both', () => {
    assert.deepEqual(secondaryOrder(['c', 'd', 'e'], [], 'p'), ['c', 'd', 'e']); // primary sequence running
    assert.deepEqual(secondaryOrder(['c', 'd', 'e'], ['p'], 'e'), ['e', 'c', 'd']);
    assert.deepEqual(secondaryOrder(['c', 'd', 'e'], ['p', 'e'], 'c'), ['e', 'c', 'd']);
    assert.deepEqual(secondaryOrder(['c', 'd', 'e'], ['p', 'e', 'c'], 'd'), ['e', 'c', 'd']);
    assert.deepEqual(secondaryOrder([], [], 'p'), []);
    assert.deepEqual(remainingSecondaries(['c', 'd', 'e'], [], 'p'), ['c', 'd', 'e']);
    assert.deepEqual(remainingSecondaries(['c', 'd', 'e'], ['p', 'e'], 'c'), ['d']);
    assert.deepEqual(remainingSecondaries(['c', 'd', 'e'], ['p', 'e', 'c'], 'd'), []);
  });

  test('the running sequence gets the Hot check only when no secondary is open (engine plan)', () => {
    const weapon = { name: 'Schlackekanone (fiktiv)', atk: 2, hit: 3, dmg: [3, 4], wr: ['blast:2', 'hot'] };
    const ops = { 'op-c': russ(), 'op-d': glut() };
    const input = (doneIds, currentId) => {
      const order = secondaryOrder(['op-c', 'op-d'], doneIds, currentId);
      const plan = planShootSequences({ weapon, primary: tin(asche(), { inCover: true, obscured: true }), secondaries: order.map((id) => tin(ops[id])) });
      return plan[currentId === 'op-b' ? 0 : 1 + order.indexOf(currentId)];
    };
    assert.equal(input([], 'op-b').context.hotCheck, false);
    const second = input(['op-b'], 'op-d');
    assert.equal(second.context.hotCheck, false);
    assert.equal(second.target.wounds.current, 3);
    assert.equal(second.context.inCover, true); // Blast: inherited from the primary
    assert.equal(second.context.obscured, true);
    const last = input(['op-b', 'op-d'], 'op-c');
    assert.equal(last.context.hotCheck, true);
    assert.equal(last.target.save, 5);
  });

  test('next sequence context: target-dependent values reset, shooter modifiers kept, Ammo Resupply not kept', () => {
    const prev = { inCover: true, obscured: true, vantageAccurate: 2, improvedCoverSave: true, protective: true, targetInSmoke: true, ammoResupply: true, hitImprove: 1, hitWorsen: 2, saveImprove: 1, saveWorsen: 1, attackRerolls: ['balanced'], defenceRerolls: ['ceaseless'] };
    const c = nextSequenceContext(prev);
    assert.deepEqual(c, { inCover: false, obscured: false, vantageAccurate: 0, improvedCoverSave: false, protective: false, targetInSmoke: false, ammoResupply: false, hitImprove: 1, hitWorsen: 2, saveImprove: 0, saveWorsen: 0, attackRerolls: ['balanced'], defenceRerolls: [] });
    assert.notEqual(c.attackRerolls, prev.attackRerolls);
  });

  test('one sequence: same as shootOutcome plus targets and devastatingSplashes', () => {
    const a = rost();
    const b = asche();
    let s = createShoot({ weapon: { name: 'Glutwerfer (fiktiv)', atk: 2, hit: 3, dmg: [3, 4], wr: ['devastating:2@1'] }, ...tin(b) });
    s = finish(runShoot(s, [...HIT, ...NO_SAVE]));
    const single = shootOutcome({ state: s, attacker: a, target: b, weaponId: 'w', profileIndex: 0 });
    const o = shootActionOutcome({ sequences: [{ state: s, target: b }], attacker: a, weaponId: 'w', profileIndex: 0 });
    assert.deepEqual(o, { ...single, targets: ['op-b'], devastatingSplashes: [{ from: 'op-b', damage: 2, distance: 1 }] });
  });

  test('several sequences: damage per operative, Hot once, friendly secondary, splash list, summary and log in order', () => {
    const a = rost();
    const b = asche();
    const c = russ();
    const d = glut(); // friendly operative as a Blast secondary (core/weaponRules:blast: friendly operatives included)
    const weapon = { name: 'Schlackekanone (fiktiv)', atk: 2, hit: 3, dmg: [3, 4], wr: ['blast:2', 'hot', 'stun', 'devastating:1@1'] };
    const plan = planShootSequences({ weapon, attacker: { wounds: { current: 8, max: 8 } }, primary: tin(b), secondaries: [tin(d), tin(c)] });
    const s1 = runShoot(createShoot(plan[0]), MISS); // primary: no successes, no Hot roll yet
    assert.equal(s1.step, 'done');
    const s2 = finish(runShoot(createShoot(plan[1]), [...HIT, ...NO_SAVE])); // 6 = crit, 4 = normal
    assert.equal(s2.step, 'done');
    let s3 = finish(runShoot(createShoot(plan[2]), [...HIT, ...NO_SAVE]));
    assert.equal(s3.step, 'hot');
    s3 = applyShoot(s3, { type: 'hotRoll', value: 2 }); // 2 < Hit 3 → 4 damage to the user
    const o = shootActionOutcome({ sequences: [{ state: s1, target: b }, { state: s2, target: d }, { state: s3, target: c }], attacker: a, weaponId: 'schlacke', profileIndex: 1 });
    assert.equal(o.kind, 'shoot');
    assert.equal(o.weaponId, 'schlacke');
    assert.equal(o.profileIndex, 1);
    assert.deepEqual(o.targets, ['op-b', 'op-d', 'op-c']);
    // each hit sequence: Devastating 1 + crit 4 + normal 3 = 8; d has 3 wounds left, c has 7
    assert.deepEqual(o.damage, { 'op-d': s2.result.damage, 'op-c': s3.result.damage, 'op-a': 4 });
    assert.deepEqual(o.incapacitated, ['op-d', 'op-c']);
    assert.deepEqual(o.stunned, []); // incapacitated operatives are not listed as stunned
    assert.equal(o.devastatingSplash, null); // primary produced none
    assert.deepEqual(o.devastatingSplashes, [{ from: 'op-d', damage: 1, distance: 1 }, { from: 'op-c', damage: 1, distance: 1 }]);
    assert.equal(o.summary.filter((k) => k === 'combat.sum.shootHeader').length, 3);
    assert.equal(o.summary.filter((k) => k === 'combat.sum.hot').length, 1);
    assert.equal(o.log.length, s1.log.length + s2.log.length + s3.log.length);
    assert.deepEqual([...new Set(o.log.map((e) => e.target))], ['op-b', 'op-d', 'op-c']);
    assert.throws(() => shootActionOutcome({ sequences: [], attacker: a, weaponId: 'x', profileIndex: 0 }));
  });

  test('the multi-target UI keys exist in German', () => {
    const de = readJson('app/data/i18n/de/ui-combat.json');
    for (const k of ['role.primary', 'role.secondary', 'multi.sub', 'multi.seq', 'multi.toTargets', 'multi.whoTargets', 'multi.whoNext', 'multi.listLabel', 'multi.friendly',
      'multi.blastTitle', 'multi.blastAsk', 'multi.blastNote', 'multi.torrentTitle', 'multi.torrentAsk', 'multi.torrentNote', 'multi.orderNote', 'multi.hotOnce', 'multi.limitedOnce',
      'multi.confirm', 'multi.confirmNone', 'multi.ctxHint', 'multi.inheritTitle', 'multi.inheritText', 'multi.nextTitle', 'multi.nextHint', 'multi.nextPick', 'multi.nextBtn']) {
      assert.ok(get(de, `combat.${k}`), k);
    }
  });
});
