# Decisions

Short ADR-style entries. Newest at the bottom.

## D1: No build step, no dependencies (2026-12-19)
Context: must run from a local folder and be reachable from phones on the LAN, and must be maintainable by future sessions.
Decision: static site in `app/`, native ES modules, JSON data, zero npm dependencies. Node is only used for tooling and tests.
Why: nothing to install or break; any static server works (`kt.ps1 serve`, `python -m http.server`).

## D2: Mechanics and text separated; packs merge by id (2026-12-19)
Context: rules change (dataslates, new Approved Ops seasons). Multiple languages are needed.
Decision: `packs/<id>.json` holds structured mechanics with `src` + `confidence`. `i18n/<lang>/<id>.json` holds prose.
User-imported packs override by `pack/collection:id`.
Why: rule updates are data edits; translations don't touch mechanics; the engine reads numbers, not prose.

## D3: Paraphrase, not verbatim rules text (2026-12-19)
Context: users want exact rules, but GW rules text is copyrighted.
Decision: ship precise paraphrases with exact values and source pointers. Users may import their own full-text packs locally.
Why: exactness of mechanics is preserved without redistributing the rulebook.

## D5: No faction data shipped; user-initiated import only (2026-12-19)
Context: Games Workshop's DMCA notice of 2026-11-12 (github/dmca `2026/11/2026-11-12-warhammer.md`, verified) took down 41
BSData repos, including `BSData/wh40k-killteam`, on the ground that rules text was "copied in their entirety" for third-party apps.
KTDash (`vjosset/ktdash-v4-public`) was not named. It is the only complete, current, CORS-fetchable Kill Team 2024 dataset
(56 teams, updated 2026-12-13). See `docs/research/data-sources.md`.
Decision: the repo ships **no faction/datacard content**. Core and mission mechanics ship only as precise paraphrase (D3).
Kill teams enter through (a) the manual roster editor or (b) a user-triggered import: a local file, or "fetch from KTDash"
that the user starts, converted client-side to our `ktpack` format and cached only on the device. KTDash is credited in the UI.
No mirror, proxy or bundled copy of third-party data.
Why: keeps the project clear of the pattern that was taken down while still giving players full team data.

## D6: Official text from owned material, as a local overlay (2026-12-19, idea; build when needed)
Context: the user wants exact official wording and owns GW products (cards, books). Distributing that text is what got taken
down (D5). Keeping a personal copy of text you bought, on your own device, is a different thing.
Decision: an **official-text overlay** layer. A pack of `kind: "overlay"`, flagged `local: true`, replaces only the
*displayed text* of entities (per locale) and never their mechanics. It lives only in the device's IndexedDB or the
git-ignored `local/` folder, is never committed, published or included in shared exports, and is shown with the badge
"Offizieller Text · aus deinem Besitz".
Capture paths, cheapest first:
  (a) **Paste**: phones already have OCR (iOS Live Text, Google Lens). Copy the text from a photo of the card and paste it
      into the matching entity. Zero dependencies. A review screen is mandatory.
  (b) **Dev-session transcription**: the user drops photos into `local/inbox/`, Claude transcribes them into
      `local/packs/*.json`, and the app imports from file.
  (c) **In-app camera OCR** (e.g. Tesseract.js with German model, ~10–15 MB, offline after first load). Needs a
      dependency, so ask the user first.
Use it where paraphrase falls short: official German card wording for ops/ploys/equipment, and datacards for teams
not in KTDash. Parsed stats from OCR always go through the review form before reaching the engine.
Why: gives exact wording to the player who owns it without putting GW text in the repo or any shared artifact.

## D4: Portable Node for tooling (2026-12-19)
Context: no Node/JS runtime was installed on the dev machine.
Decision: checksum-verified portable Node LTS in git-ignored `.tools/node`. `kt.ps1` prefers it and falls back to PATH.
Why: no system-wide install needed. Engine tests run headless.

## D7: Official free GW PDFs kept locally as reference (2026-12-19)
Context: research pulled 41 free official GW PDFs and their text extractions: Lite rules, update logs, universal equipment,
mission packs, AO 2026 tournament companion, in German and English.
Decision: keep them in git-ignored `local/sources/gw/` as the reference for exact values and official German terms
while writing paraphrases. Never copy passages from them into the repo.
Why: the best available primary source for German wording, kept out of version control.

## D8: Rules baseline (2026-12-19)
Baseline: **Kill Team (2024, 3rd edition) core rules + Approved Ops 2026 (released 2026-12-19) + the Dec 2026 Update Logs**
(core rules, Approved Ops, universal equipment). No new edition has been announced. This edition has no Balance Dataslate or Rules
Commentary: changes arrive as Update Logs and through Kill Team: The App. Each pack records its baseline in `pack.baseline`.
When a new Update Log appears: add it as a source, apply its changes with `changed: "<YYYY-MM>"`, bump `pack.version`.

## D9: Game engine: player-answered situations and a rules snapshot in state (2026-12-19)
Context: the app cannot see the table, and packs can be updated while a game is saved mid-way.
Decision: (1) Positional facts (e.g. "is an enemy within control range?") are inputs. `availableActions()` takes a
`situation` object. Any condition it needs that is not answered comes back as a `confirm` item for the UI to ask, never
assumed. (2) `createGame()` stores a plain `rules` object derived from the mission pack (`game-rules.js`
`missionRulesFromPack`) inside the state. The reducer reads only `state.rules`, so a saved game keeps the rules it started with.
Things only the players can do or know (rolls, the roll-off winner's choice, which operatives a team rule ignores for the
Kill Op) are always explicit actions or fields. Automatic bookkeeping (CP gain, initiative cards gained, Kill Op VP per new
grade, primary op bonus, VP caps) is applied by the engine and logged.
Why: rule 3 (no silent decisions) and safe saves/undo across pack updates.

## D10: Kill teams live in IndexedDB, outside the undo store (2026-12-19)
Context: a full KTDash import is several MB; the store persists its undo history.
Decision: teams are records in the kv `teams` store (`core/roster.js`). Roster edits have their own per-team undo for the
session (in-page bar, 50 steps); deleting a team/operative offers "Rückgängig" in a toast; replacing an imported pack asks
first. A started game copies both teams into the game slice (`rosters`), so later roster edits never change a running game.
Why: keeps the global undo history small and fast, and saved games stable.

## D11: Situation answers are valid until the next action (2026-12-19)
Context: D9 has the player answer positional questions. A move can change them (e.g. now within enemy control range).
Decision: the game screen keeps the answers only until the next action of the activation, then asks again. Negated
conditions are asked as the plain question ("In Kontrollreichweite eines Feindes?") and the action is allowed only for the
required answer. Only complete teams (no roster errors) can be picked in the new-game wizard.
Why: accuracy beats convenience (golden rule 1); a stale answer could allow an illegal action.

## D12: Simpler games by leaving out whole components (2026-12-19)
Context: the user wants lighter game modes. The Lite rules' own differences are not researched, so no "Lite mode" is claimed.
Decision: `applyGameOptions(rules, options)` removes whole mission-pack components from the rules snapshot (initiative
cards, equipment, tac ops, primary op); kept rules are never altered. "Nur Grundregeln" stays the simplest mode. The UI
labels this as a simplification, not an official mode.
Why: accuracy (rule 1): removing a component is honest; inventing a reduced rule set is not.

## D13: Lite Rules are their own mode (2026-12-19)
Context: the user wants a light mode; the official Lite Rules (Kurzregeln, Jul 2025) are not part of Approved Ops.
Decision: three choices at game start: Approved Ops 2026 (with the D12 component switches), core only, Lite Rules. Lite is
data-driven by `core/procedures:lite-rules` (action list, omitted setup steps, random initiative) and built by
`liteRules(core)`; the reducer enforces `rules.actions`. Lite loads no mission pack: no ops, one plain VP row. The combat
assistant hides Obscured and vantage in Lite. D12's switches stay a simplification of Approved Ops, not "Lite".
Why: accuracy (rule 1): Lite is an official rule set with its own scope; mixing it into the mission pack would invent rules.

## D14: Limits, tac op reveal and datacard actions (2026-12-19)
Context: mission actions carry per-TP/per-battle limits; tac ops are secret until a reveal condition; operatives have
unique actions on their datacards.
Decision: limits are counted from the action log per player (`actionUses`). `players[p].tacOpRevealed` is set by the tac
op's strategic gambit (`gambit/use` id `tac-op`, behind the pass-the-phone gate), by performing one of its actions, or by
hand (`tac-op/reveal`) for conditions the app cannot see. Datacard actions enter `availableActions` as extra actions of
type `unique` (AP, once per activation, counteract if 1 AP); their effect text is shown, not resolved.
Why: rule 3 (exact flow) without pretending to know positions or faction mechanics.

## D15: Browser smoke harness in the repo (2026-12-19)
Context: a missing `return` in a UI component passed every unit test and broke all radio lists.
Decision: `tools/smoke/` holds a dependency-free CDP driver and three scripts (screens, full game, combat);
`.\kt.ps1 smoke` runs them against the dev server. It starts its own headless browser with a temp profile and stops only
that process. Run it after UI changes.
Why: unit tests cover the engine, not the DOM.

## D16: Compact view and reminders (2026-12-19)
Context: the user wants a streamlined way to track a game: phase, whose turn, and reminders of what each player set up
and can do (ploys, faction rules such as chosen tactics), because those are easy to forget at the table.
Decision: one engine, two views of the same game state, switchable between activations (`game.view`):
- **Guided** (existing): every action with AP, conditions and the dice assistant.
- **Compact**: the engine still runs the exact sequence (initiative, ready, gambit alternation, activation alternation,
  counteract, end of TP), but an activation is "operative + order → finished". Single actions, AP and positional
  conditions are not recorded. The dice assistant, Guard and wounds stay available as optional tools.
- **Reminders panel** ("Nicht vergessen") in both views. Facts come from the engine (`engine/reminders.js`, pure and
  tested): CP for ploys, required gambit, counteract now/soon, enemy on guard, injured/stunned operatives, carried
  markers, scoring. The UI adds the kill team's own items from the on-device roster, each at its moment: faction rules
  (default: always), strategy ploys (strategy phase), firefight ploys and chosen equipment (firefight phase). Per item the
  player can change the moment (always / strategy / firefight / own turn / enemy turn / scoring / never), and add a
  free note per player (e.g. the faction option chosen for this battle). Ploys can be used from the reminder (CP and
  once-per-TP are booked by the engine).
The app does not guess a rule's timing from its text: defaults follow the rule's type, the player adjusts.
Why: rule 3 (exact flow) is kept by the engine; the compact view only stops asking for what the players resolve
themselves. Reminders are facts and the players' own material, never invented advice.

## D17: Re-rolls one at a time; counteract and Guard bookkeeping (2026-12-19)
Context: independent audit of interacting rules against the research notes and the official Lite text.
Decision: Ceaseless re-rolls ANY of the dice showing one chosen result (was: all) and may be used die by die, locked to
the first result; Relentless may be used die by die. The once-per-TP counteract is spent by the counteract's action, not
by selecting the operative. A Guard interrupt needs an enemy activation with at least one action and is once per enemy
activation (the compact view vouches for the timing with `untracked`). Several Accurate instances: the higher of the
largest x and 2.
Why: official wording ("re-roll any of your attack dice results of one result"; "with multiple re-rolls you can do
them one at a time and see each result"; Guard: "once during each enemy operative's activation, after that enemy
performs an action").


## D18: Gefechtstisch: the game screen is a battle table, not a list of panels (2026-12-19)
Context: the user found the interface "boring, expected, static" and asked for more overview and more fun.
Decision: `ui/game/table.js` draws (1) a sticky scoreline (VP large, CP as coins, turning points as pips, VP tug bar),
(2) the field: both kill teams as round tokens facing each other (wound ring, order mark, ready/expended, guard, marker,
changed APL) with a front line that points at the player on turn, (3) the kill teams' own items as a hand of cards
(moved out of the "Nicht vergessen" panel, which keeps facts and notes), (4) short effects: turn/turning-point banner,
shake on damage, coin and VP pops, vibration. Operatives are picked by tapping a glowing token; the order tile then
starts the activation (same in guided and compact view). Tokens that cannot be picked open the operative sheet.
Why: one glance answers who is on turn, who is still ready, who is hurt and what can be played; the table mirrors the
physical game. No rules logic moved: every mark is read from engine state. Effects respect `prefers-reduced-motion`.

## D19: Selection limits from the composition text; compact view records roll results only (2026-12-19)
Context: imported teams (KTDash) carry their selection rules only as English prose, so the operative picker allowed
any number of every operative. The user also wants the compact view to stop asking for dice.
Decision: `core/composition.js` reads leader lines, "N operatives selected from the following list", "other than X …
each operative once" and "up to N X operatives" from `roster.composition` and returns per-operative max and group
sizes. The picker disables "+" at the max, shows group counters and warns (with an explicit override) when the
selection does not fit. A max set in the team editor wins. Nothing is derived at import, so existing rosters benefit.
Compact view: the initiative roll-off (dice, ties, cards) is played at the table; the app records its winner
(`initiative/set` with `rollWinner`) and who gets the initiative. Initiative cards used at the table are removed with
`initiative/card-spent`. The dice assistant is no longer offered in the compact activation.
Why: heuristic, so it warns instead of blocking and the text stays visible; rule 3 (never decide silently) holds.
Limits the parser cannot express (weapon option limits, "if it also includes") remain the player's job.

## D20: Own team rules text replaces imported English team texts, on the device only (2026-12-19)
Context: KTDash team data is English only; the user plays in German and GW publishes German team rules PDFs.
Decision: the team editor takes pasted team rules text (`core/team-text.js`): cards are found by their type lines
(Fraktionsregel, Strategielist, Gefechtslist, Fraktionsausrüstung), also when two cards stand side by side in a
layout-preserving export. Each team item gets a proposed card (figures in the text, similar names, then order); the
user confirms every row, then name and text are written into the local team. Ids, CP costs and mechanics stay.
Why: no team text ships with the app (D5); words cannot be matched across languages, so the proposal is reviewed.
Not covered: operative names, weapons, abilities (datacard layout does not survive text export reliably).
The reminders panel lists team items again (hand of cards stays): ploys only while unused and affordable.

## D21: Own rules PDFs are read on the device; extensions are selectable for every rules source (2026-12-19)
Context: the user owns the official German team rules PDFs and wants to load them directly; and wants a custom game
with a free choice of extensions (equipment, ploys, …). Lite has no equipment.
Decision: `core/pdf-text.js` is a small own PDF text reader (Flate through `DecompressionStream`, ToUnicode maps, text
operators, layout rebuilt from positions; no library, D2 holds). The team editor takes several PDF/text files at once;
where a PDF draws the card type as a graphic, each page is one card and the kind comes from the file name
(`pagesToCardText`, `kindFromFileName`). Encrypted, object-stream-only or image-only PDFs are refused with a reason.
Game options gain `ploys` (the kill teams' own strategy and firefight ploys; Command Re-roll stays, it is a core rule).
`OPTIONS_BY_SOURCE` says what each source offers: Approved Ops all five, core equipment + ploys, Lite ploys only.
Why: the PDFs stay on the device and out of the repo (`ressources/` is git-ignored, D5). The official Lite text does
give CP for ploys, so ploys default to on in Lite and can be switched off; equipment is never part of Lite.
The limit of 4 equipment options (core and team equipment counted together) was already enforced by wizard and engine.

## D22: Map generator as a pre-game tool with data-driven terrain sets (2026-12-19)
Context: the user's own map generator (30"×22" board, own MDF walls, best of N seeded candidates rated for sight
lines, cover, paths and reachability) should live in the tracker and later cover other terrain.
Decision: pure generator in `engine/mapgen.js` (seeded, no DOM, tested), screen `#/map` from the home screen, with
legend, overlays, set-up table and a map number that reproduces a map. Terrain comes from terrain sets (pieces with a
shape builder: L, T, I, rect, custom; walls and footprint; `solid` for pieces one cannot enter). Shipped: the user's
MDF set and an editable own set (stored on the device).
Why: a helper for building a table, not an official layout; nothing here is GW data. Simplified on purpose: sight is
yes/no per wall, no heights or vantage. Official terrain sets and tournament maps wait for the research
(`docs/research/killzone-terrain.md`) and the redistribution question.

## D23: Official killzone terrain sets and tournament maps as own measurements (2026-12-19)
Context: the user wants the generator to cover official killzones and to offer the official tournament maps.
Decision (user, 2026-12-19): piece outlines and map layouts measured from the vector geometry of GW's own map PDFs
are shipped as numbers (`engine/mapgen-sets.js`, `engine/mapgen-layouts.js`): Volkus, Hivesprawl, Octarius (legacy),
Tomb World (grid mode: walls on grid edges). 18 tournament maps: Hivesprawl 1-6, Volkus Typhon adversary 01-06,
Octarius 1-6. No GW images, no GW text. Everything is `uncertain` and shown with the "unbestätigt" badge: about
±0.1", heights unknown, GW notes that diagrams need not match real measures; the printed map is authoritative.
Why not more: card-pack maps exist only as raster images; co-op maps and Volkus compound maps need another zone model;
Gallowdark, Armageddon and Bheta-Decima have no reliable footprints. Tomb World drop zones and markers are free
settings, not rule facts.

## D24: Map rating knows Light/Heavy terrain, cover, obscured and Vantage (2026-12-19)
Context: official terrain is more than walls: Light terrain gives cover without blocking sight, Heavy terrain can
obscure, upper levels are Vantage points. The yes/no sight model rated such maps wrongly.
Decision: lines are classed as blocked / obscured / target in cover / open (`sightClass` in `engine/mapgen.js`, after
the core pack's cover, obscured, Vantage and Exposed rules) and weighted by `EXPOSURE` (open 1, obscured 0.5, cover
0.3: our heuristic for comparing maps, not rules values). New ratings: Vantage points (how much of a drop zone the
enemy overlooks from Vantage points it reaches first or as fast) and fire onto the markers from the enemy drop zone.
Both feed the candidate score, so generated maps balance them; official layouts are rated the same way. New overlay
"Aussichtspunkte"; the sight overlays shade by exposure. MDF set (user, 2026-12-19): the low small T is Light terrain
(cover, no sight block), L and large T are Heavy.
Limits: positions are points, heights are unknown (every Vantage counts as 2"+ high, no Accurate 2 band), cover from
the end of a wall is approximated by the base radius, climbing costs are not modelled.

## D25: Heights, climbing and openings in the map rating (2026-12-19)
Context: the user asked to push the model's limits: heights exist for some pieces, walls can be climbed, Tomb World
walls have hatchways and breach points.
Decision: pieces carry `h`, `levels` and `heightSrc` (official / user / community). Lines from a Vantage see over
lower pieces, Accurate 1 / 2 bands apply at 2" / 4" (`ACCURATE` weights are our heuristic). Walls up to 3" are climbed
at a cost (`climbCost`); option `climbWalls` lets the players decide whether sight-blocking walls may be climbed
(MDF default: no, as the user plays it; MDF heights from the user: small T 1.5", L and large T 3"). Walls with a
hatchway or breach point stay closed for sight but are a way through at `ACCESS_COST` (+6" / +12", an estimate for
the action needed), so official Tomb World maps are walkable.
Limits: sight starts at the base centre at level height (no head height); shots from below onto Vantage (rampart
cover) are not modelled; heights of Octarius, Armageddon and all scatter are unknown.

## D26: Approved Ops 2026 card-pack maps and the Armageddon set from pictures (2026-12-19)
Context: the AO 2026 card-pack maps exist only as raster pictures (Wahapedia reproduction); the user asked for them.
Decision: 18 layouts (Volkus, Tomb World, Armageddon, maps 1-6) in `engine/mapgen-layouts-ao2026.js` as our own
measurements from the pictures (grid-calibrated, about ±0.1"), all `uncertain`; no pictures in the repo. Armageddon
gets a terrain set traced from the same pictures (heights unknown). Strongholds carry four walls on these maps as
drawn. A marker that can only be reached by climbing is reported as such instead of failing the map (Volkus map 6).

## D27: Newcomer help layer and rule diagrams (2026-12-19)
Context: the user wants new players to find the underlying rule everywhere, subtly, with visual aids in our own style.
Decision: `ui/game/help.js` (info buttons, "what happens now / what to watch" lines, tips, glossary sheet; setting
`settings.newcomerHelp`), tappable rule terms in texts (`linkTerms`), and a diagram generator (`ui/diagrams/`: scenes
as data → SVG, 22 scenes, gallery at `#/help/diagrams`, "Schaubild" button on rule sheets and combat steps). Diagrams
are our own drawings of the rule content, no GW artwork; a diagram shows the least confident badge of its rules.

## D28: A step between "incapacitated" and "removed" (2026-12-20)
Context: incapacitation and removal are separate events; rules can apply in between ("would be incapacitated",
"before it is removed": at most one free action, Place Marker excluded; update log Nov '26). The app removed at once.
Decision: when damage would bring an operative to 0 wounds (combat outcome or damage entered by hand), the players
choose: remove (default, one tap), one free action then remove, or stays in play with 1 wound (fixed: the official rules of this kind, "Sani!" and the Tomb World reanimation, leave exactly 1; user decision 2026-12-20). The choice travels
with the damage action (`lastAction`, `survive`); the engine only records it. The sheet lists both teams' rules whose
text mentions incapacitation or removal. The free action itself is played at the table, not in the combat assistant.

## D29: English is the start language, German stays the fallback (2026-12-20)
Context: the repo is public now; new users should land in English. German is the complete locale (the validator
requires it), English may have gaps.
Decision: `manifest.startLocale: "en"` is the language shown until the user picks one in the settings;
`defaultLocale: "de"` stays the fallback for missing texts and the locale the validator checks for completeness.
A stored language choice is kept. The smoke driver switches every page to `KT_LOCALE` (default `de`) because the
click-through scripts match German labels.

## D30: Team options, the core ploy in the hand, name-based token letters (2026-12-21)
Context: KTDash keeps what a team selects for the battle (tactics, marks, boons, mutations: 7 teams in the data set)
as options on every operative. The importer stored them, but no screen showed them. The Command Re-roll was only a
reminder line and a button in the ploys sheet, not a card in the hand. Token letters were the first two initials, so
operatives of one team often shared them and were told apart only by a number.
Decision:
- `core/roster.js teamOptions(team)` folds operative options into one list (tag from a `[XX]` name prefix, scope =
  the operatives that have it). The choice is stored per player in the game memo (`memo[p].options`), made with the
  operatives in the wizard and changeable at any time from the hand ("choose options" card), the reminders and the
  kill teams sheet. Chosen options are cards of kind `opt`. The app does not cap the choice and does not apply
  effects: the limits and effects are in the user's own team text, not in app data.
- The Command Re-roll (`core/ploys:command-re-roll`) is a card in every hand, also without a roster and with the
  teams' own ploys switched off; it is never marked used.
- `ui/game/marks.js`: initial of the first word + initial of the word that tells the operative apart in its team; a
  third letter when two names would still collide; numbers only for operatives with the same name.
Not done: option texts are not covered by the own-text (PDF) import and cannot be edited in the roster editor.

## D31: Procfile, PORT and HOST (2026-12-26)
Context: the owner starts several self-made apps from one launcher and wants one convention for all of them, without
any app depending on that launcher.
Decision: the start command stands in a `Procfile` (`web: node tools/serve.mjs`), a format many tools read. The dev
server takes `PORT` and now also `HOST` from the environment; `--port` and `--host` go first, and the defaults stay
(8080, all interfaces). Nothing in the project names the launcher. Teams and games are stored per address and port in
the browser, so whoever starts the app should keep the port.
