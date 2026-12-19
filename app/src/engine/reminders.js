// Reminders: what the players should not forget at the current moment of the game.
// Pure derivation from the game state and the prompt (nextPrompt). It never decides anything; it only lists
// facts and options the rules give at this point. The UI adds kill-team items (ploys, faction rules, notes).
//
// reminders(s, ctx) → [{ code, player?, ...data }]   (order = display order)
// Codes:
//   initiative-tie        player decides a tied roll-off (did not have initiative)          strategy/initiative
//   initiative-cards      player holds initiative cards {cards:[id]}                        strategy/initiative
//   ready-cp              CP both players gain now {gains:{A,B}}                            strategy/ready
//   required-gambit       player must still use a gambit {gambits:[id]}                     strategy/gambit
//   gambit-once           each strategic gambit once per TP {used:[id]}                     strategy/gambit
//   cp-available          player can pay ploys {cp}                                         gambit, firefight
//   no-cp                 player has 0 CP: no ploys, no Command Re-roll                     gambit, firefight
//   command-re-roll       player can re-roll one attack/defence die for 1 CP                firefight
//   last-ready            after this activation the player has no ready operative left      firefight
//   counteract            player may counteract {ops:[id]}                                  firefight
//   counteract-soon       player will be able to counteract after their last activation     firefight
//   on-guard              player's operatives on guard can interrupt {ops:[id]}             firefight (enemy acts)
//   injured               player's injured operatives {ops:[id]} (−2" move, Hit worse by 1) firefight
//   apl-changed           player's operatives with a changed APL {ops:[{id, apl}]}          firefight
//   carrying              player's operatives carrying a marker {ops:[id]}                  firefight
//   score-now             end of the turning point: score ops {tp, last}                    end of TP
//   kill-grade            player's kill grade {grade}                                       end of TP
//   primary-reveal        last TP: primary ops are revealed, bonus is added                 end of TP
import {
  PLAYERS, other, nextPrompt, opsOf, readyOpsOf, isInjured, effectiveApl, killGradeOf,
  requiredGambitsMissing, readyCpGains,
} from './game.js';

export function reminders(s, ctx) {
  const p = nextPrompt(s);
  const out = [];
  const add = (code, data = {}) => out.push({ code, ...data });
  const ids = (list) => list.map((o) => o.id);

  if (s.phase === 'strategy') {
    if (s.step === 'initiative') {
      // core/procedures:strategy-phase initiative tie: the player without initiative decides
      if (s.initiative) add('initiative-tie', { player: other(s.initiative) });
      if (s.rules?.initiative?.cards) for (const pl of PLAYERS) if (s.players[pl].initiativeCards.length) add('initiative-cards', { player: pl, cards: [...s.players[pl].initiativeCards] });
    }
    if (s.step === 'ready') add('ready-cp', { gains: readyCpGains(s, ctx) });
    if (s.step === 'gambit') {
      for (const pl of [p.player, other(p.player)]) {
        const req = requiredGambitsMissing(s, pl);
        if (req.length) add('required-gambit', { player: pl, gambits: req });
        add(s.players[pl].cp > 0 ? 'cp-available' : 'no-cp', { player: pl, cp: s.players[pl].cp });
        if (s.players[pl].gambitsUsed.length) add('gambit-once', { player: pl, used: [...s.players[pl].gambitsUsed] });
      }
    }
  }

  if (s.phase === 'firefight' && s.firefight.turn !== null) {
    const ff = s.firefight;
    const actor = p.player ?? ff.turn;
    const enemy = other(actor);
    if (p.kind === 'counteract-offer') add('counteract', { player: actor, ops: p.candidates });
    // core/actions:guard — an operative on guard may interrupt after an enemy operative's action
    const guards = opsOf(s, enemy).filter((o) => o.onGuard);
    if (guards.length && (p.kind === 'activation' || p.kind === 'choose-operative')) add('on-guard', { player: enemy, ops: ids(guards) });
    if (p.kind === 'choose-operative') {
      const ready = readyOpsOf(s, actor);
      if (ready.length === 1 && readyOpsOf(s, enemy).length > 0) {
        add('last-ready', { player: actor });
        // core/procedures:counteract — needs an expended operative with an Engage order that has not counteracted or
        // interrupted from guard this TP; the operative activated now may qualify too if it takes an Engage order
        add('counteract-soon', { player: actor });
      }
    }
    for (const pl of [actor, enemy]) {
      const mine = opsOf(s, pl);
      const inj = mine.filter(isInjured);
      if (inj.length) add('injured', { player: pl, ops: ids(inj) });
      const apl = mine.filter((o) => effectiveApl(o) !== o.stats.apl);
      if (apl.length) add('apl-changed', { player: pl, ops: apl.map((o) => ({ id: o.id, apl: effectiveApl(o) })) });
      const carry = mine.filter((o) => o.carrying);
      if (carry.length) add('carrying', { player: pl, ops: ids(carry) });
      add(s.players[pl].cp > 0 ? 'command-re-roll' : 'no-cp', { player: pl, cp: s.players[pl].cp });
    }
  }

  if (p.kind === 'end-turning-point') {
    add('score-now', { tp: s.tp, last: p.last });
    for (const pl of PLAYERS) {
      const g = killGradeOf(s, pl);
      if (g != null) add('kill-grade', { player: pl, grade: g });
    }
    if (p.last && s.rules?.primaryOp) add('primary-reveal');
  }
  return out;
}
