// Blocking: validation of a defender's allocation and an optimal (damage-minimising) allocation.
// Shooting (core/procedures:shoot resolve-defence-dice): 1 normal save blocks 1 normal; 2 normal saves block 1 crit;
//   1 crit save blocks a normal or a crit.
// Fighting (core/procedures:fight resolve-attack-dice): blocks happen one die at a time in fightMove (combat-fight.js),
//   and two normals can NOT block a crit (twoNormalsBlockCrit: false).
// Brutal (core/weaponRules:brutal): the opponent can only block with crits. Per OPEN_QUESTIONS C5 / the task brief this
//   also applies to defence dice when shooting (pack: appliesTo ["fight","shoot"]).

import { fail } from './combat-pool.js';

/**
 * Validate blocks. `attack`/`defence` are retained successes: [{id, kind:'normal'|'crit'}].
 * blocks: [{ by: [defenceId] | [defenceId, defenceId], blocks: attackId }]
 * @returns {string[]} error codes (empty = valid)
 */
export function validateAllocation(attack, defence, blocks, { brutal = false, twoNormalsBlockCrit = true } = {}) {
  const errors = [];
  if (!Array.isArray(blocks)) return ['allocation-not-array'];
  const atk = new Map(attack.filter((d) => d.kind).map((d) => [d.id, d]));
  const def = new Map(defence.filter((d) => d.kind).map((d) => [d.id, d]));
  const usedDef = new Set();
  const usedAtk = new Set();
  for (const b of blocks) {
    const by = b && Array.isArray(b.by) ? b.by : null;
    if (!by || by.length < 1 || by.length > 2) { errors.push('block-bad-shape'); continue; }
    const a = atk.get(b.blocks);
    if (!a) { errors.push('block-unknown-attack-die'); continue; }
    if (usedAtk.has(a.id)) errors.push('attack-die-blocked-twice');
    usedAtk.add(a.id);
    const ds = by.map((id) => def.get(id));
    if (ds.some((d) => !d)) { errors.push('block-unknown-defence-die'); continue; }
    for (const d of ds) {
      if (usedDef.has(d.id)) errors.push('defence-die-used-twice');
      usedDef.add(d.id);
    }
    if (by.length === 2 && by[0] === by[1]) errors.push('defence-die-used-twice');
    if (ds.length === 1) {
      const d = ds[0];
      if (brutal && d.kind !== 'crit') errors.push('brutal-crit-only');
      else if (d.kind === 'normal' && a.kind === 'crit') errors.push('normal-cannot-block-crit');
    } else {
      if (ds.some((d) => d.kind !== 'normal')) errors.push('pair-must-be-two-normals');
      else if (brutal) errors.push('brutal-crit-only');
      else if (!twoNormalsBlockCrit) errors.push('two-normals-cannot-block-crit');
      else if (a.kind !== 'crit') errors.push('pair-only-blocks-crit');
    }
  }
  return errors;
}

/** Damage of the unblocked attack successes for an allocation. */
export function allocationDamage(attack, blocks, dmg) {
  const blocked = new Set(blocks.map((b) => b.blocks));
  let normal = 0;
  let crit = 0;
  for (const d of attack) {
    if (!d.kind || blocked.has(d.id)) continue;
    if (d.kind === 'crit') crit++;
    else normal++;
  }
  return { damage: normal * dmg[0] + crit * dmg[1], unblocked: { normal, crit } };
}

/**
 * Minimum-damage allocation (exhaustive over the few meaningful counts, so it is exact):
 *   c1 = crit saves on crit hits, p = pairs of normal saves on crit hits (shooting only, not under Brutal),
 *   remaining crit saves on normal hits, remaining normal saves on normal hits (not under Brutal).
 * Ties prefer using fewer defence dice. Damage per die comes from `dmg` = [normal, crit].
 * @returns {{ blocks, damage, unblocked: {normal, crit} }}
 */
export function optimalAllocation({ attack, defence, dmg, brutal = false, twoNormalsBlockCrit = true }) {
  const aN = attack.filter((d) => d.kind === 'normal').map((d) => d.id);
  const aC = attack.filter((d) => d.kind === 'crit').map((d) => d.id);
  const dN = defence.filter((d) => d.kind === 'normal').map((d) => d.id);
  const dC = defence.filter((d) => d.kind === 'crit').map((d) => d.id);
  const normalsUsable = !brutal;
  const pairsUsable = !brutal && twoNormalsBlockCrit;
  let best = null;
  for (let c1 = 0; c1 <= Math.min(dC.length, aC.length); c1++) {
    const c2 = Math.min(dC.length - c1, aN.length);
    const maxP = pairsUsable ? Math.min(Math.floor(dN.length / 2), aC.length - c1) : 0;
    for (let p = 0; p <= maxP; p++) {
      const n1 = normalsUsable ? Math.min(dN.length - 2 * p, aN.length - c2) : 0;
      const damage = (aC.length - c1 - p) * dmg[1] + (aN.length - c2 - n1) * dmg[0];
      const used = c1 + c2 + 2 * p + n1;
      if (!best || damage < best.damage || (damage === best.damage && used < best.used)) {
        best = { damage, used, c1, c2, p, n1 };
      }
    }
  }
  const blocks = [];
  if (best) {
    let ci = 0;
    let ni = 0;
    let ac = 0;
    let an = 0;
    for (let i = 0; i < best.c1; i++) blocks.push({ by: [dC[ci++]], blocks: aC[ac++] });
    for (let i = 0; i < best.p; i++) blocks.push({ by: [dN[ni++], dN[ni++]], blocks: aC[ac++] });
    for (let i = 0; i < best.c2; i++) blocks.push({ by: [dC[ci++]], blocks: aN[an++] });
    for (let i = 0; i < best.n1; i++) blocks.push({ by: [dN[ni++]], blocks: aN[an++] });
  }
  const { damage, unblocked } = allocationDamage(attack, blocks, dmg);
  return { blocks, damage, unblocked };
}

/** Throw a CombatError if the allocation is invalid. */
export function assertAllocation(attack, defence, blocks, opts) {
  const errors = validateAllocation(attack, defence, blocks, opts);
  if (errors.length) fail(errors[0], `invalid allocation: ${errors.join(', ')}`, errors);
}
