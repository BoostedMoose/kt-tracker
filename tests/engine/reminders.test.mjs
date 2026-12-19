// Reminders derived from the game state (engine/reminders.js). Fixture operatives are invented.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, reduce } from '../../app/src/engine/game.js';
import { coreRules, missionRulesFromPack } from '../../app/src/engine/game-rules.js';
import { reminders } from '../../app/src/engine/reminders.js';

const load = (p) => JSON.parse(readFileSync(new URL(`../../app/data/packs/${p}.json`, import.meta.url), 'utf8')).collections;
const core = load('core');
const ctx = { core };
const op = (id, player) => ({ id, player, name: `Testkämpfer ${id} (fiktiv)`, stats: { apl: 2, move: 6, save: 4, wounds: 8 }, weapons: [] });
const run = (s, ...a) => a.reduce((st, x) => reduce(st, x, ctx), s);
const game = (nA = 1, nB = 2, rules = coreRules(core)) =>
  createGame({ players: { A: {}, B: {} }, skipSetup: true, rules, operatives: [...Array.from({ length: nA }, (_, i) => op(`a${i + 1}`, 'A')), ...Array.from({ length: nB }, (_, i) => op(`b${i + 1}`, 'B'))] });
const codes = (s, player) => reminders(s, ctx).filter((r) => player == null || r.player === player).map((r) => r.code);
const toFirefight = (s, init = 'A') => run(s, { type: 'game/begin' }, { type: 'initiative/set', player: init }, { type: 'strategy/ready' }, { type: 'gambit/pass', player: init }, { type: 'gambit/pass', player: init === 'A' ? 'B' : 'A' });

describe('reminders', () => {
  it('ready step: the CP both players are about to gain', () => {
    const s = run(game(), { type: 'game/begin' }, { type: 'initiative/set', player: 'A' });
    assert.deepEqual(reminders(s, ctx), [{ code: 'ready-cp', gains: { A: 1, B: 1 } }]);
  });
  it('gambit step: CP for ploys, once-per-TP reminder after a gambit was used', () => {
    let s = run(game(), { type: 'game/begin' }, { type: 'initiative/set', player: 'A' }, { type: 'strategy/ready' });
    assert.deepEqual(codes(s, 'A'), ['cp-available']);
    s = run(s, { type: 'gambit/use', player: 'A', gambitId: 'x-ploy', cp: 3 });
    assert.deepEqual(codes(s, 'A'), ['no-cp', 'gambit-once']);
  });
  it('approved ops: the required primary op gambit in TP1', () => {
    const ao = load('approved-ops-2026');
    let s = createGame({ players: { A: {}, B: {} }, skipSetup: true, rules: missionRulesFromPack(ao, core), operatives: [op('a1', 'A'), op('b1', 'B')] });
    s = run(s, { type: 'game/begin' }, { type: 'initiative/roll', rolls: { A: 6, B: 1 } }, { type: 'initiative/pass', player: 'B' }, { type: 'initiative/pass', player: 'A' }, { type: 'initiative/set', player: 'A' }, { type: 'strategy/ready' });
    assert.ok(reminders(s, ctx).some((r) => r.code === 'required-gambit' && r.player === 'A' && r.gambits.includes('primary-op')));
  });
  it('firefight: last ready operative announces the coming counteract; then the counteract itself', () => {
    let s = toFirefight(game(1, 2));
    assert.deepEqual(codes(s, 'A'), ['last-ready', 'counteract-soon', 'command-re-roll']);
    s = run(s, { type: 'activation/start', opId: 'a1', order: 'engage' }, { type: 'activation/end' }, { type: 'activation/start', opId: 'b1', order: 'engage' }, { type: 'activation/end' });
    assert.deepEqual(reminders(s, ctx)[0], { code: 'counteract', player: 'A', ops: ['a1'] });
  });
  it('firefight: enemy operatives on guard, injured and stunned operatives, carried markers', () => {
    let s = toFirefight(game(2, 2));
    s = run(s, { type: 'activation/start', opId: 'a1', order: 'engage' }, { type: 'operative/set', opId: 'a1', onGuard: true }, { type: 'activation/end' });
    s = run(s, { type: 'operative/damage', opId: 'b1', amount: 5 }, { type: 'operative/apl-mod', opId: 'b2', value: -1, expires: 'end-of-next-activation', source: 'stun' }, { type: 'operative/set', opId: 'b2', carrying: 'marker' });
    const r = reminders(s, ctx);
    assert.deepEqual(r.find((x) => x.code === 'on-guard'), { code: 'on-guard', player: 'A', ops: ['a1'] });
    assert.deepEqual(r.find((x) => x.code === 'injured'), { code: 'injured', player: 'B', ops: ['b1'] });
    assert.deepEqual(r.find((x) => x.code === 'apl-changed'), { code: 'apl-changed', player: 'B', ops: [{ id: 'b2', apl: 1 }] });
    assert.deepEqual(r.find((x) => x.code === 'carrying'), { code: 'carrying', player: 'B', ops: ['b2'] });
  });
  it('end of the turning point: scoring; primary reveal only in the last TP with a primary op', () => {
    let s = toFirefight(game(1, 1));
    s = run(s, { type: 'activation/start', opId: 'a1', order: 'engage' }, { type: 'activation/end' }, { type: 'activation/start', opId: 'b1', order: 'engage' }, { type: 'activation/end' });
    assert.deepEqual(reminders(s, ctx), [{ code: 'score-now', tp: 1, last: false }]);
  });
});
