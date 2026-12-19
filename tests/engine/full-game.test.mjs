// Scripted playtests: whole battles driven only through nextPrompt (the same driver the game screen uses),
// for every game mode. Catches dead ends in the flow. Fixture operatives are invented.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, reduce, nextPrompt, availableActions, scoreOf } from '../../app/src/engine/game.js';
import { missionRulesFromPack, coreRules, liteRules, applyGameOptions, GAME_OPTIONS } from '../../app/src/engine/game-rules.js';

const load = (p) => JSON.parse(readFileSync(new URL(`../../app/data/packs/${p}.json`, import.meta.url), 'utf8')).collections;
const core = load('core');
const ao = load('approved-ops-2026');
const ctx = { core };
const other = (p) => (p === 'A' ? 'B' : 'A');
const op = (id, player) => ({ id, player, name: `Testkämpfer ${id} (fiktiv)`, stats: { apl: 2, move: 6, save: 4, wounds: 8 }, weapons: [] });
const team = (p, n) => Array.from({ length: n }, (_, i) => op(`${p.toLowerCase()}${i + 1}`, p));

/** Deterministic pseudo-random stream so the scripted players vary their choices without Math.random. */
function stream(seed) {
  let x = seed;
  return () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
}

/** Plays one battle to the end. Returns the final state and the number of prompts handled. */
function play(rules, { nA = 3, nB = 4, seed = 1 } = {}) {
  const rnd = stream(seed);
  const d6 = () => 1 + Math.floor(rnd() * 6);
  let s = createGame({ players: { A: { name: 'Alpha' }, B: { name: 'Beta' } }, operatives: [...team('A', nA), ...team('B', nB)], rules });
  const run = (...actions) => { for (const a of actions) s = reduce(s, a, ctx); };
  // every positional question is answered "no" unless the action requires "yes"
  const situationFor = (opts) => {
    const sit = {};
    for (const o of opts) for (const c of o.confirm) c.startsWith('not:') ? (sit[c.slice(4)] = false) : (sit[c] = false);
    return sit;
  };
  let steps = 0;
  for (; steps < 5000; steps++) {
    const p = nextPrompt(s);
    if (p.kind === 'game-over') break;
    switch (p.kind) {
      case 'setup-step': {
        const st = p.step;
        if (st.id === 'select-kill-teams') run({ type: 'setup/team', player: 'A', team: { id: 'ta', name: 'Rostgarde (fiktiv)' } }, { type: 'setup/team', player: 'B', team: { id: 'tb', name: 'Knochenbande (fiktiv)' } });
        if (st.id === 'determine-killzone') run({ type: 'setup/killzone', killzoneId: 'volkus', map: 1 });
        if (st.id === 'determine-crit-op') run({ type: 'setup/crit-op', critOpId: 'secure' });
        if (st.rollOff) run({ type: 'setup/initiative', player: 'A' });
        if (st.choose === 'drop-zone') run({ type: 'setup/drop-zone', player: 'A', zone: 'north', otherZone: 'south' });
        if (st.id === 'select-tac-op') run({ type: 'setup/tac-op', player: 'A', tacOpId: 'scout-ahead' }, { type: 'setup/tac-op', player: 'B', tacOpId: 'trophies' });
        run({ type: 'setup/next' });
        break;
      }
      case 'begin-battle': run({ type: 'game/begin' }); break;
      case 'initiative-roll-off': run({ type: 'initiative/set', player: rnd() < 0.5 ? 'A' : 'B' }); break;
      case 'initiative-roll': run({ type: 'initiative/roll', rolls: { A: d6(), B: d6() } }); break;
      case 'initiative-cards': run({ type: 'initiative/pass', player: p.player }); break;
      case 'initiative-decide': run({ type: 'initiative/set', player: rnd() < 0.5 ? p.player : other(p.player) }); break;
      case 'ready': run({ type: 'strategy/ready' }); break;
      case 'gambit':
        if (p.required.includes('primary-op')) run({ type: 'gambit/use', player: p.player, gambitId: 'primary-op', op: 'crit' });
        else run({ type: 'gambit/pass', player: p.player });
        break;
      case 'choose-operative': run({ type: 'activation/start', opId: p.ready[Math.floor(rnd() * p.ready.length)], order: rnd() < 0.5 ? 'engage' : 'conceal' }); break;
      case 'activation': {
        const opts = availableActions(s, ctx, p.opId, {});
        const situation = situationFor(opts);
        const ok = availableActions(s, ctx, p.opId, situation).filter((o) => o.allowed && o.id !== 'fight' && o.id !== 'shoot');
        if (ok.length && p.apLeft > 0 && rnd() < 0.8) {
          const pick = ok[Math.floor(rnd() * ok.length)];
          run({ type: 'activation/action', actionId: pick.id, situation });
          // sometimes the opponent's damage ends things early: an operative can be incapacitated mid-activation
          if (rnd() < 0.05) run({ type: 'operative/damage', opId: p.opId, amount: 99 });
        } else run({ type: 'activation/end' });
        break;
      }
      case 'counteract-offer':
        if (rnd() < 0.5) run({ type: 'counteract/pass' });
        else run({ type: 'counteract/start', opId: p.candidates[0] });
        break;
      case 'counteract-action': {
        if (!p.done) {
          const situation = situationFor(availableActions(s, ctx, p.opId, {}, { counteract: true }));
          const ok = availableActions(s, ctx, p.opId, situation, { counteract: true }).filter((o) => o.allowed && !o.needsReduction && o.id !== 'fight' && o.id !== 'shoot');
          if (ok.length) run({ type: 'counteract/action', actionId: ok[0].id, situation });
        }
        run({ type: 'counteract/end' });
        break;
      }
      case 'end-turning-point':
        if (s.rules.source === 'mission' && s.tp > 1) run({ type: 'vp/score', player: rnd() < 0.5 ? 'A' : 'B', op: 'crit', vp: 1 });
        run({ type: 'tp/end' });
        break;
      default:
        assert.fail(`dead end: prompt ${p.kind} in TP ${s.tp} (${s.phase}/${s.step})`);
    }
  }
  return { s, steps };
}

const MODES = {
  'approved-ops-2026 (full)': () => missionRulesFromPack(ao, core),
  'approved-ops-2026 (all optional components off)': () => applyGameOptions(missionRulesFromPack(ao, core), Object.fromEntries(GAME_OPTIONS.map((k) => [k, false]))),
  'core only': () => coreRules(core),
  'Lite Rules': () => liteRules(core),
};

describe('scripted full games (nextPrompt driver)', () => {
  for (const [name, rules] of Object.entries(MODES)) {
    it(`${name}: 20 seeded battles reach the end without a dead end`, () => {
      for (let seed = 1; seed <= 20; seed++) {
        const { s, steps } = play(rules(), { seed, nA: 2 + (seed % 3), nB: 2 + (seed % 4) });
        assert.equal(s.phase, 'ended', `seed ${seed} stopped after ${steps} prompts in TP ${s.tp}`);
        assert.equal(s.tp, s.tpCount);
        assert.ok(s.result && ['A', 'B', 'draw'].includes(s.result.winner));
        assert.equal(s.result.A, scoreOf(s, 'A', { includeBonus: true }));
        assert.deepEqual(JSON.parse(JSON.stringify(s)), s, 'state stays JSON-serializable');
      }
    });
  }
});
