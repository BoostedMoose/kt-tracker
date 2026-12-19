// Editing session for one team: every change is saved through core/roster.js right away, in order.
// Teams live in IndexedDB (not in the app store), so the editor keeps its own undo history per team for this
// browser session (snapshots, newest last). The global store undo does not cover roster edits.
//
//   const s = await openTeamSession(teamId);   // null if the team does not exist
//   await s.commit((team) => { team.name = 'x'; });   // mutate a draft; saved and normalized
//   s.team, s.issues, s.canUndo(), await s.undo()

import { getTeam, getTeamRecord, saveTeam, validateTeam } from '../../core/roster.js';
import { clone } from '../../core/util.js';

const HISTORY_LIMIT = 50;
const histories = new Map(); // teamId -> [json snapshot]

export function forgetHistory(teamId) {
  if (teamId) histories.delete(teamId);
  else histories.clear();
}

export async function openTeamSession(teamId, { validateOpts } = {}) {
  const rec = await getTeamRecord(teamId);
  if (!rec?.team) return null;
  let team = rec.team;
  let issues = validateTeam(team, validateOpts);
  const hist = histories.get(teamId) || [];
  histories.set(teamId, hist);
  let chain = Promise.resolve();

  const save = async (next) => {
    const res = await saveTeam(next, { packId: rec.packId });
    team = res.team;
    issues = validateTeam(team, validateOpts);
    return res;
  };

  return {
    record: rec,
    get team() {
      return team;
    },
    get issues() {
      return issues;
    },
    canUndo: () => hist.length > 0,
    /** Apply `mutate(draft)` to a copy of the latest team and save it. Calls are serialized. */
    commit(mutate) {
      chain = chain.then(async () => {
        const before = JSON.stringify(team);
        const draft = clone(team);
        mutate(draft);
        if (JSON.stringify(draft) === before) return null;
        hist.push(before);
        if (hist.length > HISTORY_LIMIT) hist.shift();
        return save(draft);
      });
      return chain;
    },
    /** Restore the previous snapshot. Resolves true if something was undone. */
    undo() {
      chain = chain.then(async () => {
        const prev = hist.pop();
        if (!prev) return false;
        await save(JSON.parse(prev));
        return true;
      });
      return chain;
    },
    /** Re-read from storage (e.g. after another screen changed the team). */
    async reload() {
      team = (await getTeam(teamId)) || team;
      issues = validateTeam(team, validateOpts);
    },
  };
}
