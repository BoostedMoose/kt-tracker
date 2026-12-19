# Engine API (contract for UI work)

All engine modules are pure: plain JSON state in and out, no DOM. Errors are thrown as `Error` (game) or `CombatError` with
a machine-readable `.code` (combat). The UI maps them to i18n keys. Read the source for details. This page is the map.

## Game flow: `app/src/engine/game.js` + `game-rules.js`
- `missionRulesFromPack(aoCollections, coreCollections)` / `coreRules(core)` → `rules` (stored inside the game state).
- `createGame({ players:{A:{name},B:{name}}, operatives:[…], rules, equipment:{A:[],B:[]} })`
  - operative: `{ id, player:'A'|'B', name, stats:{apl, move, save, wounds}, weapons:[…ktpack weapons], keywords, killOpIgnore? }`
- `reduce(state, action, { core })` → new state. Main action types:
  - setup: `setup/killzone {killzoneId, tags, map}`, `setup/crit-op`, `setup/initiative {player}`, `setup/drop-zone {player, zone, otherZone}`,
    `setup/equipment {player, equipment[]}`, `setup/tac-op {player, tacOpId}`, `setup/next`, `game/begin`
  - initiative (AO): `initiative/roll {rolls:{A,B}}`, `initiative/adjust {player, result}`, `initiative/card {player, cardId, roll|delta}`,
    `initiative/pass {player}`, `initiative/set {player}` (the winner's choice)
  - `strategy/ready`, `gambit/use {player, gambitId, cp, op?}`, `gambit/pass {player}`
  - `activation/start {opId, order}`, `activation/action {actionId, situation, ap?, free?}`, `activation/end`
  - `counteract/start {opId}`, `counteract/action {actionId, situation}`, `counteract/end`, `counteract/pass`, `tp/end`
  - any time: `operative/damage {opId, amount}`, `operative/heal`, `operative/apl-mod {opId, value, expires}`, `operative/set`,
    `guard/interrupt`, `cp/adjust`, `ploy/firefight {player, ployId, cp}`, `vp/score {player, op:'crit'|'tac'|'kill', vp, tp?}`
- Selectors: `nextPrompt(s)` (**what to show next**), `availableActions(s, ctx, opId, situation, {counteract})` →
  `[{id, ap, allowed, reasons[], confirm[]}]` (`confirm` = situation questions the player must answer), `effectiveApl`,
  `effectiveMove`, `isInjured`, `hitWorsening`, `counteractCandidates`, `initiativeStanding`, `killGradeOf`, `scoreOf`, `opTotal`.

## Combat: `app/src/engine/combat.js` (re-exports everything)
- **Shoot:** `createShoot({weapon:{atk,hit,dmg:[n,c],wr}, attacker:{injured, hitImprove, hitWorsen, rerolls}, target:{save,
  wounds:{current,max}, order, …}, context:{inCover, obscured, vantageAccurate, …}})` → state; `applyShoot(state, action, {rng})`.
  `state.step`/`state.sub` say what is expected next. `shootOptions(state)` lists the legal choices plus a **non-binding**
  `suggestion`. Actions: `attackDice`, `reroll`/`endRerolls`, `retain`, `defenceDice {cover}`, `allocate {blocks}`, `hotRoll`.
  Omitting `values` rolls with `rng` (virtual dice); passing `values` = physical dice typed in.
  `state.result` → damage, target wounds before/after, incapacitated, stun, Hot, `commandRerolls` (CP to deduct).
  `planShootSequences(...)` for Blast/Torrent secondary targets.
- **Fight:** `createFight({attacker, defender, context})`, `applyFight`, `fightOptions`, `legalBlockTargets`, `suggestFightMove`.
  Resolution alternates `strike {side, die}` / `block {side, die, target}`; `state.turn` says who acts.
- **Weapon rules:** `parseWeaponRules(tokens)`, `weaponProfile(tokens)` (flat summary for display), `knownRulesFromPack`.
- **Dice:** `rollD6(rng)`, `createSeededRng(seed)`; the UI passes `Math.random` as `rng` (the engine never calls it itself).
- Interpretations chosen in combat are listed in `docs/OPEN_QUESTIONS.md` (C7–C14).
