// Game flow engine: turning points, phases, activations, counteract, CP/VP bookkeeping.
// Pure: reduce(state, action, ctx) -> new state. No DOM, no clock, no randomness (dice come in as data).
// ctx = { core }  where core = the `collections` object of app/data/packs/core.json (actions, procedures, …).
// Geometry is unknowable to the app, so positional facts ("is an enemy within control range?") are passed in
// as a `situation` object answered by the player in the UI; unknown facts are surfaced as `confirm` items.

import { killGradeRow } from './game-rules.js';

export const PLAYERS = ['A', 'B'];
export const other = (p) => (p === 'A' ? 'B' : 'A');
const clone = (x) => (typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x)));
const byId = (list, id) => (list || []).find((e) => e.id === id);
const proc = (ctx, id) => byId(ctx?.core?.procedures, id);
const procStep = (ctx, procId, stepId) => byId(proc(ctx, procId)?.steps, stepId);

export const OP_KEYS = ['crit', 'tac', 'kill'];
export const VP_CAP_PER_OP = 6; // approved-ops: max 6 VP per op (docs/research/approved-ops-2026.md)

// ---------------------------------------------------------------------------------------------
// State construction

/**
 * @param {object} p
 * @param {{A:{name:string}, B:{name:string}}} p.players
 * @param {Array<{id:string, player:'A'|'B', name:string, stats:{apl:number, move:number, save:number, wounds:number}, weapons?:Array, keywords?:string[]}>} p.operatives
 * @param {number} [p.tpCount=4]           core/procedures:turning-point defaultCount
 * @param {number} [p.startingCp=2]        core/procedures:game-sequence gain-starting-cp
 * @param {string[]} [p.killzoneTags=[]]   enables scoped actions, e.g. ['close-quarters'], ['volkus']
 * @param {'A'|'B'|null} [p.setupInitiative=null]  who had initiative during setup (tie-break for TP1)
 * @param {object} [p.rules]  from game-rules.js (missionRulesFromPack / coreRules). With rules.sequence the game
 *                            starts in the setup machine (CP start at 0 and come from the sequence's CP step);
 *                            without rules (or with skipSetup) it is a quick start straight to game/begin.
 */
export function createGame({ players, operatives, rules = null, skipSetup = false, tpCount, startingCp = 2, killzoneTags = [], setupInitiative = null, equipment = {} }) {
  const r = rules ? clone(rules) : { source: 'default', sequence: [], initiative: { everyTp: true, cards: null }, vpCapPerOp: VP_CAP_PER_OP, primaryOp: null, requiredGambits: {}, killGrade: null };
  const turningPoints = tpCount ?? r.tpCount ?? 4;
  const useSetup = !skipSetup && (r.sequence || []).length > 0;
  const ops = {};
  for (const o of operatives || []) {
    if (ops[o.id]) throw new Error(`duplicate operative id ${o.id}`);
    ops[o.id] = makeOperative(o);
  }
  const mk = (p) => ({
    name: players?.[p]?.name || '', // UI shows a localized fallback
    cp: useSetup ? 0 : startingCp,
    equipment: [...(equipment[p] || [])], // universal/faction equipment ids chosen at setup
    vp: { crit: Array(turningPoints).fill(0), tac: Array(turningPoints).fill(0), kill: Array(turningPoints).fill(0), bonus: 0 },
    primaryOp: null,
    tacOp: null,
    tacOpRevealed: false, // approved-ops tacOps reveal: first gambit use / first op action / manual
    initiativeCards: [], // approved-ops initiativeCards held (ids)
    killGradeReached: 0,
    gambitsUsed: [], // ids used this TP
    firefightPloysUsed: [], // ids used this TP (command-re-roll exempt)
  });
  return {
    schema: 1,
    rules: r,
    tpCount: turningPoints,
    tp: 0,
    phase: 'setup', // setup | strategy | firefight | ended
    step: null, // strategy: initiative|ready|gambit ; firefight: activate|counteract
    setup: useSetup ? { index: 0, done: false } : null,
    initiative: setupInitiative,
    setupInitiative,
    prevInitiative: null,
    initRoll: null, // approved-ops initiative roll-off with cards (see initiative/* actions)
    killzone: null,
    killzoneTags: [...killzoneTags],
    critOp: null,
    dropZones: { A: null, B: null },
    teams: { A: null, B: null }, // {id, name, faction, archetypes} from setup/team
    players: { A: mk('A'), B: mk('B') },
    operatives: ops,
    gambit: null, // {turn, passesInRow}
    firefight: null, // {turn, active:{opId, apSpent, actions:[]}|null, counteract:{opId, actions:[]}|null}
    result: null,
    log: [],
  };
}

/** Operative state from roster data: { id, player, name, stats:{apl,move,save,wounds}, weapons, keywords, killOpIgnore? } */
export function makeOperative(o) {
  if (!PLAYERS.includes(o.player)) throw new Error(`operative ${o.id}: player must be A|B`);
  const st = o.stats || {};
  for (const k of ['apl', 'move', 'save', 'wounds']) if (!Number.isFinite(st[k])) throw new Error(`operative ${o.id}: stats.${k} must be a number`);
  return {
    id: o.id,
    player: o.player,
    name: o.name,
    teamOpId: o.teamOpId ?? null, // id of the roster operative it came from
    stats: { apl: st.apl, move: st.move, save: st.save, wounds: st.wounds },
    weapons: clone(o.weapons || []),
    keywords: [...(o.keywords || [])],
    wounds: st.wounds,
    order: 'conceal', // core/procedures:game-sequence set-up-operatives → Conceal
    ready: true,
    incapacitated: false,
    activations: 0,
    counteractedTp: null,
    guardInterruptTp: null,
    onGuard: false,
    carrying: null,
    aplMods: [], // {value, expires:'end-of-next-activation'|'end-of-tp'|'manual', setAtActivation}
    weaponUses: {},
    killOpIgnore: !!o.killOpIgnore, // approved-ops killGrade excludeIgnoredForKillOp (team rules say which)
  };
}

/**
 * core/procedures:game-sequence set-up-operatives (alternate "third-rounded-up", initiative first):
 * players alternate setting up a third of their kill team (rounded up) until all are set up.
 * @returns [{player, count}] in order
 */
export function deploymentPlan(s) {
  const first = s.setupInitiative || s.initiative || 'A';
  const left = { A: opsOf(s, 'A').length, B: opsOf(s, 'B').length };
  const chunk = { A: Math.ceil(left.A / 3), B: Math.ceil(left.B / 3) };
  const plan = [];
  let p = first;
  while (left.A + left.B > 0) {
    if (left[p] > 0) {
      const n = Math.min(chunk[p], left[p]);
      plan.push({ player: p, count: n });
      left[p] -= n;
    }
    p = other(p);
  }
  return plan;
}

/** Current setup step definition (from rules.sequence), or null. */
export function setupStep(s) {
  return s.setup && !s.setup.done ? s.rules.sequence[s.setup.index] : null;
}

// ---------------------------------------------------------------------------------------------
// Selectors

export const opsOf = (s, p) => Object.values(s.operatives).filter((o) => o.player === p && !o.incapacitated);
export const readyOpsOf = (s, p) => opsOf(s, p).filter((o) => o.ready);

/** core/concepts:injured — current * 2 < starting wounds */
export const isInjured = (op) => !op.incapacitated && op.wounds * 2 < op.stats.wounds;
/** core/concepts:wounded */
export const isWounded = (op) => op.wounds < op.stats.wounds;

/** core/concepts:apl-limit — net change never more than ±1 */
export function effectiveApl(op) {
  const sum = op.aplMods.reduce((a, m) => a + m.value, 0);
  return op.stats.apl + Math.max(-1, Math.min(1, sum));
}

/** core/concepts:injured (−2") + core/concepts:move-minimum (never below 4") */
export function effectiveMove(op) {
  const m = op.stats.move - (isInjured(op) ? 2 : 0);
  return Math.max(Math.min(4, op.stats.move), m);
}

/** core/concepts:injured — worsen Hit of all weapons by 1 (higher number = worse) */
export const hitWorsening = (op) => (isInjured(op) ? 1 : 0);

export function whoActs(s) {
  if (s.phase === 'strategy' && s.step === 'gambit') return s.gambit.turn;
  if (s.phase === 'firefight') return s.firefight.turn;
  return null;
}

/**
 * core/procedures:counteract trigger: all own operatives expended, opponent still has ready operatives.
 * Returns eligible operatives (expended, Engage order, not counteracted this TP, not interrupted from Guard this TP).
 */
export function counteractCandidates(s, p) {
  if (readyOpsOf(s, p).length > 0) return [];
  if (readyOpsOf(s, other(p)).length === 0) return [];
  return opsOf(s, p).filter((o) => !o.ready && o.order === 'engage' && o.counteractedTp !== s.tp && o.guardInterruptTp !== s.tp);
}

/** Which kind of turn the player on turn has: 'activate' | 'counteract' | 'pass-only' | 'none' */
export function turnKind(s) {
  if (s.phase !== 'firefight' || s.firefight.active || s.firefight.counteract) return 'none';
  const p = s.firefight.turn;
  if (readyOpsOf(s, p).length) return 'activate';
  if (readyOpsOf(s, other(p)).length) return counteractCandidates(s, p).length ? 'counteract' : 'pass-only';
  return 'none';
}

// weapons come as ktpack weapons ({profiles:[{wr}]}) or flat ({wr}); a Silent profile allows Shoot under Conceal
const weaponTokens = (w) => [...(w.wr || []), ...(w.profiles || []).flatMap((p) => p.wr || [])];
const hasSilentWeapon = (op) => op.weapons.some((w) => weaponTokens(w).some((t) => String(t).split(':')[0] === 'silent'));

/** How often a player's operatives performed an action: { tp: this turning point, battle: whole battle }. */
export function actionUses(s, player, actionId) {
  const mine = s.log.filter((x) => x.type === 'action' && x.actionId === actionId && s.operatives[x.opId]?.player === player);
  return { tp: mine.filter((x) => x.tp === s.tp).length, battle: mine.length };
}

/** approved-ops tacOps reveal first-action: performing an action of the own tac op reveals it. */
function revealTacOpByAction(s, op, a) {
  const pl = s.players[op.player];
  const def = (a.extraActions || []).find((x) => x.id === a.actionId);
  if (def?.op && pl.tacOp && !pl.tacOpRevealed && def.op === `tacOps:${pl.tacOp}`) {
    pl.tacOpRevealed = true;
    log(s, 'tac-op-revealed', { player: op.player, tacOp: pl.tacOp });
  }
}

/**
 * Evaluate every action the given operative could take now.
 * @param situation  answers to positional questions, keys = condition codes from core/actions (e.g. 'in-enemy-control-range').
 *                   Missing keys are returned in `confirm` (the UI asks the player).
 * @returns Array<{id, ap, allowed:boolean, reasons:string[], confirm:string[]}>
 */
export function availableActions(s, ctx, opId, situation = {}, { counteract = false, extraActions = [] } = {}) {
  const op = s.operatives[opId];
  if (!op) throw new Error(`unknown operative ${opId}`);
  const run = counteract ? s.firefight?.counteract : s.firefight?.active;
  const list = [...(ctx.core.actions || []), ...extraActions];
  // An action that is 'treatedAs' another (Guard = Shoot, Hatchway Fight = Fight, …) counts as that action too.
  const done = new Set();
  for (const r of run?.actions || []) {
    done.add(r.id);
    const as = byId(list, r.id)?.treatedAs;
    if (as) done.add(as);
  }
  const apLeft = counteract ? Infinity : effectiveApl(op) - (run?.apSpent || 0);
  const out = [];
  for (const a of list) {
    if (a.retired) continue;
    // core/procedures:lite-rules action list; an operative's own datacard actions (type 'unique') are not core actions
    if (s.rules?.actions && a.type !== 'unique' && !s.rules.actions.includes(a.id)) continue;
    if (a.scope && !a.scope.some((t) => s.killzoneTags.includes(t))) continue;
    if (a.equipment && !s.players[op.player].equipment.includes(a.equipment)) continue;
    const reasons = [];
    const confirm = [];
    const ap = a.ap ?? 1;
    // approved-ops actions: tpMin (e.g. 2 = not in the first turning point)
    if (a.tpMin && s.tp < a.tpMin) reasons.push(`not-before-tp:${a.tpMin}`);
    // core/concepts:action-restriction — same action once per activation (counteract is not an activation)
    if (!counteract && (done.has(a.id) || (a.treatedAs && done.has(a.treatedAs)))) reasons.push('already-performed');
    for (const ex of a.exclusiveWith || []) if (done.has(ex)) reasons.push(`exclusive-with:${ex}`);
    // exclusiveWithIfReduced (core/actions:breach): a cost-reduced action excludes the listed ones, both ways
    const fullCostOnly = (a.exclusiveWithIfReduced || []).some((x) => done.has(x));
    for (const r of run?.actions || []) {
      const def = byId(list, r.id);
      if (def?.exclusiveWithIfReduced?.includes(a.id) && r.ap < (def.ap ?? 1)) reasons.push(`exclusive-with:${r.id}`);
    }
    // order-based restrictions (core/orders:conceal)
    const fb = a.forbiddenIf || [];
    for (const cond of fb) {
      if (cond === 'order-conceal') {
        if (op.order === 'conceal' && !(a.exceptions?.['order-conceal'] === 'weapon-rule-silent' && hasSilentWeapon(op))) reasons.push('order-conceal');
        continue;
      }
      if (cond === 'carrying-marker') { if (op.carrying) reasons.push(cond); continue; }
      if (situation[cond] === true) {
        const exc = a.exceptions?.[cond];
        if (!(exc && situation[exc] === true)) reasons.push(cond);
      } else if (situation[cond] === undefined) confirm.push(`not:${cond}`);
    }
    for (const cond of a.requiresIf || []) {
      if (cond === 'carrying-marker') { if (!op.carrying) reasons.push(`requires:${cond}`); continue; }
      if (situation[cond] === false) reasons.push(`requires:${cond}`);
      else if (situation[cond] === undefined) confirm.push(cond);
    }
    // mission action limits (approved-ops actions limit {perTp|perBattle, scope:'player'}), counted from the log
    if (a.limit) {
      const used = actionUses(s, op.player, a.id);
      if (a.limit.perTp != null && used.tp >= a.limit.perTp) reasons.push('limit-per-tp');
      if (a.limit.perBattle != null && used.battle >= a.limit.perBattle) reasons.push('limit-per-battle');
    }
    if (counteract) {
      // core/procedures:counteract — action of at most maxBaseCost AP, free, not an excluded action (Guard)
      const ca = proc(ctx, 'counteract')?.action || { maxBaseCost: 1, excluded: ['guard'] };
      // a cost reduction counts: an action reduced to maxBaseCost may be used (the player confirms the reducer)
      const least = a.reducedBy1For ? Math.max(a.minAp ?? 1, ap - 1) : ap;
      if (least > ca.maxBaseCost) reasons.push('counteract-ap');
      if ((ca.excluded || []).includes(a.id)) reasons.push('counteract-excluded');
    } else if ((a.reducedBy1For && !fullCostOnly ? Math.max(a.minAp ?? 1, ap - 1) : ap) > apLeft) reasons.push('not-enough-ap');
    const entry = { id: a.id, ap: counteract ? 0 : ap, allowed: reasons.length === 0, reasons, confirm };
    if (fullCostOnly) entry.fullCostOnly = true;
    if (counteract && entry.allowed && ap > (proc(ctx, 'counteract')?.action?.maxBaseCost ?? 1)) entry.needsReduction = a.reducedBy1For;
    // cost can be reduced (e.g. breach-marker on the datacard) — player confirms; reducer checks the real AP spent
    if (a.reducedBy1For && !fullCostOnly && !counteract) { entry.reducedAp = Math.max(a.minAp ?? 1, ap - 1); entry.reducedBy = a.reducedBy1For; }
    out.push(entry);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// VP

/** VP from one op, capped (approved-ops rules:vp-cap perOp). cap null/undefined → uncapped. */
export function opTotal(player, op, cap = VP_CAP_PER_OP) {
  const sum = player.vp[op].reduce((a, b) => a + b, 0);
  return cap == null ? sum : Math.min(cap, sum);
}
/** approved-ops opTypes:primary-op bonus — ceil(capped op VP / 2). Only once primary ops are revealed (end). */
export function primaryBonus(player, cap = VP_CAP_PER_OP) {
  return player.primaryOp ? Math.ceil(opTotal(player, player.primaryOp, cap) / 2) : 0;
}
export function totalVp(player, { includeBonus = true, cap = VP_CAP_PER_OP } = {}) {
  return OP_KEYS.reduce((a, k) => a + opTotal(player, k, cap), 0) + (includeBonus ? primaryBonus(player, cap) : 0);
}
/** State-aware variants using the game's own rules. */
export const capOf = (s) => s.rules?.vpCapPerOp ?? null;
export const scoreOf = (s, p, opts = {}) => totalVp(s.players[p], { cap: capOf(s), ...opts });

/** Kill grade the given player has inflicted on the opponent (approved-ops killGrade). null = no table row. */
export function killGradeOf(s, p) {
  if (!s.rules?.killGrade) return null;
  const enemy = Object.values(s.operatives).filter((o) => o.player === other(p) && !o.killOpIgnore);
  const row = killGradeRow(s.rules.killGrade, enemy.length);
  if (!row) return null;
  return killGrade(row, enemy.filter((o) => o.incapacitated).length);
}

/**
 * Kill grade lookup. `thresholds` = cumulative incapacitated counts needed for grades 1..5
 * for the opponent's starting operative count (from the mission pack's kill grade table).
 */
export function killGrade(thresholds, incapacitatedCount) {
  let g = 0;
  thresholds.forEach((t, i) => { if (incapacitatedCount >= t) g = i + 1; });
  return g;
}

// ---------------------------------------------------------------------------------------------
// Reducer

const fail = (msg) => { throw new Error(msg); };
const log = (s, type, data = {}) => {
  const entry = { tp: s.tp, phase: s.phase, type };
  for (const [k, v] of Object.entries(data)) if (v !== undefined) entry[k] = v; // keep JSON round-trip exact
  s.log.push(entry);
};

function startTurningPoint(s) {
  s.tp += 1;
  s.phase = 'strategy';
  s.step = 'initiative';
  s.prevInitiative = s.initiative;
  s.gambit = null;
  s.firefight = null;
  for (const p of PLAYERS) { s.players[p].gambitsUsed = []; s.players[p].firefightPloysUsed = []; }
  // Guard ends when the next turning point starts (core/actions:guard endsWhen next-tp-starts)
  for (const o of Object.values(s.operatives)) o.onGuard = false;
  log(s, 'tp-start');
}

function expireAplMods(op, when) {
  op.aplMods = op.aplMods.filter((m) => {
    if (when === 'activation-end' && m.expires === 'end-of-next-activation') return m.setAtActivation >= op.activations; // set during this activation → survives to the next one
    if (when === 'tp-end' && m.expires === 'end-of-tp') return false;
    return true;
  });
}

function advanceFirefight(s) {
  const ff = s.firefight;
  const anyReady = PLAYERS.some((p) => readyOpsOf(s, p).length > 0);
  if (!anyReady) {
    s.step = null;
    ff.turn = null;
    log(s, 'firefight-end');
    return;
  }
  ff.turn = other(ff.turn);
  settleTurn(s);
}

// A player who has neither ready operatives nor a counteract candidate has no choice to make:
// alternation passes straight back (core/procedures:counteract trigger). Not a silent decision.
function settleTurn(s) {
  const ff = s.firefight;
  if (turnKind(s) === 'pass-only') {
    log(s, 'turn-skipped', { player: ff.turn });
    ff.turn = other(ff.turn);
  }
  s.step = turnKind(s) === 'activate' ? 'activate' : 'counteract';
}

/** Add VP to an op in a TP, respecting the per-op cap. Returns VP actually added. */
function addVp(s, p, op, vp, tp = s.tp, reason = null) {
  const pl = s.players[p];
  const cap = capOf(s);
  const before = opTotal(pl, op, null);
  const room = cap == null ? vp : Math.max(0, Math.min(vp, cap - before));
  pl.vp[op][tp - 1] += room;
  log(s, 'vp', { player: p, op, vp: room, requested: vp, capped: room < vp, reason });
  return room;
}

/** approved-ops opTypes:kill-op new-grade — on-event: +VP for every new kill grade reached. */
function updateKillGrade(s, scorer) {
  const g = killGradeOf(s, scorer);
  if (g == null || s.tp < 1) return;
  const pl = s.players[scorer];
  if (g > pl.killGradeReached) {
    const gained = g - pl.killGradeReached;
    pl.killGradeReached = g;
    log(s, 'kill-grade', { player: scorer, grade: g });
    addVp(s, scorer, 'kill', gained * s.rules.killGrade.vpPerNewGrade, s.tp, 'kill-grade');
  }
}

/**
 * What the click-through UI should ask next. Pure; derived only from state.
 * @returns {{kind:string, player?:'A'|'B'|null, step?:object, [k:string]:any}}
 */
/** CP each player gains in the Ready step of the current TP (core/procedures:strategy-phase, step ready). */
export function readyCpGains(s, ctx) {
  const cpRule = procStep(ctx, 'strategy-phase', 'ready')?.cp || { firstTp: { all: 1 }, laterTps: { initiative: 1, other: 2 } };
  const out = {};
  for (const p of PLAYERS) out[p] = s.tp === 1 ? cpRule.firstTp.all : p === s.initiative ? cpRule.laterTps.initiative : cpRule.laterTps.other;
  return out;
}

export function nextPrompt(s) {
  if (s.phase === 'ended') return { kind: 'game-over', result: s.result };
  if (s.phase === 'setup') {
    const st = setupStep(s);
    return st ? { kind: 'setup-step', step: st, index: s.setup.index, total: s.rules.sequence.length } : { kind: 'begin-battle' };
  }
  if (s.phase === 'strategy') {
    if (s.step === 'initiative') {
      if (!s.rules.initiative?.cards) return { kind: 'initiative-roll-off', currentInitiative: s.initiative };
      if (!s.initRoll) return { kind: 'initiative-roll' };
      if (!s.initRoll.decided) {
        const turn = s.initRoll.cardPhase ? s.initRoll.turn : initiativeStanding(s).loser;
        return { kind: 'initiative-cards', player: turn, canAdjust: !s.initRoll.cardPhase, standing: initiativeStanding(s), results: s.initRoll.results };
      }
      return { kind: 'initiative-decide', player: initiativeStanding(s).winner };
    }
    if (s.step === 'ready') return { kind: 'ready' };
    if (s.step === 'gambit') return { kind: 'gambit', player: s.gambit.turn, required: requiredGambitsMissing(s, s.gambit.turn) };
  }
  if (s.phase === 'firefight') {
    const ff = s.firefight;
    if (ff.active) return { kind: 'activation', player: s.operatives[ff.active.opId].player, opId: ff.active.opId, apLeft: effectiveApl(s.operatives[ff.active.opId]) - ff.active.apSpent };
    if (ff.counteract) return { kind: 'counteract-action', player: s.operatives[ff.counteract.opId].player, opId: ff.counteract.opId, done: ff.counteract.actions.length > 0 };
    if (ff.turn === null) return { kind: 'end-turning-point', last: s.tp >= s.tpCount };
    const k = turnKind(s);
    if (k === 'activate') return { kind: 'choose-operative', player: ff.turn, ready: readyOpsOf(s, ff.turn).map((o) => o.id) };
    if (k === 'counteract') return { kind: 'counteract-offer', player: ff.turn, candidates: counteractCandidates(s, ff.turn).map((o) => o.id) };
  }
  return { kind: 'none' };
}

/** approved-ops procedures:ao-turning-point gambit required[] — e.g. primary-op in TP1 */
export function requiredGambitsMissing(s, p) {
  return (s.rules?.requiredGambits?.[s.tp] || []).filter((g) => !s.players[p].gambitsUsed.includes(g));
}

/** approved-ops procedures:ao-initiative — who is currently losing the roll-off (ties: current initiative holder). */
export function initiativeStanding(s) {
  const r = s.initRoll?.results;
  if (!r) return null;
  if (r.A > r.B) return { winner: 'A', loser: 'B', tie: false };
  if (r.B > r.A) return { winner: 'B', loser: 'A', tie: false };
  // determine-winner tie: player-without-current-initiative-wins; TP1 current = setup initiative
  const holder = s.initiative;
  if (!holder) return { winner: null, loser: null, tie: true };
  return { winner: other(holder), loser: holder, tie: true };
}

/**
 * @param {object} state
 * @param {{type:string, [k:string]:any}} action
 * @param {{core:object}} ctx
 */
export function reduce(state, action, ctx) {
  const s = clone(state);
  const a = action;
  switch (a.type) {
    // --- turning point flow -------------------------------------------------------------
    // --- setup sequence (rules.sequence: core/procedures:game-sequence or a mission replacement) ---
    case 'setup/team': {
      // select-kill-teams: team metadata only (the roster lives on-device, D5)
      setupStep(s) || fail('not in setup');
      if (!PLAYERS.includes(a.player)) fail('player must be A|B');
      const tm = a.team || fail('team required');
      s.teams[a.player] = { id: tm.id, name: tm.name, faction: tm.faction ?? null, archetypes: [...(tm.archetypes || [])] };
      if (a.name !== undefined) s.players[a.player].name = a.name;
      log(s, 'team', { player: a.player, team: tm.id });
      return s;
    }
    case 'setup/operatives': {
      // select-operatives (secret, revealed simultaneously): replaces that player's operatives
      setupStep(s) || fail('not in setup');
      if (!PLAYERS.includes(a.player)) fail('player must be A|B');
      for (const id of Object.keys(s.operatives)) if (s.operatives[id].player === a.player) delete s.operatives[id];
      for (const o of a.operatives || []) {
        if (s.operatives[o.id]) fail(`duplicate operative id ${o.id}`);
        s.operatives[o.id] = makeOperative({ ...o, player: a.player });
      }
      log(s, 'operatives', { player: a.player, count: (a.operatives || []).length, secret: true });
      return s;
    }
    case 'setup/killzone': {
      setupStep(s) || fail('not in setup');
      s.killzone = a.killzoneId;
      s.killzoneMap = a.map ?? null;
      // the killzone id is itself a tag; extra tags (e.g. close-quarters) come from the killzone data
      s.killzoneTags = [...new Set([a.killzoneId, ...(a.tags || [])])];
      log(s, 'killzone', { killzone: a.killzoneId, map: a.map });
      return s;
    }
    case 'setup/crit-op': {
      setupStep(s) || fail('not in setup');
      s.critOp = a.critOpId;
      log(s, 'crit-op', { critOp: a.critOpId });
      return s;
    }
    case 'setup/initiative': {
      const st = setupStep(s);
      if (!st?.rollOff) fail('not in the set-up initiative step');
      if (!PLAYERS.includes(a.player)) fail('player must be A|B');
      // the roll-off winner decides; the UI reports the decision (core/concepts:roll-off; ties re-roll)
      s.initiative = a.player;
      s.setupInitiative = a.player;
      log(s, 'setup-initiative', { player: a.player });
      return s;
    }
    case 'setup/drop-zone': {
      setupStep(s) || fail('not in setup');
      if (!PLAYERS.includes(a.player)) fail('player must be A|B');
      s.dropZones[a.player] = a.zone;
      if (a.otherZone !== undefined) s.dropZones[other(a.player)] = a.otherZone;
      log(s, 'drop-zone', { player: a.player, zone: a.zone });
      return s;
    }
    case 'setup/equipment': {
      const st = setupStep(s);
      if (!st?.maxOptions) fail('not in the equipment step');
      const list = a.equipment || [];
      if (list.length > st.maxOptions) fail(`at most ${st.maxOptions} equipment options`);
      if (st.maxPerOption === 1 && new Set(list).size !== list.length) fail('each equipment option at most once');
      s.players[a.player].equipment = [...list];
      log(s, 'equipment', { player: a.player, secret: !!st.secret });
      return s;
    }
    case 'setup/tac-op': {
      setupStep(s) || fail('not in setup');
      s.players[a.player].tacOp = a.tacOpId;
      log(s, 'tac-op', { player: a.player, secret: true });
      return s;
    }
    case 'setup/next': {
      // completes the current setup step: checks what the step needs, applies its automatic effects
      const st = setupStep(s) || fail('not in setup');
      if (st.rollOff && !s.setupInitiative) fail('initiative must be decided first');
      if (st.id === 'select-kill-teams' && PLAYERS.some((p) => !s.teams[p])) fail('both players must select a kill team');
      if (st.id === 'select-operatives' && PLAYERS.some((p) => opsOf(s, p).length === 0)) fail('both players must select operatives');
      if (st.id === 'determine-crit-op' && !s.critOp) fail('crit op must be determined first');
      if (st.id === 'select-tac-op' && PLAYERS.some((p) => !s.players[p].tacOp)) fail('both players must select a tac op');
      if (st.choose === 'drop-zone' && PLAYERS.some((p) => s.dropZones[p] == null)) fail('drop zones must be selected first');
      if (st.cp) for (const p of PLAYERS) { s.players[p].cp += st.cp; log(s, 'cp-gain', { player: p, amount: st.cp }); }
      if (st.gainCard) {
        // approved-ops: select-drop-zone → the player without initiative gains the Re-roll card
        const to = st.gainCard.to === 'player-without-initiative' ? other(s.setupInitiative) : s.setupInitiative;
        const card = st.gainCard.ref.split(':').pop();
        s.players[to].initiativeCards.push(card);
        log(s, 'initiative-card-gained', { player: to, card });
      }
      log(s, 'setup-step', { step: st.id });
      s.setup.index += 1;
      if (s.setup.index >= s.rules.sequence.length) s.setup.done = true;
      return s;
    }

    // --- turning point flow -------------------------------------------------------------
    case 'game/begin': {
      if (s.phase !== 'setup') fail('game already started');
      if (s.setup && !s.setup.done) fail('setup not finished');
      startTurningPoint(s);
      return s;
    }
    case 'initiative/roll': {
      // approved-ops procedures:ao-initiative roll — each player rolls 1D6; ties are NOT re-rolled
      if (s.phase !== 'strategy' || s.step !== 'initiative') fail('not in initiative step');
      if (!s.rules.initiative?.cards) fail('this mission has no initiative cards; use initiative/set');
      if (s.initRoll) fail('already rolled');
      const { A, B } = a.rolls || {};
      if (![A, B].every((v) => Number.isInteger(v) && v >= 1 && v <= 6)) fail('rolls must be D6 results');
      s.initRoll = { results: { A, B }, rolls: { A, B }, cardPhase: false, turn: null, passesInRow: 0, decided: false };
      log(s, 'initiative-roll', { A, B });
      return s;
    }
    case 'initiative/adjust': {
      // ao-initiative team-rules step: kill team rules that change the roll-off, used BEFORE any card
      const r = s.initRoll || fail('roll first');
      if (r.cardPhase) fail('team rules are used before initiative cards');
      if (!Number.isInteger(a.result)) fail('result must be an integer');
      r.results[a.player] = a.result;
      log(s, 'initiative-adjust', { player: a.player, result: a.result, reason: a.reason ?? null });
      return s;
    }
    case 'initiative/card': {
      // ao-initiative play-cards — alternate starting with the roll-off loser; one card per turn; own result only
      const r = s.initRoll || fail('roll first');
      if (r.decided) fail('initiative already decided');
      if (!r.cardPhase) { r.cardPhase = true; r.turn = initiativeStanding(s).loser ?? fail('tie with no current initiative holder'); }
      if (a.player !== r.turn) fail(`it is ${r.turn}'s turn`);
      const pl = s.players[a.player];
      const idx = pl.initiativeCards.indexOf(a.cardId);
      if (idx < 0) fail('player does not hold this card');
      const eff = s.rules.initiative.cards[a.cardId] || fail('unknown card');
      if (eff.reRollOwnDie) {
        if (!(Number.isInteger(a.roll) && a.roll >= 1 && a.roll <= 6)) fail('re-roll needs the new D6 result');
        r.results[a.player] = a.roll; // replacesModificationsSoFar
      } else if (eff.modifyOwnResult) {
        if (Math.abs(a.delta) !== eff.modifyOwnResult) fail(`delta must be ±${eff.modifyOwnResult}`);
        r.results[a.player] += a.delta; // mayExceedRange
      }
      if (eff.singleUse) pl.initiativeCards.splice(idx, 1); // C1: single use is assumed (unverified)
      r.passesInRow = 0;
      r.turn = other(a.player);
      log(s, 'initiative-card', { player: a.player, card: a.cardId, delta: a.delta, roll: a.roll });
      return s;
    }
    case 'initiative/pass': {
      const r = s.initRoll || fail('roll first');
      if (r.decided) fail('initiative already decided');
      if (!r.cardPhase) { r.cardPhase = true; r.turn = initiativeStanding(s).loser ?? fail('tie with no current initiative holder'); }
      if (a.player !== r.turn) fail(`it is ${r.turn}'s turn`);
      r.passesInRow += 1;
      r.turn = other(a.player);
      if (r.passesInRow >= 2) r.decided = true; // endsWhen both-pass-in-succession
      log(s, 'initiative-pass', { player: a.player });
      return s;
    }
    case 'initiative/card-spent': {
      // a card played at the table (roll-off not tracked): it only leaves the player's hand
      if (s.phase !== 'strategy' || s.step !== 'initiative') fail('not in initiative step');
      if (s.initRoll) fail('the roll-off is tracked: use initiative/card');
      const hand = s.players[a.player]?.initiativeCards || fail('player must be A|B');
      const idx = hand.indexOf(a.cardId);
      if (idx < 0) fail('player does not hold this card');
      hand.splice(idx, 1);
      log(s, 'initiative-card', { player: a.player, card: a.cardId, untracked: true });
      return s;
    }
    case 'initiative/set': {
      // The roll-off winner DECIDES who has initiative; a.player = the player who gets it.
      if (s.phase !== 'strategy' || s.step !== 'initiative') fail('not in initiative step');
      if (!PLAYERS.includes(a.player)) fail('player must be A|B');
      let rollWinner = null;
      if (s.rules.initiative?.cards) {
        // a.rollWinner: the roll-off (dice and cards) was played at the table and only its winner is recorded
        const untracked = !s.initRoll && PLAYERS.includes(a.rollWinner);
        if (!untracked && !s.initRoll?.decided) fail('initiative cards phase not finished');
        const st = untracked ? { winner: a.rollWinner, loser: other(a.rollWinner) } : initiativeStanding(s);
        if (!st.winner) fail('tie with no current initiative holder');
        rollWinner = st.winner;
        // ao-initiative gain-card: the roll-off LOSER gains the card for this TP (not in excepted TPs)
        const ini = s.rules.initiative;
        const card = ini.cardByTp?.[s.tp];
        if (card && !(ini.cardExceptTps || []).includes(s.tp)) {
          s.players[st.loser].initiativeCards.push(card);
          log(s, 'initiative-card-gained', { player: st.loser, card });
        }
        s.initRoll = null;
      }
      s.initiative = a.player;
      s.step = 'ready';
      log(s, 'initiative', { player: a.player, decidedBy: rollWinner ?? a.decidedBy ?? null });
      return s;
    }
    case 'strategy/ready': {
      // core/procedures:strategy-phase ready — CP: TP1 all +1; later: initiative +1, other +2. Ready all.
      if (s.phase !== 'strategy' || s.step !== 'ready') fail('not in ready step');
      const gains = readyCpGains(s, ctx);
      for (const p of PLAYERS) {
        const gain = gains[p];
        s.players[p].cp += gain;
        log(s, 'cp-gain', { player: p, amount: gain });
      }
      for (const o of Object.values(s.operatives)) if (!o.incapacitated) o.ready = true;
      s.step = 'gambit';
      s.gambit = { turn: s.initiative, passesInRow: 0 };
      return s;
    }
    case 'gambit/use': {
      // core/procedures:strategy-phase gambit — alternate, each gambit once per TP
      if (s.step !== 'gambit') fail('not in gambit step');
      if (a.player !== s.gambit.turn) fail(`it is ${s.gambit.turn}'s turn`);
      const pl = s.players[a.player];
      if (pl.gambitsUsed.includes(a.gambitId)) fail('gambit already used this turning point');
      const cost = a.cp ?? 0;
      if (cost > pl.cp) fail('not enough CP');
      if (a.gambitId === 'primary-op') {
        // approved-ops opTypes:primary-op — secret choice of crit/kill/tac op
        const opt = { 'crit-op': 'crit', 'kill-op': 'kill', 'tac-op': 'tac', crit: 'crit', kill: 'kill', tac: 'tac' }[a.op];
        if (!opt) fail('primary op must be crit|kill|tac');
        if (s.rules.primaryOp?.options && !s.rules.primaryOp.options.includes(`${opt}-op`)) fail('this op is not a primary op choice in this game');
        pl.primaryOp = opt;
      }
      if (a.gambitId === 'tac-op') {
        // approved-ops tacOps reveal first-gambit-use / gambit: the tac op's STRATEGIC GAMBIT reveals it
        if (!pl.tacOp) fail('no tac op selected');
        if (!pl.tacOpRevealed) { pl.tacOpRevealed = true; log(s, 'tac-op-revealed', { player: a.player, tacOp: pl.tacOp }); }
      }
      pl.cp -= cost;
      pl.gambitsUsed.push(a.gambitId);
      s.gambit.passesInRow = 0;
      s.gambit.turn = other(a.player);
      log(s, 'gambit', { player: a.player, gambitId: a.gambitId, cp: cost });
      return s;
    }
    case 'gambit/pass': {
      if (s.step !== 'gambit') fail('not in gambit step');
      if (a.player !== s.gambit.turn) fail(`it is ${s.gambit.turn}'s turn`);
      const missing = requiredGambitsMissing(s, a.player);
      if (missing.length) fail(`required gambit first: ${missing.join(', ')}`);
      s.gambit.passesInRow += 1;
      log(s, 'gambit-pass', { player: a.player });
      if (s.gambit.passesInRow >= 2) {
        s.phase = 'firefight';
        s.gambit = null;
        s.firefight = { turn: s.initiative, active: null, counteract: null };
        settleTurn(s);
        log(s, 'firefight-start');
      } else s.gambit.turn = other(a.player);
      return s;
    }

    // --- activation ---------------------------------------------------------------------
    case 'activation/start': {
      const ff = s.firefight;
      if (s.phase !== 'firefight' || ff.active || ff.counteract) fail('cannot activate now');
      const op = s.operatives[a.opId] || fail('unknown operative');
      if (op.player !== ff.turn) fail(`it is ${ff.turn}'s turn`);
      if (!op.ready || op.incapacitated) fail('operative is not ready');
      if (!['engage', 'conceal'].includes(a.order)) fail('order must be engage|conceal');
      op.order = a.order; // core/procedures:activation determine-order
      if (op.onGuard && a.order === 'conceal') op.onGuard = false; // Guard ends if order changed
      op.activations += 1;
      ff.active = { opId: op.id, apSpent: 0, actions: [] };
      log(s, 'activation-start', { opId: op.id, order: a.order });
      return s;
    }
    case 'activation/action': {
      const ff = s.firefight;
      const run = ff?.active || fail('no active operative');
      const op = s.operatives[run.opId];
      const opts = availableActions(state, ctx, run.opId, a.situation || {}, { extraActions: a.extraActions || [] });
      const opt = opts.find((o) => o.id === a.actionId);
      if (!a.custom) {
        if (!opt) fail(`unknown action ${a.actionId}`);
        if (!opt.allowed) fail(`action not allowed: ${opt.reasons.join(', ')}`);
      }
      const ap = a.free ? 0 : a.ap ?? opt?.ap ?? 1;
      if (!a.free && run.apSpent + ap > effectiveApl(op)) fail('not enough AP');
      if (opt?.fullCostOnly && ap < opt.ap) fail('cost reduction not allowed after this activation\'s earlier actions');
      run.apSpent += ap;
      run.actions.push({ id: a.actionId, ap, free: !!a.free, meta: a.meta || null });
      if (a.actionId === 'guard') op.onGuard = true;
      else if (op.onGuard) op.onGuard = false; // Guard ends when it performs any action
      log(s, 'action', { opId: op.id, actionId: a.actionId, ap, free: !!a.free });
      revealTacOpByAction(s, op, a);
      return s;
    }
    case 'activation/end': {
      const ff = s.firefight;
      const run = ff?.active || fail('no active operative');
      const op = s.operatives[run.opId];
      op.ready = false; // core/procedures:activation expended
      expireAplMods(op, 'activation-end');
      ff.active = null;
      log(s, 'activation-end', { opId: op.id, apSpent: run.apSpent });
      advanceFirefight(s);
      return s;
    }

    // --- counteract ---------------------------------------------------------------------
    case 'counteract/start': {
      const ff = s.firefight;
      if (s.phase !== 'firefight' || ff.active || ff.counteract) fail('cannot counteract now');
      const cands = counteractCandidates(s, ff.turn);
      if (!cands.some((o) => o.id === a.opId)) fail('operative cannot counteract');
      // the once-per-TP limit is spent when the operative actually performs its action (counteract/action)
      ff.counteract = { opId: a.opId, actions: [] };
      log(s, 'counteract-start', { opId: a.opId });
      return s;
    }
    case 'counteract/action': {
      const ff = s.firefight;
      const run = ff?.counteract || fail('no counteract in progress');
      if (run.actions.length >= 1) fail('counteract allows one action');
      const opts = availableActions(state, ctx, run.opId, a.situation || {}, { counteract: true, extraActions: a.extraActions || [] });
      const opt = opts.find((o) => o.id === a.actionId);
      if (!a.custom) {
        if (!opt) fail(`unknown action ${a.actionId}`);
        if (!opt.allowed) fail(`action not allowed: ${opt.reasons.join(', ')}`);
      }
      if (opt?.needsReduction && !a.reduced) fail('action only allowed as a counteract with its cost reduction');
      run.actions.push({ id: a.actionId, ap: 0, free: true, maxMove: 2, meta: a.meta || null });
      const op = s.operatives[run.opId];
      op.counteractedTp = s.tp; // core/procedures:counteract — once per turning point per operative
      if (op.onGuard) op.onGuard = false; // counteracting ends guard
      log(s, 'action', { opId: run.opId, actionId: a.actionId, counteract: true });
      revealTacOpByAction(s, op, a);
      return s;
    }
    case 'counteract/end': {
      const ff = s.firefight;
      if (!ff?.counteract) fail('no counteract in progress');
      log(s, 'counteract-end', { opId: ff.counteract.opId });
      ff.counteract = null;
      advanceFirefight(s);
      return s;
    }
    case 'counteract/pass': {
      const ff = s.firefight;
      if (s.phase !== 'firefight' || ff.active || ff.counteract) fail('cannot pass now');
      if (readyOpsOf(s, ff.turn).length) fail('player has ready operatives and must activate');
      log(s, 'counteract-pass', { player: ff.turn });
      advanceFirefight(s);
      return s;
    }
    case 'tp/end': {
      if (s.phase !== 'firefight' || s.firefight.turn !== null) fail('firefight phase not finished');
      for (const o of Object.values(s.operatives)) expireAplMods(o, 'tp-end');
      log(s, 'tp-end');
      if (s.tp >= s.tpCount) {
        // approved-ops opTypes:kill-op higher-grade — end of battle: +VP if your kill grade is higher
        const kg = s.rules.killGrade;
        if (kg?.endOfBattleHigherGradeVp) {
          const g = { A: killGradeOf(s, 'A'), B: killGradeOf(s, 'B') };
          for (const p of PLAYERS) {
            if (g[p] != null && g[other(p)] != null && g[p] > g[other(p)]) addVp(s, p, 'kill', kg.endOfBattleHigherGradeVp, s.tp, 'higher-kill-grade');
          }
        }
        s.phase = 'ended';
        s.step = null;
        // primary ops are revealed now; bonus = ceil(capped op VP / 2)
        for (const p of PLAYERS) s.players[p].vp.bonus = primaryBonus(s.players[p], capOf(s));
        const A = scoreOf(s, 'A');
        const B = scoreOf(s, 'B');
        s.result = { A, B, winner: A > B ? 'A' : B > A ? 'B' : 'draw' };
        log(s, 'game-end', s.result);
      } else startTurningPoint(s);
      return s;
    }

    // --- bookkeeping (any time) -----------------------------------------------------------
    case 'operative/damage': {
      const op = s.operatives[a.opId] || fail('unknown operative');
      if (op.incapacitated) fail('operative already incapacitated');
      const amount = Math.max(0, a.amount | 0);
      op.wounds -= amount;
      // core/concepts:incapacitated — "would be incapacitated" rules (team rules; the players decide): the operative
      // stays in play with `survive` wounds instead.
      const survive = op.wounds <= 0 ? Math.min(op.stats.wounds, Math.max(0, a.survive | 0)) : 0;
      if (survive > 0) {
        op.wounds = survive;
      } else if (op.wounds <= 0) {
        op.wounds = 0;
        op.incapacitated = true; // core/concepts:incapacitated → removed from killzone
        op.ready = false;
        op.onGuard = false;
        // core/actions:place-marker whenIncapacitated — carried marker is placed (0 AP, mandatory)
        if (op.carrying) {
          log(s, 'marker-placed', { opId: op.id, marker: op.carrying, reason: 'incapacitated' });
          op.carrying = null;
        }
      }
      log(s, 'damage', { opId: op.id, amount, source: a.source || null, incapacitated: op.incapacitated });
      if (survive > 0) log(s, 'incapacitation-prevented', { opId: op.id, wounds: survive });
      // core/concepts:incapacitated (update log Nov '26): a rule may allow at most ONE free action before removal
      // (Place Marker excluded). The action itself is played at the table; the engine records it.
      if (op.incapacitated && a.lastAction) log(s, 'last-action', { opId: op.id });
      if (op.incapacitated && !op.killOpIgnore) updateKillGrade(s, other(op.player));
      // core/concepts:incapacitated — an operative removed during its own activation or counteract (fight
      // retaliation, Hot, …) cannot go on: that activation/counteract ends and play passes on.
      const ff = s.phase === 'firefight' ? s.firefight : null;
      if (op.incapacitated && ff?.active?.opId === op.id) {
        log(s, 'activation-end', { opId: op.id, apSpent: ff.active.apSpent, incapacitated: true });
        ff.active = null;
        advanceFirefight(s);
      } else if (op.incapacitated && ff?.counteract?.opId === op.id) {
        log(s, 'counteract-end', { opId: op.id, incapacitated: true });
        ff.counteract = null;
        advanceFirefight(s);
      }
      return s;
    }
    case 'operative/heal': {
      const op = s.operatives[a.opId] || fail('unknown operative');
      if (op.incapacitated) fail('cannot heal an incapacitated operative');
      op.wounds = Math.min(op.stats.wounds, op.wounds + Math.max(0, a.amount | 0));
      log(s, 'heal', { opId: op.id, amount: a.amount });
      return s;
    }
    case 'operative/apl-mod': {
      const op = s.operatives[a.opId] || fail('unknown operative');
      op.aplMods.push({ value: a.value, expires: a.expires || 'end-of-next-activation', setAtActivation: op.activations, source: a.source || null });
      log(s, 'apl-mod', { opId: op.id, value: a.value, expires: a.expires });
      return s;
    }
    case 'operative/clear-apl-mods': {
      const op = s.operatives[a.opId] || fail('unknown operative');
      op.aplMods = [];
      return s;
    }
    case 'operative/set': {
      // manual correction of tracker fields (order, ready, carrying, onGuard) — e.g. rules effects
      const op = s.operatives[a.opId] || fail('unknown operative');
      for (const k of ['order', 'ready', 'carrying', 'onGuard']) if (k in a) op[k] = a[k];
      log(s, 'operative-set', { opId: op.id });
      return s;
    }
    case 'operative/use-weapon': {
      const op = s.operatives[a.opId] || fail('unknown operative');
      op.weaponUses[a.weaponId] = (op.weaponUses[a.weaponId] || 0) + 1;
      return s;
    }
    case 'guard/interrupt': {
      // core/actions:guard — the interrupting operative cannot counteract this TP
      const op = s.operatives[a.opId] || fail('unknown operative');
      if (!op.onGuard) fail('operative is not on guard');
      // once during each ENEMY operative's activation, after that enemy performed an action
      const run = s.firefight?.active;
      if (!run || s.operatives[run.opId].player === op.player) fail('guard can only interrupt an enemy activation');
      // a.untracked: the compact tracker does not record single actions; the players vouch for the timing
      if (run.actions.length === 0 && !a.untracked) fail('guard can interrupt only after the enemy performed an action');
      if (run.guardInterrupted) fail('guard already interrupted this activation');
      run.guardInterrupted = true;
      op.onGuard = false;
      op.guardInterruptTp = s.tp;
      log(s, 'guard-interrupt', { opId: op.id });
      return s;
    }
    case 'cp/adjust': {
      const pl = s.players[a.player] || fail('unknown player');
      if (pl.cp + a.amount < 0) fail('not enough CP');
      pl.cp += a.amount;
      log(s, 'cp-adjust', { player: a.player, amount: a.amount, reason: a.reason || null });
      return s;
    }
    case 'ploy/firefight': {
      // core/ploys:ploy-rules — each ploy once per TP; command-re-roll exempt
      const pl = s.players[a.player] || fail('unknown player');
      if (s.phase !== 'firefight') fail('firefight ploys only in the firefight phase');
      const cost = a.cp ?? 1;
      if (cost > pl.cp) fail('not enough CP');
      const repeatable = a.ployId === 'command-re-roll' || a.repeatable;
      if (!repeatable && pl.firefightPloysUsed.includes(a.ployId)) fail('ploy already used this turning point');
      pl.cp -= cost;
      if (!repeatable) pl.firefightPloysUsed.push(a.ployId);
      log(s, 'ploy', { player: a.player, ployId: a.ployId, cp: cost });
      return s;
    }
    case 'vp/score': {
      s.players[a.player] || fail('unknown player');
      if (!OP_KEYS.includes(a.op)) fail('op must be crit|tac|kill');
      const tp = a.tp ?? s.tp;
      if (tp < 1 || tp > s.tpCount) fail('invalid turning point');
      if (!Number.isInteger(a.vp)) fail('vp must be an integer');
      if (a.vp < 0) {
        // correction: remove VP from that TP (never below 0)
        const pl = s.players[a.player];
        const take = Math.min(-a.vp, pl.vp[a.op][tp - 1]);
        pl.vp[a.op][tp - 1] -= take;
        log(s, 'vp', { player: a.player, op: a.op, vp: -take, reason: a.reason ?? 'correction' });
      } else addVp(s, a.player, a.op, a.vp, tp, a.reason ?? null);
      return s;
    }
    case 'vp/set-primary': {
      const pl = s.players[a.player] || fail('unknown player');
      if (!OP_KEYS.includes(a.op)) fail('op must be crit|tac|kill');
      pl.primaryOp = a.op;
      log(s, 'primary-op', { player: a.player, secret: true });
      return s;
    }
    case 'tac-op/reveal': {
      // reveal conditions the app cannot see (e.g. first marker placed): the player reveals by hand
      const pl = s.players[a.player] || fail('unknown player');
      if (!pl.tacOp) fail('no tac op selected');
      if (!pl.tacOpRevealed) { pl.tacOpRevealed = true; log(s, 'tac-op-revealed', { player: a.player, tacOp: pl.tacOp }); }
      return s;
    }
    case 'vp/set-tac-op': {
      const pl = s.players[a.player] || fail('unknown player');
      pl.tacOp = a.tacOpId;
      return s;
    }
    default:
      fail(`unknown action type ${a.type}`);
  }
}

/**
 * core/procedures:strategy-phase initiative — roll-off; the WINNER DECIDES who has initiative (not automatic).
 * Tie: the player who does not currently have initiative decides. Returns the deciding player,
 * or null when tied and nobody holds initiative yet (re-roll). Missions may override (missionOverride).
 */
export function initiativeDecider(rollA, rollB, currentInitiative) {
  if (rollA > rollB) return 'A';
  if (rollB > rollA) return 'B';
  return currentInitiative ? other(currentInitiative) : null;
}
