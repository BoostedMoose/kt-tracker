// App store: JSON-serializable state, reducer registry by slice, subscribe/notify, undo/redo, persistence.
// No DOM. Storage is injected (localStorage-compatible: getItem/setItem/removeItem) so tests run in Node.
//
//   const store = createStore({ storage: localStorage });
//   store.registerReducer('game', gameReducer);                    // (sliceState, action, rootState) → sliceState
//   store.registerReducer('settings', settingsReducer, { undoable: false });
//   store.dispatch({ type: 'game/start', payload, meta: { label: 'Spiel gestartet' } });
//   store.undo(); store.redo(); store.subscribe((state, action) => …);
//
// Reducers must be pure and return the SAME object when nothing changed (reference equality decides
// whether an undo entry is recorded). `meta.undo: false` dispatches a change without an undo entry.

import { clone } from './util.js';

export const STATE_VERSION = 1;
export const STATE_KEY = 'kt-tracker.state';

/**
 * Bring a saved blob { v, state, history? } up to `version`.
 * migrations: { [fromVersion]: (blob) => blob }. Throws if a step is missing.
 */
export function migrateSaved(saved, version = STATE_VERSION, migrations = {}) {
  if (!saved || typeof saved !== 'object' || typeof saved.state !== 'object' || saved.state === null) throw new Error('invalid saved state');
  let blob = { ...saved, v: Number(saved.v) || 1 };
  while (blob.v < version) {
    const step = migrations[blob.v];
    if (typeof step !== 'function') throw new Error(`no migration from state v${blob.v}`);
    blob = { ...step(blob), v: blob.v + 1 };
  }
  return blob;
}

export function createStore({
  initialState = {},
  storage = null,
  key = STATE_KEY,
  version = STATE_VERSION,
  migrations = {},
  historyLimit = 100,
  persistHistory = 20,
  saveDelay = 250,
  onError = (e) => console.error(e),
} = {}) {
  const reducers = new Map(); // slice -> { fn, undoable }
  const listeners = new Set();
  let state = clone(initialState) || {};
  let past = []; // [{ label, slices: { [slice]: prevValue } }]
  let future = [];
  let saveTimer = null;
  let loadError = null;

  // ---- persistence ----
  function load() {
    if (!storage) return;
    let raw;
    try {
      raw = storage.getItem(key);
      if (!raw) return;
      const blob = migrateSaved(JSON.parse(raw), version, migrations);
      if (blob.v > version) console.warn(`saved state v${blob.v} is newer than app v${version}`);
      state = { ...state, ...blob.state };
      past = Array.isArray(blob.history?.past) ? blob.history.past : [];
      future = Array.isArray(blob.history?.future) ? blob.history.future : [];
    } catch (e) {
      loadError = e;
      onError(e);
      try {
        if (raw) storage.setItem(`${key}.backup`, raw);
      } catch {
        /* ignore */
      }
    }
  }

  function writeNow() {
    saveTimer = null;
    if (!storage) return;
    const blob = { v: version, savedAt: new Date().toISOString(), state, history: { past: past.slice(-persistHistory), future: future.slice(-persistHistory) } };
    try {
      storage.setItem(key, JSON.stringify(blob));
    } catch (e) {
      try {
        storage.setItem(key, JSON.stringify({ ...blob, history: { past: [], future: [] } }));
      } catch (e2) {
        onError(e2);
      }
    }
  }

  function scheduleSave() {
    if (!storage) return;
    if (saveDelay <= 0) return writeNow();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(writeNow, saveDelay);
  }

  function notify(action) {
    for (const fn of [...listeners]) {
      try {
        fn(state, action);
      } catch (e) {
        onError(e);
      }
    }
  }

  load();

  const api = {
    /** Current root state (treat as immutable). */
    getState: () => state,
    get loadError() {
      return loadError;
    },
    /**
     * Register a slice reducer. options.undoable (default true) puts its changes on the undo stack.
     * options.initial overrides the initial slice value (else reducer(undefined, {type:'@@init'})).
     */
    registerReducer(slice, fn, { undoable = true, initial } = {}) {
      reducers.set(slice, { fn, undoable });
      if (state[slice] === undefined) {
        const init = initial !== undefined ? clone(initial) : fn(undefined, { type: '@@init' }, state);
        if (init !== undefined) state = { ...state, [slice]: init };
      }
      return () => reducers.delete(slice);
    },
    hasReducer: (slice) => reducers.has(slice),
    /** Run the action through every registered slice reducer. Returns the new root state. */
    dispatch(action) {
      if (!action || typeof action.type !== 'string') throw new TypeError('action.type must be a string');
      const prev = state;
      let next = prev;
      const changedUndoable = {};
      let anyUndoable = false;
      for (const [slice, { fn, undoable }] of reducers) {
        const before = prev[slice];
        const after = fn(before, action, prev);
        if (after !== before) {
          if (next === prev) next = { ...prev };
          next[slice] = after;
          if (undoable) {
            changedUndoable[slice] = before;
            anyUndoable = true;
          }
        }
      }
      if (next === prev) return state;
      state = next;
      if (anyUndoable && action.meta?.undo !== false) {
        past.push({ label: action.meta?.label ?? action.type, type: action.type, slices: changedUndoable });
        if (past.length > historyLimit) past = past.slice(-historyLimit);
        future = [];
      }
      scheduleSave();
      notify(action);
      return state;
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    /** Label of the change undo() would revert (meta.label or action type). */
    undoLabel: () => past[past.length - 1]?.label,
    redoLabel: () => future[future.length - 1]?.label,
    undo() {
      const entry = past.pop();
      if (!entry) return null;
      const redo = { label: entry.label, type: entry.type, slices: {} };
      const next = { ...state };
      for (const [slice, value] of Object.entries(entry.slices)) {
        redo.slices[slice] = state[slice];
        if (value === undefined) delete next[slice];
        else next[slice] = value;
      }
      future.push(redo);
      state = next;
      scheduleSave();
      notify({ type: '@@undo', meta: { label: entry.label } });
      return entry.label;
    },
    redo() {
      const entry = future.pop();
      if (!entry) return null;
      const back = { label: entry.label, type: entry.type, slices: {} };
      const next = { ...state };
      for (const [slice, value] of Object.entries(entry.slices)) {
        back.slices[slice] = state[slice];
        if (value === undefined) delete next[slice];
        else next[slice] = value;
      }
      past.push(back);
      state = next;
      scheduleSave();
      notify({ type: '@@redo', meta: { label: entry.label } });
      return entry.label;
    },
    clearHistory() {
      past = [];
      future = [];
      scheduleSave();
    },
    /** Replace the whole state (e.g. import). Slices with reducers but no value get re-initialised. */
    replaceState(newState, { keepHistory = false } = {}) {
      state = clone(newState) || {};
      for (const [slice, { fn }] of reducers) if (state[slice] === undefined) state[slice] = fn(undefined, { type: '@@init' }, state);
      if (!keepHistory) {
        past = [];
        future = [];
      }
      scheduleSave();
      notify({ type: '@@replace' });
    },
    /** Reset to initial state (all slices re-initialised), clears history and the saved copy. */
    reset() {
      state = clone(initialState) || {};
      for (const [slice, { fn }] of reducers) state[slice] = fn(undefined, { type: '@@init' }, state);
      past = [];
      future = [];
      clearTimeout(saveTimer);
      try {
        storage?.removeItem(key);
      } catch {
        /* ignore */
      }
      notify({ type: '@@reset' });
    },
    /** Write pending changes immediately (call on pagehide). */
    flush() {
      if (saveTimer) {
        clearTimeout(saveTimer);
        writeNow();
      }
    },
    /** Serializable export blob (state only, no history). */
    exportState() {
      return { app: 'kt-tracker', kind: 'state', v: version, exportedAt: new Date().toISOString(), state: clone(state) };
    },
    /** Validate + migrate an export blob; returns the state object or throws. */
    parseExport(blob) {
      if (!blob || blob.app !== 'kt-tracker' || blob.kind !== 'state') throw new Error('not a kt-tracker state export');
      return migrateSaved(blob, version, migrations).state;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  return api;
}
