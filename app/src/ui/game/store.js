// Game slice: wires the pure game engine (engine/game.js) into the app store (undoable).
// Slice shape: null | { id, status: 'setup'|'active'|'finished', createdAt, mission, engine: <engine state>,
//   view: 'guided'|'compact' (how the firefight is tracked; switchable at any time, same engine state),
//   memo: { A|B: { note: string, timing: { '<kind>:<id>': timing } } } (reminder settings per player) }
//   dispatch(newGame({...}))               start a game (engine createGame)
//   act(engineAction, label)               run one engine action; engine errors become a toast, state unchanged
import { createGame, reduce } from '../../engine/game.js';
import { missionRulesFromPack, coreRules, liteRules, applyGameOptions } from '../../engine/game-rules.js';
import { getData } from '../../core/data-service.js';
import { app } from '../app.js';
import { t, i18n } from '../../core/i18n.js';
import { toast } from '../components/toast.js';

/** Choices of the new-game wizard. 'lite' = core flow restricted to the official Lite Rules (slice.mission stays 'core'). */
export const MISSIONS = ['approved-ops-2026', 'core', 'lite'];

const collections = (packId) => getData()?.catalog.pack(packId)?.collections || {};
/** Engine ctx: the merged core collections (imported packs included). */
export const engineCtx = () => ({ core: collections('core') });

const statusOf = (engine) => (engine.phase === 'ended' ? 'finished' : engine.phase === 'setup' ? 'setup' : 'active');

export function gameReducer(slice = null, action) {
  switch (action.type) {
    case 'game/new':
      return { ...action.payload, status: statusOf(action.payload.engine) };
    case 'game/engine': {
      if (!slice) return slice;
      // one engine action or a list (applied in order, all-or-nothing, one undo entry)
      const list = action.action ? [action.action].flat() : [];
      const ectx = engineCtx();
      const engine = list.reduce((st, a) => reduce(st, a, ectx), slice.engine);
      // optional UI-side patch in the same undo step, e.g. { rosters: { A: <ktpack team snapshot> } }
      const rosters = action.patch?.rosters ? { ...(slice.rosters || {}), ...action.patch.rosters } : slice.rosters;
      return { ...slice, engine, rosters, status: statusOf(engine) };
    }
    case 'game/meta': {
      // UI-side settings of the running game: view mode and reminder memo
      if (!slice) return slice;
      const next = { ...slice };
      if (action.view) next.view = action.view;
      if (action.memo) {
        const cur = slice.memo || {};
        next.memo = { ...cur };
        for (const [p, m] of Object.entries(action.memo)) next.memo[p] = { note: '', ...(cur[p] || {}), ...m, timing: { ...(cur[p]?.timing || {}), ...(m.timing || {}) } };
      }
      return next;
    }
    case 'game/abandon':
      return null;
    default:
      return slice;
  }
}

let registered = false;
export function ensureGameSlice() {
  if (registered) return;
  app.registerReducer('game', gameReducer, { undoable: true, initial: null });
  registered = true;
}

/** Build the game's rules snapshot from the loaded packs. */
export function rulesFor(mission, options) {
  if (mission === 'lite') return applyGameOptions(liteRules(collections('core')), { ploys: options?.ploys });
  if (mission === 'core') return applyGameOptions(coreRules(collections('core')), { equipment: options?.equipment, ploys: options?.ploys });
  return applyGameOptions(missionRulesFromPack(collections(mission), collections('core')), options);
}

export const VIEWS = ['guided', 'compact'];

export function newGame({ mission = 'approved-ops-2026', players, options, view = 'guided' }) {
  const engine = createGame({ players, operatives: [], rules: rulesFor(mission, options) });
  const id = `g-${Date.now().toString(36)}`; // UI layer may use the clock; the engine never does
  return { type: 'game/new', payload: { id, createdAt: new Date().toISOString(), mission: mission === 'lite' ? 'core' : mission, engine, view: VIEWS.includes(view) ? view : 'guided' }, meta: { label: t('game.undo.newGame') } };
}

export const gameState = () => app.store.getState().game || null;
export const engineState = () => gameState()?.engine || null;

/** Engine error messages are English developer strings; map the known ones to i18n, else show a generic text. */
function errorText(e) {
  const m = String(e?.message || e);
  const known = [
    [/not enough CP/i, 'game.err.cp'],
    [/not enough AP/i, 'game.err.ap'],
    [/turn/i, 'game.err.turn'],
    [/required gambit/i, 'game.err.requiredGambit'],
    [/already used this turning point/i, 'game.err.oncePerTp'],
    [/must select a kill team|initiative must be decided|crit op must|tac op|drop zones|must select operatives/i, 'game.err.stepIncomplete'],
    [/at most \d+ equipment|equipment option at most once/i, 'game.err.equipment'],
  ];
  const hit = known.find(([re]) => re.test(m));
  return hit ? t(hit[1]) : t('game.err.generic', { detail: m });
}

/** Run one engine action through the store. Returns true on success. */
export function act(engineAction, label, patch) {
  try {
    app.store.dispatch({ type: 'game/engine', action: engineAction, patch, meta: { label: label || t('game.undo.generic') } });
    return true;
  } catch (e) {
    console.warn(e);
    toast(errorText(e), { tone: 'danger' });
    return false;
  }
}

/** Change the view mode or the reminder memo of the running game. */
export function setMeta(patch, label) {
  app.store.dispatch({ type: 'game/meta', ...patch, meta: { label: label || t('game.undo.generic') } });
}

/** Display name for a player (falls back to "Spieler A/B"). */
export function playerName(engine, p) {
  return engine?.players?.[p]?.name || t('game.player', { p });
}

/** Text of a pack entity in the current locale (name by default). */
export const entityText = (packId, coll, id, field = 'name') => i18n.text(packId, coll, id, field);
