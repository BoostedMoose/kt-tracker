// Combat resolution engine: public entry point. Re-exports the Shoot and Fight resolvers and helpers.
// See combat-shoot.js (core/procedures:shoot), combat-fight.js (core/procedures:fight),
// combat-allocation.js (blocking), combat-pool.js (dice pools, re-rolls, retain), combat-hot.js (Hot).

export {
  createShoot, applyShoot, runShoot, shootOptions, optimalShootAllocation, expectedDamageByCover,
  defenceDiceCount, coverOptions, planShootSequences,
} from './combat-shoot.js';
export {
  createFight, applyFight, runFight, fightOptions, suggestFightMove, legalBlockTargets, SIDES,
} from './combat-fight.js';
export { optimalAllocation, validateAllocation, allocationDamage } from './combat-allocation.js';
export {
  CombatError, REROLL_SOURCES, retainOptions, applyRetain, suggestRetain, suggestReroll, countKinds,
} from './combat-pool.js';
export { hotDamage } from './combat-hot.js';
