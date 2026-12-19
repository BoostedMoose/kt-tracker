// Dice primitives for the combat engine. Pure functions, no Math.random: every roll goes through an injected
// `rng: () => number in [0, 1)`. Players may also type in physical dice; `assertDieValues` validates those.
//
// Rules implemented here (core/concepts:dice, docs/research/core-rules.md §3 "Dice"):
//   - D3 = ceil(D6 / 2)
//   - a 6 is always a critical success, a 1 always fails, whatever the stat (no general 2+ cap: OPEN_QUESTIONS C2)
//   - "Improve x+ by 1" means -1 to the number, "worsen by 1" means +1 (core-rules.md §3 Weapon stats)

/** Roll one D6 with the injected rng. */
export function rollD6(rng) {
  if (typeof rng !== 'function') throw new TypeError('rollD6: rng function required');
  const r = rng();
  if (!(r >= 0 && r < 1)) throw new RangeError(`rollD6: rng must return a number in [0,1), got ${r}`);
  return Math.floor(r * 6) + 1;
}

/** Roll n D6. */
export function rollDice(n, rng) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(rollD6(rng));
  return out;
}

/** D3 = D6 halved, rounded up (core/concepts:dice `d3`). */
export function rollD3(rng) {
  return d3FromD6(rollD6(rng));
}

export function d3FromD6(v) {
  return Math.ceil(v / 2);
}

/** True if v is an integer 1..6. */
export function isDieValue(v) {
  return Number.isInteger(v) && v >= 1 && v <= 6;
}

/** Throws if `values` is not an array of exactly `count` (if given) D6 results. */
export function assertDieValues(values, count) {
  if (!Array.isArray(values)) throw new TypeError('dice values must be an array');
  if (count != null && values.length !== count) {
    throw new RangeError(`expected ${count} dice values, got ${values.length}`);
  }
  for (const v of values) if (!isDieValue(v)) throw new RangeError(`invalid die value: ${v}`);
  return values;
}

/**
 * Classify one rolled die against an x+ stat.
 * @param {number} value 1..6
 * @param {number} threshold effective x+ (may be <2 or >6 after modifiers; no general cap, C2)
 * @param {number|null} [lethal] Lethal x+ (core/weaponRules:lethal): *successes* of x+ are crits
 * @returns {'crit'|'normal'|'fail'}
 */
export function classifyDie(value, threshold, lethal = null) {
  if (value === 1) return 'fail'; // 1 always fails
  if (value === 6) return 'crit'; // 6 always crit
  if (value < threshold) return 'fail';
  if (lethal != null && value >= lethal) return 'crit';
  return 'normal';
}

/**
 * Effective x+ stat after modifiers. No general cap (OPEN_QUESTIONS C2); natural 1s/6s are handled by classifyDie.
 * @param {number} base e.g. 4 for 4+
 * @param {{improve?: number, worsen?: number}} [mods]
 */
export function modifyStat(base, { improve = 0, worsen = 0 } = {}) {
  return base - improve + worsen;
}

/**
 * Small deterministic seeded RNG (mulberry32) for tests, demos and "roll for me" with a stored seed.
 * The UI may also pass `Math.random` from outside the engine.
 */
export function createSeededRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** rng that replays a fixed list of D6 results (handy for tests / entering dice through rng-based helpers). */
export function fixedDiceRng(values) {
  let i = 0;
  return function rng() {
    if (i >= values.length) throw new RangeError('fixedDiceRng: out of values');
    const v = values[i++];
    if (!isDieValue(v)) throw new RangeError(`fixedDiceRng: invalid die value ${v}`);
    return (v - 1) / 6 + 1e-9;
  };
}
