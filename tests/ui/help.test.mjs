// Rule references for the in-game help (app/src/ui/game/help.js): every ref the help can return points to an entity
// that exists in the shipped packs, and every newcomer tip has a German `short` text to show.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  newcomerOn, reasonRef, conditionRef, promptHelp, setupHelp, combatStepHelp, factRef, statusRefs, scoreRef, missionRef, optionRef,
  turningPointRef, SCORELINE_REFS,
} from '../../app/src/ui/game/help.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const MISSION = 'approved-ops-2026';
const packs = { core: readJson('app/data/packs/core.json'), [MISSION]: readJson(`app/data/packs/${MISSION}.json`) };
const texts = { core: readJson('app/data/i18n/de/core.json'), [MISSION]: readJson(`app/data/i18n/de/${MISSION}.json`) };

const parse = (ref) => {
  const m = /^([^/]+)\/([^:]+):(.+)$/.exec(ref);
  assert.ok(m, `ref format: ${ref}`);
  return { pack: m[1], coll: m[2], id: m[3] };
};
const exists = (ref) => {
  const { pack, coll, id } = parse(ref);
  return (packs[pack]?.collections?.[coll] || []).some((e) => e.id === id && e.retired !== true);
};
const short = (ref) => {
  const { pack, coll, id } = parse(ref);
  return texts[pack]?.[coll]?.[id]?.short;
};
const assertRef = (ref, why) => assert.ok(exists(ref), `${why}: ${ref} not in the packs`);
const assertTip = (tip, why) => {
  if (!tip) return;
  for (const k of ['now', 'watch', 'term']) {
    if (!tip[k]) continue;
    assertRef(tip[k], why);
    assert.ok(short(tip[k]), `${why}: ${tip[k]} has no German short text`);
  }
};

describe('newcomer mode setting', () => {
  test('on for a fresh install, off only when switched off', () => {
    assert.equal(newcomerOn(undefined), true);
    assert.equal(newcomerOn({}), true);
    assert.equal(newcomerOn({ newcomerHelp: true }), true);
    assert.equal(newcomerOn({ newcomerHelp: false }), false);
  });
});

describe('reasonRef (blocked actions)', () => {
  const action = 'core/actions:charge';
  const codes = ['already-performed', 'order-conceal', 'not-enough-ap', 'counteract-ap', 'counteract-excluded', 'requires:in-enemy-control-range', 'in-enemy-control-range'];
  test('engine reason codes map to existing rules', () => {
    for (const c of codes) assertRef(reasonRef(c, action), c);
  });
  test('action-specific reasons point to the action itself', () => {
    for (const c of ['exclusive-with:fall-back', 'not-before-tp:2', 'limit-per-tp', 'limit-per-battle', 'carrying-marker', 'requires:carrying-marker', 'unknown-condition']) assert.equal(reasonRef(c, action), action, c);
    assert.equal(reasonRef('limit-per-tp', null), null);
  });
  test('conditions', () => {
    assertRef(conditionRef('not:in-enemy-control-range'), 'cond');
    assert.equal(conditionRef('marker-not-own'), null);
  });
});

describe('newcomer tips', () => {
  const kinds = ['initiative-roll-off', 'initiative-roll', 'initiative-cards', 'initiative-decide', 'ready', 'gambit', 'choose-operative', 'activation', 'counteract-offer', 'counteract-action', 'end-turning-point', 'game-over'];
  test('every play prompt has a tip with existing refs and short texts', () => {
    for (const mission of ['core', MISSION]) {
      for (const k of kinds) {
        const tip = promptHelp(k, { mission });
        if (k !== 'game-over' || mission !== 'core') assert.ok(tip?.now || tip?.term, `${mission} ${k}`);
        assertTip(tip, `${mission} ${k}`);
      }
    }
    assert.equal(promptHelp('none'), null);
  });
  test('core games never get mission-pack refs', () => {
    for (const k of kinds) for (const ref of Object.values(promptHelp(k, { mission: 'core' }) || {})) assert.ok(ref.startsWith('core/'), `${k}: ${ref}`);
  });
  test('setup steps of both game sequences', () => {
    const seqSteps = (pack, id) => packs[pack].collections.procedures.find((p) => p.id === id).steps.map((s) => s.id);
    for (const id of seqSteps(MISSION, 'ao-game-sequence')) { const tip = setupHelp(id, { mission: MISSION }); assert.ok(tip, id); assertTip(tip, id); }
    assert.deepEqual(setupHelp('set-up-terrain'), { term: 'core/glossary:terrain' });
    for (const id of seqSteps('core', 'game-sequence')) { const tip = setupHelp(id, { mission: 'core' }); assert.ok(tip, id); assertTip(tip, id); }
  });
  test('combat steps of shoot and fight', () => {
    const steps = (id) => packs.core.collections.procedures.find((p) => p.id === id).steps.map((s) => s.id);
    for (const id of [...steps('shoot'), ...steps('fight'), 'hot', 'done']) assertTip(combatStepHelp(id), id);
    for (const sub of ['reroll', 'retain']) assertTip(combatStepHelp('roll-attack-dice', { sub }), sub);
    const fight = combatStepHelp('resolve-attack-dice', { fight: true });
    assert.deepEqual(fight, { now: 'core/glossary:strike', watch: 'core/glossary:block' });
    assertTip(fight, 'fight resolve');
  });
});

describe('Warum? refs', () => {
  test('reminder codes (engine/reminders.js)', () => {
    const codes = ['initiative-tie', 'initiative-cards', 'ready-cp', 'required-gambit', 'cp-available', 'no-cp', 'gambit-once', 'command-re-roll', 'last-ready', 'counteract-soon', 'counteract', 'on-guard', 'injured', 'apl-changed', 'carrying', 'score-now', 'kill-grade', 'primary-reveal'];
    for (const c of codes) assertRef(factRef(c, { mission: MISSION }), c);
    for (const c of codes) { const r = factRef(c, { mission: 'core' }); if (r) assert.ok(r.startsWith('core/') && exists(r), c); }
  });
  test('operative status', () => {
    assert.deepEqual(statusRefs({}), []);
    assert.deepEqual(statusRefs({ injured: true, baseMove: 6, move: 4 }), ['core/concepts:injured']);
    // Move 5" minus 2" would be 3": the minimum of 4" applies
    assert.deepEqual(statusRefs({ injured: true, baseMove: 5, move: 4 }), ['core/concepts:injured', 'core/concepts:move-minimum']);
    const all = statusRefs({ injured: true, baseMove: 5, move: 4, aplMods: [{ value: -1, source: 'stun' }] });
    assert.deepEqual(all, ['core/concepts:injured', 'core/concepts:move-minimum', 'core/concepts:apl-limit', 'core/weaponRules:stun']);
    for (const r of all) assertRef(r, 'status');
  });
  test('scoring, wizard, turning point, scoreline', () => {
    for (const w of ['crit', 'tac', 'kill', 'plain', 'cap', 'killGrade', 'bonus', 'primary', 'result']) assertRef(scoreRef(w, { mission: MISSION }), w);
    assert.equal(scoreRef('crit', { mission: 'core' }), null);
    for (const m of [MISSION, 'core', 'lite']) assertRef(missionRef(m), m);
    for (const o of ['equipment', 'ploys', 'initiativeCards', 'tacOps', 'primaryOp']) assertRef(optionRef(o, { mission: MISSION }), o);
    for (const o of ['initiativeCards', 'tacOps', 'primaryOp']) assert.equal(optionRef(o, { mission: 'lite' }), null);
    assertRef(turningPointRef(MISSION), 'tp');
    assertRef(turningPointRef('core'), 'tp core');
    for (const r of SCORELINE_REFS) { assertRef(r, 'scoreline'); assert.ok(short(r), r); }
  });
});
