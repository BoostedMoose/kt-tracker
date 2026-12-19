// Game flow engine tests. Operatives are invented test fixtures (no faction data, CLAUDE.md rule 2).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createGame, reduce, availableActions, effectiveApl, effectiveMove, isInjured, hitWorsening,
  counteractCandidates, turnKind, opTotal, primaryBonus, totalVp, killGrade, initiativeDecider, readyCpGains,
} from '../../app/src/engine/game.js';

const core = JSON.parse(readFileSync(new URL('../../app/data/packs/core.json', import.meta.url), 'utf8')).collections;
const ctx = { core };

const fixtureOp = (id, player, extra = {}) => ({
  id, player, name: `Testkämpfer ${id}`,
  stats: { apl: 2, move: 6, save: 4, wounds: 10 },
  weapons: [{ id: 'test-gun', wr: [] }],
  ...extra,
});

function newGame(opts = {}) {
  return createGame({
    players: { A: { name: 'Alpha' }, B: { name: 'Beta' } },
    operatives: opts.operatives || [fixtureOp('a1', 'A'), fixtureOp('a2', 'A'), fixtureOp('b1', 'B'), fixtureOp('b2', 'B')],
    ...opts,
  });
}

/** Run a sequence of actions. */
const run = (s, ...actions) => actions.reduce((st, a) => reduce(st, a, ctx), s);

/** Begin game, set initiative, ready, both pass gambits → firefight. */
function toFirefight(s, init = 'A') {
  if (s.phase === 'setup') s = run(s, { type: 'game/begin' });
  return run(s,
    { type: 'initiative/set', player: init },
    { type: 'strategy/ready' },
    { type: 'gambit/pass', player: init },
    { type: 'gambit/pass', player: init === 'A' ? 'B' : 'A' });
}

const activate = (s, opId, order = 'engage', actions = []) => run(s,
  { type: 'activation/start', opId, order },
  ...actions.map((a) => ({ type: 'activation/action', ...a })),
  { type: 'activation/end' });

describe('createGame', () => {
  it('starts in setup with 2 CP each, operatives Conceal and ready (core/procedures:game-sequence)', () => {
    const s = newGame();
    assert.equal(s.phase, 'setup');
    assert.equal(s.players.A.cp, 2);
    assert.equal(s.players.B.cp, 2);
    for (const o of Object.values(s.operatives)) {
      assert.equal(o.order, 'conceal');
      assert.equal(o.ready, true);
      assert.equal(o.wounds, 10);
    }
  });
  it('is JSON-serializable', () => {
    const s = toFirefight(newGame());
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  });
  it('rejects duplicate operative ids', () => {
    assert.throws(() => newGame({ operatives: [fixtureOp('x', 'A'), fixtureOp('x', 'B')] }));
  });
  it('does not mutate the input state', () => {
    const s = newGame();
    const snap = JSON.stringify(s);
    reduce(s, { type: 'game/begin' }, ctx);
    assert.equal(JSON.stringify(s), snap);
  });
});

describe('strategy phase', () => {
  it('TP1: every player gains 1 CP (core/procedures:strategy-phase ready)', () => {
    const s = run(newGame(), { type: 'game/begin' }, { type: 'initiative/set', player: 'B' }, { type: 'strategy/ready' });
    assert.equal(s.players.A.cp, 3);
    assert.equal(s.players.B.cp, 3);
  });
  it('later TPs: initiative +1, other player +2', () => {
    let s = toFirefight(newGame(), 'A');
    s = activate(s, 'a1'); s = activate(s, 'b1'); s = activate(s, 'a2'); s = activate(s, 'b2');
    s = run(s, { type: 'tp/end' });
    assert.equal(s.tp, 2);
    s = run(s, { type: 'initiative/set', player: 'B' }, { type: 'strategy/ready' });
    assert.equal(s.players.B.cp, 3 + 1);
    assert.equal(s.players.A.cp, 3 + 2);
  });
  it('readyCpGains previews exactly what the Ready step grants (UI shows it before the tap)', () => {
    let s = run(newGame(), { type: 'game/begin' }, { type: 'initiative/set', player: 'B' });
    assert.deepEqual(readyCpGains(s, ctx), { A: 1, B: 1 });
    s = run(s, { type: 'strategy/ready' }, { type: 'gambit/pass', player: 'B' }, { type: 'gambit/pass', player: 'A' });
    s = activate(s, 'b1'); s = activate(s, 'a1'); s = activate(s, 'b2'); s = activate(s, 'a2');
    s = run(s, { type: 'tp/end' }, { type: 'initiative/set', player: 'A' });
    assert.deepEqual(readyCpGains(s, ctx), { A: 1, B: 2 });
  });
  it('readies all non-incapacitated operatives', () => {
    let s = toFirefight(newGame());
    s = activate(s, 'a1');
    s = run(s, { type: 'operative/damage', opId: 'b2', amount: 10 });
    s = activate(s, 'b1'); s = activate(s, 'a2');
    assert.equal(s.firefight.turn, null, 'firefight over');
    s = run(s, { type: 'tp/end' }, { type: 'initiative/set', player: 'A' }, { type: 'strategy/ready' });
    assert.equal(s.operatives.a1.ready, true);
    assert.equal(s.operatives.b2.ready, false);
  });
  it('gambits alternate starting with initiative and end after two passes in succession', () => {
    let s = run(newGame(), { type: 'game/begin' }, { type: 'initiative/set', player: 'B' }, { type: 'strategy/ready' });
    assert.equal(s.gambit.turn, 'B');
    assert.throws(() => run(s, { type: 'gambit/pass', player: 'A' }), /turn/);
    s = run(s, { type: 'gambit/use', player: 'B', gambitId: 'g1', cp: 1 });
    assert.equal(s.players.B.cp, 2);
    s = run(s, { type: 'gambit/pass', player: 'A' });
    // a use after a pass resets the pass streak
    s = run(s, { type: 'gambit/use', player: 'B', gambitId: 'g2', cp: 0 });
    s = run(s, { type: 'gambit/pass', player: 'A' });
    assert.equal(s.phase, 'strategy');
    s = run(s, { type: 'gambit/pass', player: 'B' });
    assert.equal(s.phase, 'firefight');
    assert.equal(s.firefight.turn, 'B', 'initiative player activates first');
  });
  it('each gambit once per turning point; CP may not go negative', () => {
    let s = run(newGame(), { type: 'game/begin' }, { type: 'initiative/set', player: 'A' }, { type: 'strategy/ready' });
    s = run(s, { type: 'gambit/use', player: 'A', gambitId: 'g1', cp: 1 }, { type: 'gambit/pass', player: 'B' });
    assert.throws(() => run(s, { type: 'gambit/use', player: 'A', gambitId: 'g1', cp: 1 }), /already/);
    assert.throws(() => run(s, { type: 'gambit/use', player: 'A', gambitId: 'g9', cp: 5 }), /CP/);
  });
});

describe('initiative roll-off', () => {
  it('winner decides; tie → player without initiative decides (core/procedures:strategy-phase initiative)', () => {
    assert.equal(initiativeDecider(5, 3, 'A'), 'A');
    assert.equal(initiativeDecider(2, 6, 'A'), 'B');
    assert.equal(initiativeDecider(4, 4, 'A'), 'B');
    assert.equal(initiativeDecider(4, 4, 'B'), 'A');
    assert.equal(initiativeDecider(4, 4, null), null);
  });
});

describe('activation', () => {
  it('sets order, spends AP up to APL, expends the operative and alternates', () => {
    let s = toFirefight(newGame());
    s = run(s, { type: 'activation/start', opId: 'a1', order: 'engage' });
    assert.equal(s.operatives.a1.order, 'engage');
    s = run(s, { type: 'activation/action', actionId: 'reposition', situation: { 'in-enemy-control-range': false } });
    s = run(s, { type: 'activation/action', actionId: 'shoot', situation: { 'in-enemy-control-range': false } });
    assert.equal(s.firefight.active.apSpent, 2);
    assert.throws(() => run(s, { type: 'activation/action', actionId: 'dash', situation: { 'in-enemy-control-range': false } }), /not-enough-ap|not enough AP/);
    s = run(s, { type: 'activation/end' });
    assert.equal(s.operatives.a1.ready, false);
    assert.equal(s.firefight.turn, 'B');
  });
  it('rejects activating an opponent or an expended operative', () => {
    let s = toFirefight(newGame());
    assert.throws(() => run(s, { type: 'activation/start', opId: 'b1', order: 'engage' }), /turn/);
    s = activate(s, 'a1'); s = activate(s, 'b1');
    assert.throws(() => run(s, { type: 'activation/start', opId: 'a1', order: 'engage' }), /not ready/);
  });
  it('same action at most once per activation (core/procedures:activation perform-actions)', () => {
    let s = run(toFirefight(newGame()), { type: 'activation/start', opId: 'a1', order: 'engage' },
      { type: 'activation/action', actionId: 'reposition', situation: { 'in-enemy-control-range': false } });
    const opts = availableActions(s, ctx, 'a1', { 'in-enemy-control-range': false });
    const repo = opts.find((o) => o.id === 'reposition');
    assert.equal(repo.allowed, false);
    assert.ok(repo.reasons.includes('already-performed'));
  });
  it('exclusiveWith: no Charge after Reposition, no Fall Back after Reposition', () => {
    const s = run(toFirefight(newGame()), { type: 'activation/start', opId: 'a1', order: 'engage' },
      { type: 'activation/action', actionId: 'reposition', situation: { 'in-enemy-control-range': false } });
    const opts = availableActions(s, ctx, 'a1', { 'in-enemy-control-range': false });
    assert.ok(opts.find((o) => o.id === 'charge').reasons.includes('exclusive-with:reposition'));
    assert.ok(opts.find((o) => o.id === 'fall-back').reasons.some((r) => r.startsWith('exclusive-with')));
  });
  it('Conceal forbids Shoot and Charge; Silent weapon allows Shoot (core/orders:conceal)', () => {
    let s = run(toFirefight(newGame()), { type: 'activation/start', opId: 'a1', order: 'conceal' });
    let opts = availableActions(s, ctx, 'a1', { 'in-enemy-control-range': false });
    assert.equal(opts.find((o) => o.id === 'shoot').allowed, false);
    assert.equal(opts.find((o) => o.id === 'charge').allowed, false);
    s = run(toFirefight(newGame({ operatives: [fixtureOp('a1', 'A', { weapons: [{ id: 'quiet', wr: ['silent'] }] }), fixtureOp('b1', 'B')] })),
      { type: 'activation/start', opId: 'a1', order: 'conceal' });
    opts = availableActions(s, ctx, 'a1', { 'in-enemy-control-range': false });
    assert.equal(opts.find((o) => o.id === 'shoot').allowed, true);
    assert.equal(opts.find((o) => o.id === 'charge').allowed, false);
  });
  it('control range gates Fight / Fall Back / Reposition', () => {
    const s = run(toFirefight(newGame()), { type: 'activation/start', opId: 'a1', order: 'engage' });
    const near = availableActions(s, ctx, 'a1', { 'in-enemy-control-range': true });
    assert.equal(near.find((o) => o.id === 'fight').allowed, true);
    assert.equal(near.find((o) => o.id === 'fall-back').allowed, true);
    assert.equal(near.find((o) => o.id === 'reposition').allowed, false);
    const far = availableActions(s, ctx, 'a1', { 'in-enemy-control-range': false });
    assert.equal(far.find((o) => o.id === 'fight').allowed, false);
    assert.equal(far.find((o) => o.id === 'reposition').allowed, true);
  });
  it('unanswered positional questions are returned as confirm items, never assumed', () => {
    const s = run(toFirefight(newGame()), { type: 'activation/start', opId: 'a1', order: 'engage' });
    const opts = availableActions(s, ctx, 'a1', {});
    assert.deepEqual(opts.find((o) => o.id === 'fight').confirm, ['in-enemy-control-range']);
    assert.deepEqual(opts.find((o) => o.id === 'dash').confirm, ['not:in-enemy-control-range']);
  });
  it('killzone-scoped actions only appear in that killzone (Guard: close-quarters)', () => {
    const plain = run(toFirefight(newGame()), { type: 'activation/start', opId: 'a1', order: 'engage' });
    assert.equal(availableActions(plain, ctx, 'a1', {}).some((o) => o.id === 'guard'), false);
    const cq = run(toFirefight(newGame({ killzoneTags: ['close-quarters'] })), { type: 'activation/start', opId: 'a1', order: 'engage' });
    assert.equal(availableActions(cq, ctx, 'a1', {}).some((o) => o.id === 'guard'), true);
  });
  it('equipment actions only with that equipment', () => {
    const s = run(toFirefight(newGame({ equipment: { A: ['utility-grenades'] } })), { type: 'activation/start', opId: 'a1', order: 'engage' });
    assert.equal(availableActions(s, ctx, 'a1', {}).some((o) => o.id === 'smoke-grenade'), true);
    const t = run(s, { type: 'activation/end' }, { type: 'activation/start', opId: 'b1', order: 'engage' });
    assert.equal(availableActions(t, ctx, 'b1', {}).some((o) => o.id === 'smoke-grenade'), false);
  });
  it('Breach: reducible to 1 AP, but not cost-reduced together with Charge/Shoot (core/actions:breach; research §4b)', () => {
    const apl3 = { stats: { apl: 3, move: 6, save: 4, wounds: 10 } };
    let s = run(toFirefight(newGame({ killzoneTags: ['tomb-world'], operatives: [fixtureOp('a1', 'A', apl3), fixtureOp('b1', 'B')] })),
      { type: 'activation/start', opId: 'a1', order: 'engage' });
    const free = { 'in-enemy-control-range': false, 'breach-point-open': false };
    let breach = availableActions(s, ctx, 'a1', free).find((o) => o.id === 'breach');
    assert.equal(breach.ap, 2);
    assert.equal(breach.reducedAp, 1);
    // reduced Breach, then Shoot is forbidden
    const t = run(s, { type: 'activation/action', actionId: 'breach', ap: 1, situation: free });
    assert.ok(availableActions(t, ctx, 'a1', free).find((o) => o.id === 'shoot').reasons.includes('exclusive-with:breach'));
    // Shoot first, then only a full-cost Breach
    s = run(s, { type: 'activation/action', actionId: 'shoot', situation: free });
    breach = availableActions(s, ctx, 'a1', free).find((o) => o.id === 'breach');
    assert.equal(breach.fullCostOnly, true);
    assert.equal(breach.reducedAp, undefined);
    assert.throws(() => run(s, { type: 'activation/action', actionId: 'breach', ap: 1, situation: free }), /cost reduction/);
  });
  it('Pick Up requires not already carrying; Place requires carrying', () => {
    let s = run(toFirefight(newGame()), { type: 'activation/start', opId: 'a1', order: 'engage' });
    let opts = availableActions(s, ctx, 'a1', { 'in-enemy-control-range': false, 'controls-pickupable-marker': true });
    assert.equal(opts.find((o) => o.id === 'pick-up-marker').allowed, true);
    assert.equal(opts.find((o) => o.id === 'place-marker').allowed, false);
    s = run(s, { type: 'operative/set', opId: 'a1', carrying: 'obj-1' });
    opts = availableActions(s, ctx, 'a1', { 'in-enemy-control-range': false, 'controls-pickupable-marker': true });
    assert.equal(opts.find((o) => o.id === 'pick-up-marker').allowed, false);
    assert.equal(opts.find((o) => o.id === 'place-marker').allowed, true);
  });
});

describe('APL and injured', () => {
  it('APL modifiers are capped at a net ±1 (core/stats:apl modLimit)', () => {
    let s = newGame();
    s = run(s, { type: 'operative/apl-mod', opId: 'a1', value: -1 }, { type: 'operative/apl-mod', opId: 'a1', value: -1 });
    assert.equal(effectiveApl(s.operatives.a1), 1);
    s = run(s, { type: 'operative/apl-mod', opId: 'a1', value: 1 }, { type: 'operative/apl-mod', opId: 'a1', value: 1 }, { type: 'operative/apl-mod', opId: 'a1', value: 1 });
    assert.equal(effectiveApl(s.operatives.a1), 3);
  });
  it('a −1 APL from a stun lasts until the end of the operative\'s next activation', () => {
    let s = toFirefight(newGame());
    s = run(s, { type: 'operative/apl-mod', opId: 'b1', value: -1, expires: 'end-of-next-activation' });
    s = activate(s, 'a1');
    s = run(s, { type: 'activation/start', opId: 'b1', order: 'engage' });
    assert.equal(effectiveApl(s.operatives.b1), 1);
    assert.throws(() => run(s,
      { type: 'activation/action', actionId: 'reposition', situation: { 'in-enemy-control-range': false } },
      { type: 'activation/action', actionId: 'shoot', situation: { 'in-enemy-control-range': false } }), /not-enough-ap|not enough AP/);
    s = run(s, { type: 'activation/end' });
    assert.equal(effectiveApl(s.operatives.b1), 2);
  });
  it('injured when current wounds × 2 < starting: −2" Move, Hit worsened by 1 (core/concepts:injured)', () => {
    let s = run(newGame(), { type: 'operative/damage', opId: 'a1', amount: 5 });
    assert.equal(isInjured(s.operatives.a1), false, '5 of 10 is not below half');
    s = run(s, { type: 'operative/damage', opId: 'a1', amount: 1 });
    assert.equal(isInjured(s.operatives.a1), true);
    assert.equal(effectiveMove(s.operatives.a1), 4);
    assert.equal(hitWorsening(s.operatives.a1), 1);
  });
  it('injured Move never drops below 4" (core/concepts:move-minimum, uncertain)', () => {
    const s = run(newGame({ operatives: [fixtureOp('a1', 'A', { stats: { apl: 2, move: 5, save: 4, wounds: 8 } }), fixtureOp('b1', 'B')] }),
      { type: 'operative/damage', opId: 'a1', amount: 5 });
    assert.equal(effectiveMove(s.operatives.a1), 4);
  });
  it('incapacitated at 0 wounds; carried marker is placed; healing is capped', () => {
    let s = run(newGame(), { type: 'operative/set', opId: 'a1', carrying: 'obj-1' }, { type: 'operative/damage', opId: 'a1', amount: 12 });
    assert.equal(s.operatives.a1.incapacitated, true);
    assert.equal(s.operatives.a1.wounds, 0);
    assert.equal(s.operatives.a1.carrying, null);
    assert.ok(s.log.some((e) => e.type === 'marker-placed'));
    s = run(s, { type: 'operative/damage', opId: 'a2', amount: 3 }, { type: 'operative/heal', opId: 'a2', amount: 9 });
    assert.equal(s.operatives.a2.wounds, 10);
  });
  // core/concepts:incapacitated; update log Nov '26: "would be" rules first, at most one free action before removal
  it('a "would be incapacitated" rule keeps the operative in play with the given wounds (capped at its Wounds stat)', () => {
    let s = run(newGame(), { type: 'operative/set', opId: 'a1', carrying: 'obj-1' }, { type: 'operative/damage', opId: 'a1', amount: 12, survive: 1 });
    assert.equal(s.operatives.a1.incapacitated, false);
    assert.equal(s.operatives.a1.wounds, 1);
    assert.equal(s.operatives.a1.carrying, 'obj-1', 'the marker stays with a surviving operative');
    assert.ok(s.log.some((e) => e.type === 'incapacitation-prevented' && e.wounds === 1));
    s = run(s, { type: 'operative/damage', opId: 'a2', amount: 99, survive: 99 });
    assert.equal(s.operatives.a2.wounds, 10);
    s = run(s, { type: 'operative/damage', opId: 'a2', amount: 2, survive: 5 });
    assert.equal(s.operatives.a2.wounds, 8, 'survive only matters when the damage would incapacitate');
    assert.equal(s.log.filter((e) => e.type === 'incapacitation-prevented').length, 2);
  });
  it('a free action before removal is recorded; the operative is still incapacitated', () => {
    const s = run(newGame(), { type: 'operative/damage', opId: 'a1', amount: 12, lastAction: true });
    assert.equal(s.operatives.a1.incapacitated, true);
    assert.equal(s.log.filter((e) => e.type === 'last-action' && e.opId === 'a1').length, 1);
    const t2 = run(newGame(), { type: 'operative/damage', opId: 'a1', amount: 2, lastAction: true });
    assert.equal(t2.log.some((e) => e.type === 'last-action'), false, 'only when incapacitated');
  });
});

describe('counteract', () => {
  // A: 1 operative, B: 3 → A runs out first.
  const uneven = () => newGame({ operatives: [fixtureOp('a1', 'A'), fixtureOp('b1', 'B'), fixtureOp('b2', 'B'), fixtureOp('b3', 'B')] });

  it('triggers when own operatives are all expended and the opponent still has ready ones', () => {
    let s = toFirefight(uneven());
    s = activate(s, 'a1', 'engage');
    s = activate(s, 'b1');
    assert.equal(s.firefight.turn, 'A');
    assert.equal(turnKind(s), 'counteract');
    assert.deepEqual(counteractCandidates(s, 'A').map((o) => o.id), ['a1']);
  });
  it('only Engage-order operatives, once per turning point (core/procedures:counteract eligible)', () => {
    let s = toFirefight(uneven());
    s = activate(s, 'a1', 'engage');
    s = activate(s, 'b1');
    s = run(s, { type: 'counteract/start', opId: 'a1' },
      { type: 'counteract/action', actionId: 'shoot', situation: { 'in-enemy-control-range': false } },
      { type: 'counteract/end' });
    s = activate(s, 'b2');
    assert.equal(counteractCandidates(s, 'A').length, 0, 'a1 already counteracted this TP');
    assert.equal(s.firefight.turn, 'B', 'A has nothing to do, so the turn is skipped');
    const t = activate(toFirefight(uneven()), 'a1', 'conceal');
    const u = activate(t, 'b1');
    assert.equal(counteractCandidates(u, 'A').length, 0, 'Conceal cannot counteract');
  });
  it('one free action of at most 1 AP base cost, never Guard; move limited to 2"', () => {
    let s = toFirefight(newGame({ killzoneTags: ['close-quarters'], operatives: [fixtureOp('a1', 'A'), fixtureOp('b1', 'B'), fixtureOp('b2', 'B')] }));
    s = activate(s, 'a1', 'engage');
    s = activate(s, 'b1');
    s = run(s, { type: 'counteract/start', opId: 'a1' });
    const opts = availableActions(s, ctx, 'a1', { 'in-enemy-control-range': false }, { counteract: true });
    assert.equal(opts.find((o) => o.id === 'fall-back').allowed, false, 'Fall Back costs 2 AP');
    assert.ok(opts.find((o) => o.id === 'guard').reasons.includes('counteract-excluded'));
    assert.equal(opts.find((o) => o.id === 'reposition').allowed, true);
    s = run(s, { type: 'counteract/action', actionId: 'reposition', situation: { 'in-enemy-control-range': false } });
    assert.equal(s.firefight.counteract.actions[0].maxMove, 2);
    assert.throws(() => run(s, { type: 'counteract/action', actionId: 'shoot', situation: { 'in-enemy-control-range': false } }), /one action/);
  });
  it('a 2 AP action whose cost can be reduced to 1 AP may be used, only with the reduction confirmed', () => {
    // docs/research/core-rules.md §2b Counteract: cost reductions count
    const extraActions = [{ id: 'x-charge', type: 'mission', ap: 2, reducedBy1For: ['breach-marker'], minAp: 1 }];
    let s = toFirefight(uneven());
    s = activate(s, 'a1', 'engage');
    s = activate(s, 'b1');
    s = run(s, { type: 'counteract/start', opId: 'a1' });
    const o = availableActions(s, ctx, 'a1', {}, { counteract: true, extraActions }).find((x) => x.id === 'x-charge');
    assert.equal(o.allowed, true);
    assert.deepEqual(o.needsReduction, ['breach-marker']);
    assert.throws(() => run(s, { type: 'counteract/action', actionId: 'x-charge', extraActions }), /cost reduction/);
    s = run(s, { type: 'counteract/action', actionId: 'x-charge', extraActions, reduced: true });
    assert.equal(s.firefight.counteract.actions.length, 1);
  });
  it('a player may decline to counteract', () => {
    let s = toFirefight(uneven());
    s = activate(s, 'a1', 'engage');
    s = activate(s, 'b1');
    s = run(s, { type: 'counteract/pass' });
    assert.equal(s.firefight.turn, 'B');
  });
  it('an operative that interrupted from Guard this TP cannot counteract', () => {
    let s = toFirefight(newGame({ killzoneTags: ['close-quarters'], operatives: [fixtureOp('a1', 'A'), fixtureOp('b1', 'B'), fixtureOp('b2', 'B')] }));
    s = activate(s, 'a1', 'engage', [{ actionId: 'guard', situation: { 'in-enemy-control-range': false } }]);
    assert.equal(s.operatives.a1.onGuard, true);
    // docs/research/core-rules.md Guard: once during each enemy activation, after that enemy performed an action
    assert.throws(() => run(s, { type: 'guard/interrupt', opId: 'a1' }), /enemy activation/);
    s = run(s, { type: 'activation/start', opId: 'b1', order: 'engage' });
    assert.throws(() => run(s, { type: 'guard/interrupt', opId: 'a1' }), /after the enemy performed an action/);
    s = run(s, { type: 'activation/action', actionId: 'dash', situation: { 'in-enemy-control-range': false } }, { type: 'guard/interrupt', opId: 'a1' });
    assert.equal(s.operatives.a1.onGuard, false);
    s = run(s, { type: 'operative/set', opId: 'a1', onGuard: true });
    assert.throws(() => run(s, { type: 'guard/interrupt', opId: 'a1' }), /already interrupted/);
    s = run(s, { type: 'activation/end' });
    assert.equal(counteractCandidates(s, 'A').length, 0);
  });
  it('the once-per-TP counteract is spent by the action, not by selecting the operative', () => {
    let s = toFirefight(uneven());
    s = activate(s, 'a1', 'engage');
    s = activate(s, 'b1');
    s = run(s, { type: 'counteract/start', opId: 'a1' }, { type: 'counteract/end' });
    assert.notEqual(s.operatives.a1.counteractedTp, s.tp);
  });
});

describe('end of turning point / game', () => {
  it('cannot end the TP while operatives are ready', () => {
    const s = toFirefight(newGame());
    assert.throws(() => run(s, { type: 'tp/end' }), /not finished/);
  });
  it('runs 4 turning points then ends; Guard ends at the next TP', () => {
    let s = newGame({ killzoneTags: ['close-quarters'] });
    for (let tp = 1; tp <= 4; tp++) {
      s = toFirefight(s, tp % 2 ? 'A' : 'B');
      const first = s.firefight.turn;
      const second = first === 'A' ? 'B' : 'A';
      s = activate(s, `${first.toLowerCase()}1`, 'engage', tp === 1 ? [{ actionId: 'guard', situation: { 'in-enemy-control-range': false } }] : []);
      s = activate(s, `${second.toLowerCase()}1`);
      s = activate(s, `${first.toLowerCase()}2`);
      s = activate(s, `${second.toLowerCase()}2`);
      s = run(s, { type: 'tp/end' });
      if (tp === 1) assert.equal(s.operatives.a1.onGuard, false);
    }
    assert.equal(s.phase, 'ended');
    assert.equal(s.tp, 4);
  });
});

describe('firefight ploys', () => {
  it('each ploy once per TP, Command Re-roll repeatable (core/ploys:ploy-rules, command-re-roll)', () => {
    let s = toFirefight(newGame());
    s = run(s, { type: 'ploy/firefight', player: 'A', ployId: 'p1', cp: 1 });
    assert.throws(() => run(s, { type: 'ploy/firefight', player: 'A', ployId: 'p1', cp: 1 }), /already/);
    s = run(s, { type: 'ploy/firefight', player: 'A', ployId: 'command-re-roll', cp: 1 });
    s = run(s, { type: 'ploy/firefight', player: 'A', ployId: 'command-re-roll', cp: 1 });
    assert.equal(s.players.A.cp, 0);
    assert.throws(() => run(s, { type: 'ploy/firefight', player: 'A', ployId: 'command-re-roll', cp: 1 }), /CP/);
  });
});

describe('victory points', () => {
  it('caps each op at 6 VP (Approved Ops)', () => {
    let s = run(newGame(), { type: 'game/begin' });
    s = run(s, { type: 'vp/score', player: 'A', op: 'crit', vp: 4 }, { type: 'vp/score', player: 'A', op: 'crit', vp: 4, tp: 2 });
    assert.equal(opTotal(s.players.A, 'crit'), 6);
    assert.ok(s.log.at(-1).capped);
  });
  it('primary op bonus = half that op\'s VP rounded up; max total 21', () => {
    let s = run(newGame(), { type: 'game/begin' });
    s = run(s, { type: 'vp/set-primary', player: 'A', op: 'tac' }, { type: 'vp/score', player: 'A', op: 'tac', vp: 5 });
    assert.equal(primaryBonus(s.players.A), 3);
    s = run(s, { type: 'vp/score', player: 'A', op: 'tac', vp: 1 }, { type: 'vp/score', player: 'A', op: 'crit', vp: 6 }, { type: 'vp/score', player: 'A', op: 'kill', vp: 6 });
    assert.equal(totalVp(s.players.A), 21);
  });
  it('kill grade from cumulative thresholds', () => {
    const t = [1, 2, 3, 4, 5];
    assert.equal(killGrade(t, 0), 0);
    assert.equal(killGrade(t, 3), 3);
    assert.equal(killGrade(t, 9), 5);
  });
});

describe('incapacitated during its own activation (core/concepts:incapacitated)', () => {
  it('ends the activation and passes play on (e.g. fight retaliation, Hot)', () => {
    let s = toFirefight(newGame(), 'A');
    s = run(s, { type: 'activation/start', opId: 'a1', order: 'engage' });
    s = run(s, { type: 'operative/damage', opId: 'a1', amount: 10 });
    assert.equal(s.operatives.a1.incapacitated, true);
    assert.equal(s.firefight.active, null);
    assert.equal(s.firefight.turn, 'B');
    assert.throws(() => run(s, { type: 'activation/end' }));
  });
  it('damage to another operative does not end the activation', () => {
    let s = toFirefight(newGame(), 'A');
    s = run(s, { type: 'activation/start', opId: 'a1', order: 'engage' }, { type: 'operative/damage', opId: 'b1', amount: 10 });
    assert.equal(s.firefight.active.opId, 'a1');
  });
  it('ends a counteract when the counteracting operative is incapacitated', () => {
    let s = toFirefight(newGame({ operatives: [fixtureOp('a1', 'A'), fixtureOp('b1', 'B'), fixtureOp('b2', 'B')] }), 'A');
    s = activate(s, 'a1'); s = activate(s, 'b1');
    assert.equal(s.firefight.turn, 'A');
    s = run(s, { type: 'counteract/start', opId: 'a1' }, { type: 'operative/damage', opId: 'a1', amount: 10 });
    assert.equal(s.firefight.counteract, null);
    assert.equal(s.firefight.turn, 'B');
  });
});

describe('treatedAs actions count as their base action (core/concepts:action-restriction)', () => {
  const cq = () => {
    let s = toFirefight(newGame({ killzoneTags: ['close-quarters'], operatives: [fixtureOp('a1', 'A', { stats: { apl: 3, move: 6, save: 4, wounds: 10 } }), fixtureOp('b1', 'B')] }), 'A');
    return run(s, { type: 'activation/start', opId: 'a1', order: 'engage' });
  };
  const find = (s, id, sit = {}) => availableActions(s, ctx, 'a1', sit).find((x) => x.id === id);
  it('after Hatchway Fight, Fight is already performed (and vice versa)', () => {
    let s = run(cq(), { type: 'activation/action', actionId: 'hatchway-fight', situation: { 'in-enemy-control-range': false } });
    assert.ok(find(s, 'fight', { 'in-enemy-control-range': true }).reasons.includes('already-performed'));
    s = run(cq(), { type: 'activation/action', actionId: 'fight', situation: { 'in-enemy-control-range': true } });
    assert.ok(find(s, 'hatchway-fight', { 'in-enemy-control-range': false }).reasons.includes('already-performed'));
  });
  it('Guard counts as Shoot: no Shoot after Guard, no Guard after Shoot', () => {
    let s = run(cq(), { type: 'activation/action', actionId: 'guard', situation: { 'in-enemy-control-range': false } });
    assert.equal(find(s, 'shoot', { 'in-enemy-control-range': false }).allowed, false);
    s = run(cq(), { type: 'activation/action', actionId: 'shoot', situation: { 'in-enemy-control-range': false } });
    assert.equal(find(s, 'guard', { 'in-enemy-control-range': false }).allowed, false);
  });
});
