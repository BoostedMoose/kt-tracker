// Combat assistant: public entry point for the game screen.
//
//   const outcome = await openShootAssistant({ attacker, target, injured: { attacker, target }, ctx, cp: { A, B } });
//   const outcome = await openFightAssistant({ attacker, defender, injured: { attacker, defender }, ctx, cp, initiative });
//
// attacker/target/defender: engine operatives (state.operatives[id]):
//   { id, player:'A'|'B', name, stats:{apl, move, save, wounds}, wounds (current), order?,
//     weapons:[{ id, name, type:'R'|'M', profiles:[{ name, atk, hit, dmg:[n,c], wr:[tokens] }] }] }
// Optional: cp {A,B} (also read from ctx.cp) to show CP and warn before a Command Re-roll; players {A:{name},B:{name}};
// initiative 'A'|'B' (fight: who re-rolls first); diceMode 'physical'|'virtual' (default: the setting).
//
// Resolves null when cancelled, else an outcome. The assistant never writes to the store; the caller applies:
//   ShootOutcome { kind:'shoot', weaponId, profileIndex, damage:{[opId]:n}, stunned:[opId], incapacitated:[opId],
//                  commandRerolls:{A,B}, devastatingSplash: {from, damage, distance}|null, summary:[string], log }
//   FightOutcome { kind:'fight', weaponIds:{attacker, defender}, profileIndexes:{attacker, defender}, damage, stunned,
//                  incapacitated, commandRerolls:{A,B}, devastatingSplash:[{from, damage, distance}], summary, log }
// damage includes Hot damage to the user. Splash damage (Devastating x (d")) is NOT in `damage`: the players decide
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
