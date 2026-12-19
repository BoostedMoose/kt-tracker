import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, migrateSaved } from '../../app/src/core/store.js';
import { settingsReducer, setSetting, hasActiveGame } from '../../app/src/core/settings.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
};

// Fictional test reducer standing in for an engine reducer.
function counter(state = { n: 0 }, action) {
  switch (action.type) {
    case 'counter/add':
      return { n: state.n + action.by };
    case 'counter/noop':
      return state;
    default:
      return state;
  }
}

test('reducer registry: slices initialised and updated', () => {
  const s = createStore();
  s.registerReducer('counter', counter);
  s.registerReducer('settings', settingsReducer, { undoable: false });
  assert.deepEqual(s.getState().counter, { n: 0 });
  assert.equal(s.getState().settings.diceMode, 'physical');
  s.dispatch({ type: 'counter/add', by: 2 });
  assert.equal(s.getState().counter.n, 2);
  assert.throws(() => s.dispatch({}), TypeError);
});

test('undo/redo restores undoable slices only and clears redo on new change', () => {
  const s = createStore();
  s.registerReducer('counter', counter);
  s.registerReducer('settings', settingsReducer, { undoable: false });
  s.dispatch({ type: 'counter/add', by: 1, meta: { label: 'plus eins' } });
  s.dispatch({ type: 'counter/add', by: 10 });
  s.dispatch(setSetting('diceMode', 'virtual'));
  assert.equal(s.canUndo(), true);
  assert.equal(s.undoLabel(), 'counter/add');
  assert.equal(s.undo(), 'counter/add');
  assert.equal(s.getState().counter.n, 1);
  assert.equal(s.getState().settings.diceMode, 'virtual', 'non-undoable slice untouched');
  assert.equal(s.undo(), 'plus eins');
  assert.equal(s.getState().counter.n, 0);
  assert.equal(s.canUndo(), false);
  assert.equal(s.undo(), null);
  assert.equal(s.redo(), 'plus eins');
  assert.equal(s.getState().counter.n, 1);
  assert.equal(s.canRedo(), true);
  s.dispatch({ type: 'counter/add', by: 5 });
  assert.equal(s.canRedo(), false);
  assert.equal(s.getState().counter.n, 6);
});

test('no-op actions and meta.undo:false create no history; subscribers notified on change only', () => {
  const s = createStore();
  s.registerReducer('counter', counter);
  const seen = [];
  s.subscribe((state, a) => seen.push(a.type));
  s.dispatch({ type: 'counter/noop' });
  s.dispatch({ type: 'counter/add', by: 1, meta: { undo: false } });
  assert.equal(s.canUndo(), false);
  assert.deepEqual(seen, ['counter/add']);
  s.dispatch({ type: 'counter/add', by: 1 });
  s.undo();
  assert.deepEqual(seen, ['counter/add', 'counter/add', '@@undo']);
});

test('history limit', () => {
  const s = createStore({ historyLimit: 3 });
  s.registerReducer('counter', counter);
  for (let i = 0; i < 5; i++) s.dispatch({ type: 'counter/add', by: 1 });
  let undos = 0;
  while (s.undo() !== null) undos++;
  assert.equal(undos, 3);
  assert.equal(s.getState().counter.n, 2);
});

test('persistence: saves, reloads state + history, survives corrupt data', () => {
  const storage = memStorage();
  const a = createStore({ storage, saveDelay: 0 });
  a.registerReducer('counter', counter);
  a.dispatch({ type: 'counter/add', by: 3 });
  a.dispatch({ type: 'counter/add', by: 4 });
  const b = createStore({ storage, saveDelay: 0 });
  b.registerReducer('counter', counter);
  assert.equal(b.getState().counter.n, 7);
  assert.equal(b.undo(), 'counter/add');
  assert.equal(b.getState().counter.n, 3);

  const bad = memStorage();
  bad.setItem('kt-tracker.state', '{not json');
  const c = createStore({ storage: bad, saveDelay: 0, onError: () => {} });
  c.registerReducer('counter', counter);
  assert.equal(c.getState().counter.n, 0);
  assert.ok(c.loadError);
  assert.equal(bad.getItem('kt-tracker.state.backup'), '{not json');
});

test('migrations: stepwise upgrade, missing step throws', () => {
  const saved = { v: 1, state: { counter: { count: 5 } } };
  const out = migrateSaved(saved, 2, { 1: (b) => ({ ...b, state: { counter: { n: b.state.counter.count } } }) });
  assert.deepEqual(out, { v: 2, state: { counter: { n: 5 } } });
  assert.throws(() => migrateSaved(saved, 3, {}), /no migration/);
  assert.throws(() => migrateSaved({ v: 1 }), /invalid/);
});

test('export / parseExport / replaceState / reset', () => {
  const storage = memStorage();
  const s = createStore({ storage, saveDelay: 0 });
  s.registerReducer('counter', counter);
  s.dispatch({ type: 'counter/add', by: 9 });
  const blob = JSON.parse(JSON.stringify(s.exportState()));
  assert.equal(blob.app, 'kt-tracker');
  assert.throws(() => s.parseExport({ app: 'other' }));
  const st = s.parseExport(blob);
  s.reset();
  assert.equal(s.getState().counter.n, 0);
  assert.equal(storage.getItem('kt-tracker.state'), null);
  s.replaceState(st);
  assert.equal(s.getState().counter.n, 9);
  assert.equal(s.canUndo(), false);
});

test('hasActiveGame', () => {
  assert.equal(hasActiveGame({}), false);
  assert.equal(hasActiveGame({ game: { id: 'g1', status: 'active' } }), true);
  assert.equal(hasActiveGame({ game: { id: 'g1', status: 'finished' } }), false);
});
