// Settings slice (not undoable). Pure reducer.
//   store.registerReducer('settings', settingsReducer, { undoable: false });
//   store.dispatch(setSetting('diceMode', 'virtual'));

export const DICE_MODES = ['physical', 'virtual'];

export const settingsInitial = Object.freeze({
  locale: null, // null = manifest default
  diceMode: 'physical',
});

export const setSetting = (name, value) => ({ type: 'settings/set', patch: { [name]: value }, meta: { undo: false } });

export function settingsReducer(state = settingsInitial, action) {
  switch (action.type) {
    case 'settings/set': {
      const patch = action.patch || {};
      if (Object.entries(patch).every(([k, v]) => state[k] === v)) return state;
      return { ...state, ...patch };
    }
    default:
      return state;
  }
}

/** True when the state holds a game that can be continued. The engine owns the `game` slice. */
export function hasActiveGame(state) {
  const g = state?.game;
  return !!(g && typeof g === 'object' && g.status !== 'finished' && g.status !== 'none' && (g.id || g.status));
}
