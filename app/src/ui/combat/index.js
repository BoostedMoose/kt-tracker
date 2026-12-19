// Combat assistant: public entry point for the game screen.
//
//   const outcome = await openShootAssistant({ attacker, target, others?, injured: { attacker, target }, ctx, cp: { A, B } });
//   const outcome = await openFightAssistant({ attacker, defender, injured: { attacker, defender }, ctx, cp, initiative });
//
// attacker/target/defender: engine operatives (state.operatives[id]):
//   { id, player:'A'|'B', name, stats:{apl, move, save, wounds}, wounds (current), order?,
//     weapons:[{ id, name, type:'R'|'M', profiles:[{ name, atk, hit, dmg:[n,c], wr:[tokens] }] }] }
// Shoot only, optional: others = [operative, ...] (same shape as target; any player, friendly included): the operatives
//   the players may tick as SECONDARY targets of a Blast / Torrent weapon (core/weaponRules:blast, :torrent). The
//   assistant drops the attacker, the primary target, duplicates and operatives with wounds ≤ 0. If the chosen profile
//   has Blast or Torrent and the list is not empty, a step after the primary target's context asks the rule's
//   condition (the app knows no distances / visibility) and the attacker ticks the secondaries; then one full
//   sequence is resolved per target: primary first, then the secondaries in the order the attacker picks after each
//   sequence. Blast secondaries inherit cover / Obscured / improved cover save from the primary; Torrent secondaries
//   get their own context step. Hot is rolled once, after the last sequence. Without `others` (absent or empty) the
//   flow is the single-target flow. lite: true hides Obscured and vantage controls (also for secondaries).
// Optional: cp {A,B} (also read from ctx.cp) to show CP and warn before a Command Re-roll; players {A:{name},B:{name}};
// initiative 'A'|'B' (fight: who re-rolls first); diceMode 'physical'|'virtual' (default: the setting).
//
// Resolves null when cancelled, else an outcome. The assistant never writes to the store; the caller applies:
//   ShootOutcome { kind:'shoot', weaponId, profileIndex, damage:{[opId]:n}, stunned:[opId], incapacitated:[opId],
//                  commandRerolls:{A,B}, devastatingSplash: {from, damage, distance}|null, summary:[string], log,
//                  targets:[opId], devastatingSplashes:[{from, damage, distance}] }
//     targets: every operative shot at, in the order shot (primary first; always present, length 1 without secondaries).
//     damage / stunned / incapacitated: entries for every operative affected (primary, secondaries, Hot on the user).
//     devastatingSplash: unchanged meaning, the PRIMARY target's sequence only (null if it produced none).
//     devastatingSplashes: one entry per sequence that produced splash, in the order shot, INCLUDING the primary's
//       (so with secondaries use this list and ignore devastatingSplash; [] if none). `from` is that sequence's target.
//     summary: the lines of each sequence in the order shot. log: the engine log entries of all sequences in order;
//       with more than one sequence each entry also carries `target: opId`. A Limited weapon was used ONCE.
//   FightOutcome { kind:'fight', weaponIds:{attacker, defender}, profileIndexes:{attacker, defender}, damage, stunned,
//                  incapacitated, commandRerolls:{A,B}, devastatingSplash:[{from, damage, distance}], summary, log }
// Incapacitated operatives are removed only after the whole action. damage includes Hot damage to the user. Splash damage (Devastating x (d")) is NOT in `damage`: the players decide
// which other operatives are within range, so the caller offers it separately.

import { app } from '../app.js';
import { shootAssistant } from './shoot.js';
import { fightAssistant } from './fight.js';

function diceModeOf(args) {
  if (args.diceMode === 'physical' || args.diceMode === 'virtual') return args.diceMode;
  const st = args.ctx?.store?.getState?.() ?? app.store.getState();
  return st?.settings?.diceMode === 'virtual' ? 'virtual' : 'physical';
}

export function openShootAssistant(args) {
  return shootAssistant({ ...args, diceMode: diceModeOf(args) });
}

export function openFightAssistant(args) {
  return fightAssistant({ ...args, diceMode: diceModeOf(args) });
}
