// Mission rules adapter: turns a mission pack's structured data into the plain, JSON-serializable
// `rules` object stored in game state. The reducer reads only `state.rules`, never the pack itself,
// so a saved game keeps the rules it was started with even if packs are updated later.
//
// Currently understands approved-ops-2026 (procedures ao-game-sequence / ao-initiative, initiativeCards,
// rules vp-cap / battle-length, killGrade kill-grade-table, opTypes primary-op / kill-op).

const byId = (list, id) => (list || []).find((e) => e.id === id);
/** "initiativeCards:re-roll" | "pack/coll:id" → "re-roll" */
export const refId = (ref) => String(ref).split(':').pop();

/** Setup phases of a game sequence (everything before the battle is played). */
const SETUP_PHASES = new Set(['setup-battle', 'select-operatives', 'set-up-operatives']);

/** Default rules = core rules only (no mission pack): no initiative cards, no kill table. */
export function coreRules(coreCollections) {
  const seq = byId(coreCollections?.procedures, 'game-sequence');
  const tp = byId(coreCollections?.procedures, 'turning-point');
  return {
    source: 'core',
    tpCount: tp?.defaultCount ?? 4,
    sequence: (seq?.steps || []).filter((s) => SETUP_PHASES.has(s.phase)),
    initiative: { everyTp: true, cards: null },
    vpCapPerOp: null,
    primaryOp: null,
    requiredGambits: {},
    killGrade: null,
  };
}

/**
 * core/procedures:lite-rules — the official Lite Rules: core flow without a mission pack, only the six
 * basic actions, no equipment / objective set-up. `rules.actions` is the action whitelist the reducer enforces.
 */
export function liteRules(coreCollections) {
  const lite = byId(coreCollections?.procedures, 'lite-rules');
  const base = coreRules(coreCollections);
  if (!lite) return base;
  const omit = new Set(lite.omitSetupSteps || []);
  return { ...base, source: 'lite', lite: true, actions: [...(lite.actions || [])], sequence: base.sequence.filter((s) => !omit.has(s.id)) };
}

/**
 * @param {object} mission  `collections` of a mission pack (e.g. approved-ops-2026)
 * @param {object} [core]   `collections` of core (fallbacks)
 */
export function missionRulesFromPack(mission, core) {
  const base = coreRules(core);
  const seq = (mission.procedures || []).find((p) => p.replaces === 'core/procedures:game-sequence');
  const ini = byId(mission.procedures, 'ao-initiative');
  const gain = byId(ini?.steps, 'gain-card');
  const winner = byId(ini?.steps, 'determine-winner');
  const tpProc = (mission.procedures || []).find((p) => p.ref === 'core/procedures:turning-point');
  const vpCap = byId(mission.rules, 'vp-cap');
  const length = byId(mission.rules, 'battle-length');
  const primary = byId(mission.opTypes, 'primary-op');
  const killOp = byId(mission.opTypes, 'kill-op');
  const kg = byId(mission.killGrade, 'kill-grade-table');

  const requiredGambits = {};
  for (const step of tpProc?.steps || []) {
    for (const r of step.required || []) (requiredGambits[r.tp] ||= []).push(refId(r.ref));
  }
  const cards = ini
    ? Object.fromEntries((mission.initiativeCards || []).map((c) => [c.id, { ...c.effect, singleUse: c.singleUse !== false }]))
    : null;

  return {
    source: 'mission',
    tpCount: length?.turningPoints ?? tpProc?.count ?? base.tpCount,
    sequence: seq ? seq.steps.filter((s) => SETUP_PHASES.has(s.phase)) : base.sequence,
    initiative: ini
      ? {
          everyTp: !!ini.everyTp,
          cards,
          tie: winner?.tie || 'player-without-current-initiative-wins',
          cardByTp: Object.fromEntries((gain?.cardByTp || []).map((c) => [c.tp, refId(c.ref)])),
          cardExceptTps: gain?.exceptTps || [],
        }
      : base.initiative,
    vpCapPerOp: vpCap?.perOp ?? null,
    primaryOp: primary ? { bonusMax: primary.bonus?.max ?? null, options: (primary.options || []).map((o) => refId(o.ref)) } : null,
    requiredGambits,
    killGrade: kg && killOp
      ? {
          rows: kg.rows.map((r) => ({ enemyStart: r.enemyStart, thresholds: [...r.thresholds] })),
          vpPerNewGrade: byId(killOp.scoring, 'new-grade')?.vp?.each ?? 1,
          endOfBattleHigherGradeVp: byId(killOp.scoring, 'higher-grade')?.vp ?? 0,
        }
      : null,
  };
}

/** Tags for a killzone (its id + pack `tags`, e.g. close-quarters) → setup/killzone `tags`. */
export function killzoneTags(mission, killzoneId) {
  return [killzoneId, ...(byId(mission?.killzones, killzoneId)?.tags || [])];
}

/**
 * Thresholds row for the number of enemy operatives at the start, or null if the table has no such row.
 * No extrapolation (CLAUDE.md rule 1): outside the table the UI falls back to manual Kill Op scoring.
 */
export function killGradeRow(killGrade, enemyStart) {
  return killGrade?.rows.find((r) => r.enemyStart === enemyStart)?.thresholds || null;
}

/** Parts of a mission pack a game can leave out to play a simpler game. All default to on (= the full pack). */
export const GAME_OPTIONS = ['initiativeCards', 'equipment', 'ploys', 'tacOps', 'primaryOp'];
/** Which of them a rules source offers: a core game has no mission pack parts, Lite never has equipment. */
export const OPTIONS_BY_SOURCE = { mission: GAME_OPTIONS, core: ['equipment', 'ploys'], lite: ['ploys'] };

/**
 * Simplify a rules snapshot. This removes whole components only; it never changes how a kept rule works.
 * - initiativeCards off: plain core roll-off every TP (no cards gained or played)
 * - equipment off: no equipment selection/set-up steps
 * - tacOps off: no tac op selection; the tac op is no primary op choice
 * - primaryOp off: no secret primary op, no end-of-battle bonus
 * - ploys off: the kill teams' own strategy and firefight ploys are not offered (Command Re-roll stays: core rule)
 * The chosen options are kept in `rules.options` so the UI can hide what is not in play.
 * @returns a new rules object (input untouched)
 */
export function applyGameOptions(rules, options = {}) {
  const on = Object.fromEntries(GAME_OPTIONS.map((k) => [k, options[k] !== false]));
  const r = JSON.parse(JSON.stringify(rules));
  r.options = on;
  if (!on.initiativeCards) {
    r.initiative = { everyTp: true, cards: null };
    r.sequence = r.sequence.map(({ gainCard, ...s }) => s);
  }
  if (!on.equipment) r.sequence = r.sequence.filter((s) => !s.maxOptions && s.scope !== 'equipment-set-up-before-battle');
  if (!on.tacOps) {
    r.sequence = r.sequence.filter((s) => s.id !== 'select-tac-op');
    if (r.primaryOp) r.primaryOp.options = r.primaryOp.options.filter((o) => o !== 'tac-op');
  }
  if (!on.primaryOp) {
    r.primaryOp = null;
    for (const tp of Object.keys(r.requiredGambits || {})) {
      r.requiredGambits[tp] = r.requiredGambits[tp].filter((g) => g !== 'primary-op');
      if (!r.requiredGambits[tp].length) delete r.requiredGambits[tp];
    }
  }
  return r;
}
