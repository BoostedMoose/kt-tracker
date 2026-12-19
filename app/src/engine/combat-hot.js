// Hot (core/weaponRules:hot): after using the weapon roll 1D6; if the result is less than the weapon's Hit stat
// (as modified during the action, per commentary), the user suffers damage equal to the result × 2.
// Rolled only once per action, even with Blast/Torrent (oncePerAction).

/**
 * @param {number} hit effective Hit stat (x+) used in the action
 * @param {number} roll D6 result
 * @returns {{ roll: number, hit: number, damage: number }}
 */
export function hotDamage(hit, roll) {
  return { roll, hit, damage: roll < hit ? roll * 2 : 0 };
}
