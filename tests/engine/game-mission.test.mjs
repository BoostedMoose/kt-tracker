// Mission flow (Approved Ops 2026) on top of the game engine: setup sequence, initiative cards,
// required primary op gambit, Kill Op grades, end of battle. Fixture operatives are invented.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, reduce, setupStep, initiativeStanding, killGradeOf, scoreOf, requiredGambitsMissing, nextPrompt, deploymentPlan, availableActions } from '../../app/src/engine/game.js';
import { missionRulesFromPack, coreRules, liteRules, killGradeRow, killzoneTags, applyGameOptions, OPTIONS_BY_SOURCE, GAME_OPTIONS } from '../../app/src/engine/game-rules.js';

const load = (p) => JSON.parse(readFileSync(new URL(`../../app/data/packs/${p}.json`, import.meta.url), 'utf8')).collections;
const core = load('core');
const ao = load('approved-ops-2026');
const ctx = { core };
const rules = missionRulesFromPack(ao, core);

const op = (id, player, extra = {}) => ({ id, player, name: `Testkämpfer ${id}`, stats: { apl: 2, move: 6, save: 4, wounds: 8 }, ...extra });
const team = (p, n, extra = {}) => Array.from({ length: n }, (_, i) => op(`${p.toLowerCase()}${i + 1}`, p, extra));
const run = (s, ...actions) => actions.reduce((st, a) => reduce(st, a, ctx), s);

/** Walk the whole AO setup sequence with sensible test inputs. Initiative to `init`. */
function completeSetup(s, init = 'A') {
  while (setupStep(s)) {
    const st = setupStep(s);
    if (st.id === 'select-kill-teams') s = run(s, { type: 'setup/team', player: 'A', team: { id: 'ta', name: 'Rostgarde (fiktiv)' } }, { type: 'setup/team', player: 'B', team: { id: 'tb', name: 'Knochenbande (fiktiv)' } });
    if (st.id === 'determine-killzone') s = run(s, { type: 'setup/killzone', killzoneId: 'volkus', map: 1 });
    if (st.id === 'determine-crit-op') s = run(s, { type: 'setup/crit-op', critOpId: 'secure' });
    if (st.rollOff) s = run(s, { type: 'setup/initiative', player: init });
    if (st.choose === 'drop-zone') s = run(s, { type: 'setup/drop-zone', player: init, zone: 'north', otherZone: 'south' });
    if (st.maxOptions) s = run(s, { type: 'setup/equipment', player: 'A', equipment: ['utility-grenades'] });
    if (st.id === 'select-tac-op') s = run(s, { type: 'setup/tac-op', player: 'A', tacOpId: 'scout-ahead' }, { type: 'setup/tac-op', player: 'B', tacOpId: 'trophies' });
    s = run(s, { type: 'setup/next' });
  }
  return s;
}

const newAoGame = (nA = 5, nB = 5, opts = {}) => createGame({ players: { A: { name: 'Alpha' }, B: { name: 'Beta' } }, operatives: [...team('A', nA), ...team('B', nB)], rules, ...opts });

/** Initiative with cards: both pass immediately, winner gives initiative to `to`. */
function quickInitiative(s, rolls, to) {
  s = run(s, { type: 'initiative/roll', rolls });
  const { loser } = initiativeStanding(s);
  return run(s, { type: 'initiative/pass', player: loser }, { type: 'initiative/pass', player: loser === 'A' ? 'B' : 'A' }, { type: 'initiative/set', player: to });
}

describe('missionRulesFromPack (approved-ops-2026)', () => {
  it('reads turning points, VP cap, initiative cards and required TP1 gambit from the pack', () => {
    assert.equal(rules.tpCount, 4);
    assert.equal(rules.vpCapPerOp, 6);
    assert.deepEqual(rules.initiative.cardByTp, { 1: 'plus-minus-1', 2: 'plus-minus-2', 3: 'plus-minus-3' });
    assert.deepEqual(rules.initiative.cardExceptTps, [4]);
    assert.deepEqual(rules.requiredGambits, { 1: ['primary-op'] });
    assert.equal(rules.sequence[0].id, 'select-kill-teams');
    assert.ok(rules.sequence.every((s) => !['play-battle', 'end-battle'].includes(s.phase)));
    assert.deepEqual(JSON.parse(JSON.stringify(rules)), rules, 'rules are JSON-serializable');
  });
  it('core-only rules have no cards and no VP cap', () => {
    const r = coreRules(core);
    assert.equal(r.initiative.cards, null);
    assert.equal(r.vpCapPerOp, null);
    assert.equal(r.sequence[0].id, 'select-kill-teams');
  });
  it('killzone tags: close-quarters killzones enable Guard', () => {
    assert.deepEqual(killzoneTags(ao, 'tomb-world'), ['tomb-world', 'close-quarters']);
    assert.deepEqual(killzoneTags(ao, 'gallowdark'), ['gallowdark', 'close-quarters']);
    assert.deepEqual(killzoneTags(ao, 'volkus'), ['volkus']);
  });
  it('kill grade table has no extrapolation outside its rows (CLAUDE.md rule 1)', () => {
    assert.deepEqual(killGradeRow(rules.killGrade, 5), [1, 2, 3, 4, 5]);
    assert.equal(killGradeRow(rules.killGrade, 4), null);
    assert.equal(killGradeRow(rules.killGrade, 15), null);
  });
});

describe('setup sequence (approved-ops procedures:ao-game-sequence)', () => {
  it('starts at 0 CP; the CP step gives 2 CP each', () => {
    const s = newAoGame();
    assert.equal(s.players.A.cp, 0);
    const done = completeSetup(s);
    assert.equal(done.players.A.cp, 2);
    assert.equal(done.players.B.cp, 2);
  });
  it('cannot begin the battle before setup is finished', () => {
    assert.throws(() => run(newAoGame(), { type: 'game/begin' }), /setup not finished/);
  });
  it('the initiative step needs a decision before it can be completed', () => {
    let s = newAoGame();
    while (!setupStep(s).rollOff) s = completeSetupStep(s);
    assert.throws(() => run(s, { type: 'setup/next' }), /initiative/);
  });
  it('the player without initiative gains the Re-roll card at drop-zone selection', () => {
    const s = completeSetup(newAoGame(), 'A');
    assert.deepEqual(s.players.B.initiativeCards, ['re-roll']);
    assert.deepEqual(s.players.A.initiativeCards, []);
    assert.equal(s.setupInitiative, 'A');
    assert.deepEqual(s.dropZones, { A: 'north', B: 'south' });
  });
  it('equipment: at most 4 options, each once (core/equipment:equipment-rules)', () => {
    let s = newAoGame();
    while (!setupStep(s).maxOptions) s = completeSetupStep(s);
    assert.throws(() => run(s, { type: 'setup/equipment', player: 'A', equipment: ['a', 'b', 'c', 'd', 'e'] }), /at most 4/);
    assert.throws(() => run(s, { type: 'setup/equipment', player: 'A', equipment: ['a', 'a'] }), /once/);
  });
  it('both players must choose a tac op', () => {
    let s = newAoGame();
    while (setupStep(s).id !== 'select-tac-op') s = completeSetupStep(s);
    s = run(s, { type: 'setup/tac-op', player: 'A', tacOpId: 'scout-ahead' });
    assert.throws(() => run(s, { type: 'setup/next' }), /tac op/);
  });
  it('kill teams must be chosen; operatives are selected during setup (secret) and replace earlier picks', () => {
    let s = createGame({ players: {}, operatives: [], rules });
    assert.throws(() => run(s, { type: 'setup/next' }), /kill team/);
    s = run(s, { type: 'setup/team', player: 'A', team: { id: 'ta', name: 'Rostgarde (fiktiv)', archetypes: ['recon'] }, name: 'Alpha' },
      { type: 'setup/team', player: 'B', team: { id: 'tb', name: 'Knochenbande (fiktiv)' } });
    assert.equal(s.players.A.name, 'Alpha');
    assert.deepEqual(s.teams.A.archetypes, ['recon']);
    while (setupStep(s).id !== 'select-operatives') s = completeSetupStep(s);
    assert.throws(() => run(s, { type: 'setup/next' }), /operatives/);
    s = run(s, { type: 'setup/operatives', player: 'A', operatives: team('A', 3) }, { type: 'setup/operatives', player: 'B', operatives: team('B', 2) });
    s = run(s, { type: 'setup/operatives', player: 'A', operatives: team('A', 4) });
    assert.equal(Object.values(s.operatives).filter((o) => o.player === 'A').length, 4);
    assert.throws(() => run(s, { type: 'setup/operatives', player: 'B', operatives: [op('a1', 'B')] }), /duplicate/);
    assert.throws(() => run(s, { type: 'setup/operatives', player: 'B', operatives: [{ id: 'x', name: 'x', stats: { apl: 2 } }] }), /stats/);
    s = run(s, { type: 'setup/next' });
    assert.notEqual(setupStep(s).id, 'select-operatives');
  });
  it('deployment alternates thirds rounded up, initiative first (core set-up-operatives)', () => {
    let s = createGame({ players: {}, operatives: [...team('A', 10), ...team('B', 6)], rules });
    s = { ...s, setupInitiative: 'B' };
    // A: ceil(10/3)=4 → 4,4,2 ; B: ceil(6/3)=2 → 2,2,2
    assert.deepEqual(deploymentPlan(s), [
      { player: 'B', count: 2 }, { player: 'A', count: 4 }, { player: 'B', count: 2 }, { player: 'A', count: 4 },
      { player: 'B', count: 2 }, { player: 'A', count: 2 },
    ]);
  });
  it('killzone selection sets tags for killzone-scoped actions', () => {
    const s = completeSetup(newAoGame());
    assert.equal(s.killzone, 'volkus');
    assert.ok(s.killzoneTags.includes('volkus'));
  });
});

/** Complete exactly one setup step (helper for tests that stop mid-sequence). */
function completeSetupStep(s) {
  const st = setupStep(s);
  const idx = s.setup.index;
  let t = s;
  if (st.id === 'select-kill-teams') t = run(t, { type: 'setup/team', player: 'A', team: { id: 'ta', name: 'x' } }, { type: 'setup/team', player: 'B', team: { id: 'tb', name: 'y' } });
  if (st.id === 'determine-killzone') t = run(t, { type: 'setup/killzone', killzoneId: 'volkus' });
  if (st.id === 'determine-crit-op') t = run(t, { type: 'setup/crit-op', critOpId: 'secure' });
  if (st.rollOff) t = run(t, { type: 'setup/initiative', player: 'A' });
  if (st.choose === 'drop-zone') t = run(t, { type: 'setup/drop-zone', player: 'A', zone: 'n', otherZone: 's' });
  if (st.id === 'select-tac-op') t = run(t, { type: 'setup/tac-op', player: 'A', tacOpId: 'x' }, { type: 'setup/tac-op', player: 'B', tacOpId: 'y' });
  t = run(t, { type: 'setup/next' });
  assert.equal(t.setup.index, idx + 1);
  return t;
}

describe('initiative with cards (approved-ops procedures:ao-initiative)', () => {
  const begun = () => run(completeSetup(newAoGame(), 'A'), { type: 'game/begin' });

  it('roll-off loser plays first; Re-roll replaces the result; both pass → winner decides', () => {
    let s = run(begun(), { type: 'initiative/roll', rolls: { A: 5, B: 2 } });
    assert.equal(initiativeStanding(s).loser, 'B');
    assert.throws(() => run(s, { type: 'initiative/pass', player: 'A' }), /turn/);
    s = run(s, { type: 'initiative/card', player: 'B', cardId: 're-roll', roll: 6 });
    assert.equal(s.initRoll.results.B, 6);
    assert.deepEqual(s.players.B.initiativeCards, [], 'card used up (C1: single use assumed)');
    s = run(s, { type: 'initiative/pass', player: 'A' }, { type: 'initiative/pass', player: 'B' });
    assert.equal(s.initRoll.decided, true);
    assert.equal(initiativeStanding(s).winner, 'B');
    s = run(s, { type: 'initiative/set', player: 'B' });
    assert.equal(s.initiative, 'B');
    // gain-card: the roll-off LOSER (A) gains the TP1 card
    assert.deepEqual(s.players.A.initiativeCards, ['plus-minus-1']);
  });
  it('tie: the player WITHOUT current initiative wins the roll-off (TP1: setup initiative)', () => {
    const s = run(begun(), { type: 'initiative/roll', rolls: { A: 4, B: 4 } });
    assert.deepEqual(initiativeStanding(s), { winner: 'B', loser: 'A', tie: true });
  });
  it('±N cards modify the own result by exactly N, either direction, may leave 1–6', () => {
    let s = quickInitiative(begun(), { A: 6, B: 1 }, 'A'); // B gains plus-minus-1
    s = run(s, { type: 'strategy/ready' }, { type: 'gambit/use', player: 'A', gambitId: 'primary-op', op: 'crit' },
      { type: 'gambit/use', player: 'B', gambitId: 'primary-op', op: 'kill' }, { type: 'gambit/pass', player: 'A' }, { type: 'gambit/pass', player: 'B' });
    s = finishFirefight(s);
    s = run(s, { type: 'tp/end' }, { type: 'initiative/roll', rolls: { A: 6, B: 6 } });
    // tie, A holds initiative → A is losing and plays first
    assert.equal(initiativeStanding(s).loser, 'A');
    s = run(s, { type: 'initiative/pass', player: 'A' });
    assert.throws(() => run(s, { type: 'initiative/card', player: 'B', cardId: 'plus-minus-1', delta: 2 }), /±1/);
    s = run(s, { type: 'initiative/card', player: 'B', cardId: 'plus-minus-1', delta: 1 });
    assert.equal(s.initRoll.results.B, 7);
  });
  it('team rules adjust the result only before any card is played', () => {
    let s = run(begun(), { type: 'initiative/roll', rolls: { A: 3, B: 4 } }, { type: 'initiative/adjust', player: 'A', result: 5, reason: 'team rule' });
    assert.equal(initiativeStanding(s).winner, 'A');
    s = run(s, { type: 'initiative/pass', player: 'B' });
    assert.throws(() => run(s, { type: 'initiative/adjust', player: 'B', result: 6 }), /before/);
  });
  it('initiative cannot be set before the card phase has ended', () => {
    const s = run(begun(), { type: 'initiative/roll', rolls: { A: 3, B: 4 } });
    assert.throws(() => run(s, { type: 'initiative/set', player: 'A' }), /not finished/);
  });
  it('roll-off played at the table: only its winner is recorded, the loser still gains the card', () => {
    const before = begun();
    const cardsB = before.players.B.initiativeCards.length;
    let s = run(before, { type: 'initiative/set', player: 'A', rollWinner: 'A' });
    assert.equal(s.initiative, 'A');
    assert.equal(s.step, 'ready');
    assert.equal(s.players.B.initiativeCards.length, cardsB + (before.rules.initiative.cardByTp?.[before.tp] ? 1 : 0));
    assert.throws(() => run(before, { type: 'initiative/set', player: 'A' }), /not finished/);
  });
  it('a card played at the table leaves the hand; not while the roll-off is tracked', () => {
    let s = begun();
    s.players.A.initiativeCards = ['plus-minus-1'];
    const t = run(s, { type: 'initiative/card-spent', player: 'A', cardId: 'plus-minus-1' });
    assert.deepEqual(t.players.A.initiativeCards, []);
    assert.throws(() => run(t, { type: 'initiative/card-spent', player: 'A', cardId: 'plus-minus-1' }), /does not hold/);
    const rolled = run(s, { type: 'initiative/roll', rolls: { A: 3, B: 4 } });
    assert.throws(() => run(rolled, { type: 'initiative/card-spent', player: 'A', cardId: 'plus-minus-1' }), /tracked/);
  });
  it('no card is gained in TP4', () => {
    let s = begun();
    for (let tp = 1; tp <= 4; tp++) {
      s = quickInitiative(s, { A: 6, B: 1 }, 'A');
      s = run(s, { type: 'strategy/ready' });
      if (tp === 1) s = run(s, { type: 'gambit/use', player: 'A', gambitId: 'primary-op', op: 'tac' }, { type: 'gambit/use', player: 'B', gambitId: 'primary-op', op: 'tac' });
      s = run(s, { type: 'gambit/pass', player: s.gambit.turn });
      s = run(s, { type: 'gambit/pass', player: s.gambit.turn });
      s = finishFirefight(s);
      if (tp < 4) s = run(s, { type: 'tp/end' });
    }
    assert.deepEqual(s.players.B.initiativeCards, ['re-roll', 'plus-minus-1', 'plus-minus-2', 'plus-minus-3']);
  });
});

/** Activate every ready operative with no actions until the firefight phase ends. */
function finishFirefight(s) {
  while (s.firefight?.turn) {
    const p = s.firefight.turn;
    const ready = Object.values(s.operatives).find((o) => o.player === p && o.ready && !o.incapacitated);
    s = ready ? run(s, { type: 'activation/start', opId: ready.id, order: 'engage' }, { type: 'activation/end' }) : run(s, { type: 'counteract/pass' });
  }
  return s;
}

describe('nextPrompt (click-through driver)', () => {
  it('walks setup → initiative cards → decide → ready → gambit → activation → end of TP', () => {
    let s = newAoGame(1, 1);
    assert.equal(nextPrompt(s).kind, 'setup-step');
    assert.equal(nextPrompt(s).step.id, 'select-kill-teams');
    s = completeSetup(s);
    assert.equal(nextPrompt(s).kind, 'begin-battle');
    s = run(s, { type: 'game/begin' });
    assert.equal(nextPrompt(s).kind, 'initiative-roll');
    s = run(s, { type: 'initiative/roll', rolls: { A: 2, B: 5 } });
    assert.deepEqual([nextPrompt(s).kind, nextPrompt(s).player, nextPrompt(s).canAdjust], ['initiative-cards', 'A', true]);
    s = run(s, { type: 'initiative/pass', player: 'A' }, { type: 'initiative/pass', player: 'B' });
    assert.deepEqual([nextPrompt(s).kind, nextPrompt(s).player], ['initiative-decide', 'B']);
    s = run(s, { type: 'initiative/set', player: 'B' });
    assert.equal(nextPrompt(s).kind, 'ready');
    s = run(s, { type: 'strategy/ready' });
    assert.deepEqual(nextPrompt(s), { kind: 'gambit', player: 'B', required: ['primary-op'] });
    s = run(s, { type: 'gambit/use', player: 'B', gambitId: 'primary-op', op: 'tac' }, { type: 'gambit/use', player: 'A', gambitId: 'primary-op', op: 'tac' },
      { type: 'gambit/pass', player: 'B' }, { type: 'gambit/pass', player: 'A' });
    assert.deepEqual(nextPrompt(s), { kind: 'choose-operative', player: 'B', ready: ['b1'] });
    s = run(s, { type: 'activation/start', opId: 'b1', order: 'engage' });
    assert.deepEqual(nextPrompt(s), { kind: 'activation', player: 'B', opId: 'b1', apLeft: 2 });
    s = run(s, { type: 'activation/end' }, { type: 'activation/start', opId: 'a1', order: 'engage' }, { type: 'activation/end' });
    assert.deepEqual(nextPrompt(s), { kind: 'end-turning-point', last: false });
  });
});

describe('mission actions (approved-ops actions)', () => {
  it('crit op actions are offered via extraActions and respect tpMin (not in TP1)', () => {
    let s = quickInitiative(run(completeSetup(newAoGame()), { type: 'game/begin' }), { A: 6, B: 1 }, 'A');
    s = run(s, { type: 'strategy/ready' }, { type: 'gambit/use', player: 'A', gambitId: 'primary-op', op: 'crit' },
      { type: 'gambit/use', player: 'B', gambitId: 'primary-op', op: 'crit' }, { type: 'gambit/pass', player: 'A' }, { type: 'gambit/pass', player: 'B' },
      { type: 'activation/start', opId: 'a1', order: 'engage' });
    const extra = ao.actions.filter((a) => a.op === `critOps:${s.critOp}`);
    assert.ok(extra.length > 0);
    const opt = availableActions(s, ctx, 'a1', { 'in-enemy-control-range': false }, { extraActions: extra }).find((o) => o.id === extra[0].id);
    assert.ok(opt.reasons.includes('not-before-tp:2'));
  });
});

describe('primary op (approved-ops opTypes:primary-op)', () => {
  it('is a required STRATEGIC GAMBIT in TP1: no passing before choosing it', () => {
    let s = quickInitiative(run(completeSetup(newAoGame()), { type: 'game/begin' }), { A: 6, B: 1 }, 'A');
    s = run(s, { type: 'strategy/ready' });
    assert.deepEqual(requiredGambitsMissing(s, 'A'), ['primary-op']);
    assert.throws(() => run(s, { type: 'gambit/pass', player: 'A' }), /primary-op/);
    s = run(s, { type: 'gambit/use', player: 'A', gambitId: 'primary-op', op: 'crit-op' });
    assert.equal(s.players.A.primaryOp, 'crit');
    assert.throws(() => run(s, { type: 'gambit/use', player: 'B', gambitId: 'primary-op', op: 'nonsense' }), /crit\|kill\|tac/);
  });
});

describe('Kill Op (approved-ops opTypes:kill-op, killGrade:kill-grade-table)', () => {
  const firefight = (nA, nB, extraB) => {
    let s = createGame({ players: {}, operatives: [...team('A', nA), ...(extraB || team('B', nB))], rules });
    s = quickInitiative(run(completeSetup(s), { type: 'game/begin' }), { A: 6, B: 1 }, 'A');
    return run(s, { type: 'strategy/ready' },
      { type: 'gambit/use', player: 'A', gambitId: 'primary-op', op: 'kill' }, { type: 'gambit/use', player: 'B', gambitId: 'primary-op', op: 'crit' },
      { type: 'gambit/pass', player: 'A' }, { type: 'gambit/pass', player: 'B' });
  };
  it('scores 1 VP for every new kill grade reached (5 enemy operatives: 1/2/3/4/5)', () => {
    let s = firefight(5, 5);
    s = run(s, { type: 'operative/damage', opId: 'b1', amount: 8 });
    assert.equal(killGradeOf(s, 'A'), 1);
    assert.equal(s.players.A.vp.kill[0], 1);
    s = run(s, { type: 'operative/damage', opId: 'b2', amount: 8 });
    assert.equal(s.players.A.vp.kill[0], 2);
    assert.equal(s.players.B.vp.kill[0], 0);
  });
  it('uses the starting enemy count row (8 operatives: 2/3/5/6/8)', () => {
    let s = firefight(5, 8);
    s = run(s, { type: 'operative/damage', opId: 'b1', amount: 8 });
    assert.equal(killGradeOf(s, 'A'), 0);
    s = run(s, { type: 'operative/damage', opId: 'b2', amount: 8 });
    assert.equal(killGradeOf(s, 'A'), 1);
  });
  it('operatives a team rule ignores for the Kill Op count neither way', () => {
    const B = [...team('B', 5), op('bx', 'B', { killOpIgnore: true })];
    let s = firefight(5, 0, B);
    s = run(s, { type: 'operative/damage', opId: 'bx', amount: 8 });
    assert.equal(killGradeOf(s, 'A'), 0);
    assert.equal(s.players.A.vp.kill[0], 0);
  });
  it('outside the table (4 enemy operatives): no automatic Kill Op scoring', () => {
    let s = firefight(5, 4);
    s = run(s, { type: 'operative/damage', opId: 'b1', amount: 8 });
    assert.equal(killGradeOf(s, 'A'), null);
    assert.equal(s.players.A.vp.kill[0], 0);
  });
  it('end of battle: higher kill grade +1 VP; primary bonus; winner', () => {
    let s = firefight(5, 5);
    s = run(s, { type: 'operative/damage', opId: 'b1', amount: 8 }, { type: 'operative/damage', opId: 'b2', amount: 8 },
      { type: 'vp/score', player: 'B', op: 'crit', vp: 2 });
    s = finishFirefight(s);
    for (let tp = 2; tp <= 4; tp++) {
      s = run(s, { type: 'tp/end' });
      s = quickInitiative(s, { A: 6, B: 1 }, 'A');
      s = run(s, { type: 'strategy/ready' }, { type: 'gambit/pass', player: 'A' }, { type: 'gambit/pass', player: 'B' });
      s = finishFirefight(s);
    }
    s = run(s, { type: 'tp/end' });
    assert.equal(s.phase, 'ended');
    // A: 2 (grades) + 1 (higher grade) = 3 kill VP; primary = kill → bonus ceil(3/2) = 2 → 5
    assert.equal(s.players.A.vp.kill.reduce((a, b) => a + b, 0), 3);
    assert.equal(s.players.A.vp.bonus, 2);
    assert.equal(scoreOf(s, 'A'), 5);
    // B: 2 crit, primary crit → bonus 1 → 3
    assert.equal(scoreOf(s, 'B'), 3);
    assert.deepEqual(s.result, { A: 5, B: 3, winner: 'A' });
  });
  it('the 6 VP cap per op also limits automatic kill VP', () => {
    let s = firefight(5, 5);
    s = run(s, { type: 'vp/score', player: 'A', op: 'kill', vp: 5 });
    s = run(s, { type: 'operative/damage', opId: 'b1', amount: 8 }, { type: 'operative/damage', opId: 'b2', amount: 8 });
    assert.equal(s.players.A.vp.kill[0], 6);
  });
});

describe('applyGameOptions (simpler games: leave out whole components)', () => {
  it('defaults keep the full pack and record the options', () => {
    const r = applyGameOptions(rules);
    assert.deepEqual(r.options, { initiativeCards: true, equipment: true, ploys: true, tacOps: true, primaryOp: true });
    assert.deepEqual({ ...r, options: undefined }, { ...JSON.parse(JSON.stringify(rules)), options: undefined });
  });
  it('does not mutate the input', () => {
    const snap = JSON.stringify(rules);
    applyGameOptions(rules, { initiativeCards: false, equipment: false, tacOps: false, primaryOp: false });
    assert.equal(JSON.stringify(rules), snap);
  });
  it('everything off: setup has no equipment/tac op steps and a whole game plays through', () => {
    const r = applyGameOptions(rules, { initiativeCards: false, equipment: false, tacOps: false, primaryOp: false });
    const ids = r.sequence.map((s) => s.id);
    assert.ok(!ids.includes('select-equipment') && !ids.includes('set-up-equipment') && !ids.includes('select-tac-op'));
    assert.ok(ids.includes('select-operatives') && ids.includes('gain-starting-cp'));
    let s = createGame({ players: { A: { name: 'Alpha' }, B: { name: 'Beta' } }, operatives: [...team('A', 1), ...team('B', 1)], rules: r });
    s = completeSetup(s, 'A');
    assert.deepEqual(s.players.A.initiativeCards, []);
    assert.deepEqual(s.players.B.initiativeCards, []);
    assert.equal(s.players.A.cp, 2);
    s = run(s, { type: 'game/begin' });
    for (let tp = 1; tp <= 4; tp++) {
      assert.equal(nextPrompt(s).kind, 'initiative-roll-off');
      s = run(s, { type: 'initiative/set', player: 'A' }, { type: 'strategy/ready' });
      assert.deepEqual(requiredGambitsMissing(s, 'A'), []);
      s = run(s, { type: 'gambit/pass', player: 'A' }, { type: 'gambit/pass', player: 'B' });
      s = run(s, { type: 'activation/start', opId: 'a1', order: 'engage' }, { type: 'activation/end' }, { type: 'activation/start', opId: 'b1', order: 'engage' }, { type: 'activation/end' });
      s = run(s, { type: 'tp/end' });
    }
    assert.equal(s.phase, 'ended');
    assert.equal(s.players.A.vp.bonus, 0);
  });
  it('tac ops off: the tac op is no primary op choice; primary op stays required in TP1', () => {
    const r = applyGameOptions(rules, { tacOps: false });
    assert.ok(!r.primaryOp.options.includes('tac-op'));
    assert.deepEqual(r.requiredGambits, rules.requiredGambits);
  });
  it('ploys off: only recorded (the UI hides the teams\' own ploys); the flow is unchanged', () => {
    const r = applyGameOptions(rules, { ploys: false });
    assert.equal(r.options.ploys, false);
    assert.deepEqual(r.sequence, JSON.parse(JSON.stringify(rules.sequence)));
  });
  it('a core game offers equipment and ploys; equipment off drops both equipment steps', () => {
    assert.deepEqual(OPTIONS_BY_SOURCE.core, ['equipment', 'ploys']);
    const base = coreRules(core);
    const withEq = base.sequence.filter((s) => s.maxOptions || s.scope === 'equipment-set-up-before-battle');
    assert.ok(withEq.length > 0, 'core has equipment steps');
    assert.equal(withEq.find((s) => s.maxOptions).maxOptions, 4); // core: up to 4 options, team equipment included
    const r = applyGameOptions(base, { equipment: false, ploys: false });
    assert.equal(r.sequence.length, base.sequence.length - withEq.length);
    assert.deepEqual(r.options, { initiativeCards: true, equipment: false, ploys: false, tacOps: true, primaryOp: true });
  });
  it('Lite offers only the ploys option and never gains equipment steps', () => {
    assert.deepEqual(OPTIONS_BY_SOURCE.lite, ['ploys']);
    const base = liteRules(core);
    const r = applyGameOptions(base, { ploys: false });
    assert.equal(r.lite, true);
    assert.equal(r.options.ploys, false);
    assert.deepEqual(r.sequence, base.sequence);
    assert.ok(!r.sequence.some((s) => s.maxOptions));
  });
  it('every offered option is a known game option', () => {
    for (const list of Object.values(OPTIONS_BY_SOURCE)) for (const k of list) assert.ok(GAME_OPTIONS.includes(k), k);
  });
});

describe('liteRules (core procedures:lite-rules — official Lite Rules)', () => {
  const lite = liteRules(core);
  it('keeps the core flow but drops mission, objective and equipment set-up', () => {
    const ids = lite.sequence.map((s) => s.id);
    assert.equal(lite.lite, true);
    assert.equal(lite.tpCount, 4);
    for (const gone of ['determine-mission', 'set-up-objectives', 'select-equipment', 'set-up-equipment']) assert.ok(!ids.includes(gone), gone);
    for (const kept of ['select-kill-teams', 'set-up-terrain', 'initiative', 'select-drop-zones', 'set-up-operatives']) assert.ok(ids.includes(kept), kept);
  });
  it('offers only the six Lite actions (no Guard, no marker or mission actions), also as extra actions', () => {
    let s = createGame({ players: { A: { name: 'Alpha' }, B: { name: 'Beta' } }, operatives: [...team('A', 2), ...team('B', 2)], rules: lite });
    s = completeSetup(s, 'A');
    const extraActions = [{ id: 'x-mission', type: 'mission', ap: 1 }];
    const ids = availableActions(s, ctx, 'a1', {}, { extraActions }).map((a) => a.id).sort();
    assert.deepEqual(ids, ['charge', 'dash', 'fall-back', 'fight', 'reposition', 'shoot']);
  });
});

describe('mission action limits and tac op reveal (approved-ops actions limit, tacOps reveal)', () => {
  const act1 = { id: 'x-limited', type: 'mission', ap: 1, limit: { perTp: 1, perBattle: 2, scope: 'player' } };
  const tacAct = { id: 'x-tac', type: 'mission', ap: 1, op: 'tacOps:scout-ahead' };
  const toFirefight = (s) => {
    s = quickInitiative(s, { A: 6, B: 1 }, 'A');
    s = run(s, { type: 'strategy/ready' });
    for (const p of ['A', 'B']) if (requiredGambitsMissing(s, p).length) s = run(s, { type: 'gambit/use', player: p, gambitId: 'primary-op', op: 'crit' });
    return run(s, { type: 'gambit/pass', player: s.gambit.turn }, { type: 'gambit/pass', player: s.gambit.turn === 'A' ? 'B' : 'A' });
  };
  it('a perTp limit blocks the action for the whole player once reached', () => {
    let s = toFirefight(run(completeSetup(newAoGame(2, 2)), { type: 'game/begin' }));
    s = run(s, { type: 'activation/start', opId: 'a1', order: 'engage' }, { type: 'activation/action', actionId: 'x-limited', extraActions: [act1] }, { type: 'activation/end' });
    s = run(s, { type: 'activation/start', opId: 'b1', order: 'engage' });
    assert.equal(availableActions(s, ctx, 'b1', {}, { extraActions: [act1] }).find((x) => x.id === 'x-limited').allowed, true, 'the limit is per player');
    s = run(s, { type: 'activation/end' }, { type: 'activation/start', opId: 'a2', order: 'engage' });
    const o = availableActions(s, ctx, 'a2', {}, { extraActions: [act1] }).find((x) => x.id === 'x-limited');
    assert.deepEqual(o.reasons, ['limit-per-tp']);
    assert.throws(() => run(s, { type: 'activation/action', actionId: 'x-limited', extraActions: [act1] }), /not allowed/);
  });
  it('performing an action of the own tac op reveals it; the tac op gambit reveals it too', () => {
    let s = toFirefight(run(completeSetup(newAoGame(2, 2)), { type: 'game/begin' }));
    assert.equal(s.players.A.tacOpRevealed, false);
    s = run(s, { type: 'activation/start', opId: 'a1', order: 'engage' }, { type: 'activation/action', actionId: 'x-tac', extraActions: [tacAct] });
    assert.equal(s.players.A.tacOpRevealed, true);
    assert.equal(s.players.B.tacOpRevealed, false);
    s = run(s, { type: 'tac-op/reveal', player: 'B' });
    assert.equal(s.players.B.tacOpRevealed, true);
    assert.ok(s.log.some((x) => x.type === 'tac-op-revealed' && x.player === 'B'));
  });
  it('gambit tac-op: once per turning point, reveals the tac op', () => {
    let s = run(completeSetup(newAoGame(2, 2)), { type: 'game/begin' });
    s = quickInitiative(s, { A: 6, B: 1 }, 'A');
    s = run(s, { type: 'strategy/ready' }, { type: 'gambit/use', player: 'A', gambitId: 'tac-op', cp: 0 });
    assert.equal(s.players.A.tacOpRevealed, true);
    s = run(s, { type: 'gambit/use', player: 'B', gambitId: 'primary-op', op: 'crit' });
    assert.throws(() => run(s, { type: 'gambit/use', player: 'A', gambitId: 'tac-op', cp: 0 }), /already used/);
  });
});
