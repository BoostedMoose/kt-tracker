# Progress log

Append one dated entry per work session: what changed, what's next, any blockers or open questions. Newest at the bottom.

## 2026-12-19
- Project started. Harness set up: portable Node v26.15.1 (`.tools/node`, checksum-verified), `kt.ps1`,
  validator + PostToolUse hook (verified firing), LAN dev server, CLAUDE.md + path-scoped rules, plan docs.
- Research launched in parallel: core rules, Approved Ops 2026, official German terminology, open faction-data sources.
- Next: M1 (consolidate research into `docs/research/`), then the M2 data packs.
- Data-sources research done → `docs/research/data-sources.md`. Verified GW DMCA 2026-11-12 (BSData incl. wh40k-killteam
  taken down; KTDash not named) → decision D5: no faction data in repo, user-triggered KTDash import → `ktpack`.
  Still waiting on: core rules, Approved Ops 2026, German terminology research.
- All research done → `docs/research/{core-rules,approved-ops-2026,german-terms}.md`. Baseline confirmed: KT 2024 (3rd ed.),
  no new edition; AO 2026 (released 2026-12-19) + Dec 2026 update logs. 41 official free GW PDFs/text extractions kept in
  git-ignored `local/sources/gw/` (D7). Unverified points → OPEN_QUESTIONS (C1–C6, A1–A5, G1–G6).
- User idea: image recognition to import owned GW material → decision D6 (local-only official-text overlay; paste-from-phone-OCR
  first, in-app OCR only if needed and approved). Added to M6.
- Next: tick M1 baseline item, then M2 `core` pack.

## 2026-12-19 (M2 + M3 with parallel agents)
- Agents: B = Approved Ops 2026 pack (de+en, 17-step sequence, initiative cards, 9 crit ops, 12 tac ops, kill grade table
  with an official GW cross-check, killzones with tags); C = combat engine (dice, weapon-rule parser, shoot/fight state
  machines, exact optimal save allocation, 117 tests); E = English core texts. D (app shell + rules browser) still running.
- Lead: game-flow engine `app/src/engine/game.js` + `game-rules.js`: setup machine from the pack's sequence, AO initiative
  card flow, CP gain from pack data, gambit alternation + required TP1 primary op, firefight alternation with auto-skip,
  counteract, AP/APL ±1 cap, action availability from `forbiddenIf`/`requiresIf`/`exclusiveWith`/scope/equipment,
  injured/incapacitated, automatic Kill Op scoring, VP caps, primary bonus, result, `nextPrompt()` for the click-through UI.
  Decision D9 (player-answered situations; rules snapshot in state).
- Core fixes from agent review: Breach reduced-cost restriction (+ `exclusiveWithIfReduced`), TP1 initiative tie text,
  Bunker Fight verified from the official Armageddon document, Guard `volkus-bunker` scope note.
- OPEN_QUESTIONS: C5 corrected; C7–C14 (combat interpretations), A2 updated (official table says 4), A6–A10, K1.
- Check: 180 tests green, validator 0 errors. Next: integrate D, then M4 UI (new-game wizard, game screen).
- Agent D finished: app shell (router, header, bottom nav, sheets, toasts, dialogs, error panel), store with persisted undo/redo,
  i18n (`t`, `tn` plurals, distance formatter), data loader with pack import/merge and the overlay store (IndexedDB), Regeln
  browser (search with umlaut/typo tolerance, step views, "unbestätigt"/"geändert" badges, rule sheet), settings, PWA
  (manifest, icons, service worker). Checked by D at 360/320 px in headless Edge.
- Lead integration: the validator understands plural keys and ignores comments; overlay format documented in DATA_FORMAT;
  G7 (UI collection labels) added. My smoke check: dev server serves all files, all 95 relative imports resolve. 218 tests green.
- Next (M4): new-game wizard driven by `nextPrompt()`, game screen (header strip, operative cards, action picker with
  situation questions), combat assistant on top of `combat.js`, scoreboard. Roster editor in parallel.

## 2026-12-19 (M4: playable game, agents F/G/H integrated)
- Lead: game UI in `app/src/ui/game/` (store slice with one-step undo per engine batch, new-game wizard driven by the pack's
  setup sequence with secret pass-the-phone steps, game screen driven by `nextPrompt()`, operative cards and sheet,
  scoring panel, scoreboard, result), `css/game.css`, `ui-game.json` (de complete, en complete).
  Engine: `readyCpGains()` so the UI shows CP gains from pack data (no rules in UI). Decisions D10 (teams in IndexedDB),
  D11 (situation answers valid until the next action; plain questions for negated conditions; only complete teams playable).
- Agent F: roster editor (`/teams`, team/operative editors, weapon-rule picker, ktpack import/export, per-team undo).
- Agent G: KTDash → ktpack adapter; full real data converts with 0 unknown weapon rules (local test, skipped without data).
- Agent H: shoot/fight assistants (`app/src/ui/combat/`), physical + virtual dice, re-rolls, cover, allocation, Hot, Stun.
  Game screen applies its outcome in the same undo step; Devastating splash asks which other operatives are affected.
- Fixes found by a headless-Edge click-through (setup → 4 TPs → result, plus a full shot): native `replaceChildren`
  stringified arrays (new `fill`/`add` helpers in dom.js); a sheet opened while a history.back() was pending left the game
  screen on close (sheet.js now defers the push); weapon-rule chips showed "x" placeholders (reuse roster formatter);
  double primary-op star; score table overflow at 390 px; untranslated setup log entries.
- New test `tests/core/sw-shell.test.mjs`: every module and stylesheet must be precached (offline guard). SW version bumped.
- OPEN_QUESTIONS: G8, R1–R4, K2–K4, C15–C17. Check: 370 tests green, validator 0 errors.
- Next: Blast/Torrent secondary targets in the assistant; mission action limits (perTp/perBattle); tac op gambits;
  commit the headless smoke driver as a harness tool; a11y/contrast pass; glossary collection.

## 2026-12-19 (sanity pass, game options, selective import)
- Fixes: radio choices now highlight on pick; Guard no longer opens the shoot assistant and has an interrupt flow
  (free Shoot/Fight, ends guard, blocks counteract); an operative incapacitated in its own activation/counteract ends it;
  `treatedAs` actions block their base action (Guard/Shoot, Hatchway Fight/Fight); Command Re-roll CP applied before damage;
  score and log sheets update live; press feedback on buttons.
- New: game options at start (initiative cards, equipment, tac ops, primary op; D12); team picker for file/KTDash imports
  (`keepOthers` keeps a source's other teams). 380 tests green.
- Not yet re-verified in the browser (user stopped the click-through): Guard interrupt UI, options UI, team picker.
- Open: a real Lite-rules mode needs research of the Lite rules' differences first.

## 2026-12-19 (third pass: open tasks)
- Fixed: radio lists rendered nothing (missing `return` in `radioList`, in the previous commit); found by the browser run.
- Audit strategy phase / counteract against research: one gap fixed (a cost-reduced 2 AP action may be used to counteract).
- New: Lite Rules mode (D13); plain VP row and no op rows for games without a mission pack.
- New: mission action limits, tac op gambit + reveal, datacard actions in the activation, kill team reference sheet (D14).
- New: Blast/Torrent secondary targets in the shoot assistant; glossary collection (204 terms, 11 uncertain) in the rules browser.
- New: scripted full games as engine tests (80 seeded battles over 4 modes); browser smoke harness `.\kt.ps1 smoke` (D15).
- a11y: contrast measured (all text tokens ≥ 5.6:1), 44 px small buttons, spoken labels on stepper buttons.
- New: own official text (D6a): paste → mandatory review → shown with the "aus deinem Besitz" badge, device-only, not in exports
  (`core/overlay.js`, rule detail page; smoke `tools/smoke/owntext.mjs`).
- Still open: tournament tiebreak (needs an event mode first), strategy tips layer (content decision), performance on a real
  phone, in-app camera OCR (D6c, only if the user asks). Own text covers the `text` field of rule entities, not team data.

## 2026-12-19 (fourth pass: compact view, interaction audit)
- Settings: `.claude/settings.json` pre-approves tools, denies push, blocks file access outside the project. Smoke output
  moved to `local/smoke/`.
- New: compact view + reminders panel (D16): `engine/reminders.js` (tested), `ui/game/remind.js`, compact prompts and
  phase track in `play.js`, view choice in the wizard, switch in the tools row.
- Audit (independent agent): 13 interaction groups pass with 63 new tests; fixed Ceaseless/Relentless granularity,
  Accurate stacking, counteract limit timing, Guard interrupt conditions (D17). Unsettled points logged as A1–A7.
- Next: Heavy/Range prompts (A3), automatic Limited booking (A4), tournament tiebreak, strategy tips, real-phone performance.

- 2026-12-19 (fifth pass): Gefechtstisch UI (D18): scoreline, token field, card hand, effects; operative picking moved
  onto the table in both views; smoke drivers updated. Check green, smoke OK (guided, compact, combat).
- Next: real-phone feel of the table with 10+ operative teams; dice animation in the combat assistant; result screen restyle.
- 2026-12-19 (sixth pass): selection limits in the operative picker (D19, tried on the local KTDash sample: 45 of 52
  teams yield limits, the rest are mission packs or irregular texts); compact initiative without dice; overflow now
  scrolls (phase track, card hand, tables, header lines). Imported team content stays English: KTDash has no German.
- Next: German team texts need a source the user owns (own-text paste per team item is not built yet).
- 2026-12-19 (seventh pass): hand as tabs with all cards visible; own team rules text import in the team editor (D20,
  tried on two local German team rules texts: 13 of 13 cards each, all proposals right); team items back in
  "Nicht vergessen" (unused and affordable only); compact setup roll-off without dice; picker blocks over-selection.
- Next: operative names/weapons/abilities in German; reading the PDF directly instead of pasted text.
- 2026-12-19 (eighth pass): PDF reader for own team rules (D21; tried on the four teams in `ressources/`, not in the
  repo: all ploys and equipment proposed correctly, faction rules need the user's eye); `ploys` game option and option
  boxes for core and Lite games; tests for PDF reader, page-to-card text and options. Smoke OK for Approved Ops, core
  and Lite, each with all options and with none.
- Next: map generator as a pre-game tool (agent at work), terrain sets per killzone and tournament maps (research).
- 2026-12-19 (ninth pass): map generator ported from the user's own tool (D22): `#/map`, legend, overlays, own terrain
  set; 16 engine tests, smoke `mapgen` OK at 390 and 320 px. Lite games now start without the teams' ploys.
- Next: terrain sets for official killzones and tournament maps (after research), link from the terrain set-up step.
- 2026-12-19 (tenth pass): official terrain sets (Volkus, Hivesprawl, Octarius, Tomb World with grid mode) and 18
  measured tournament maps in the map generator (D23); link from the terrain set-up step; consistent button line
  breaks. Check green (559 tests), smoke OK incl. `mapgen`.
- Next: card-pack maps of Approved Ops 2026 (raster only), co-op/compound zone models, open questions M1-M6.
- 2026-12-19 (eleventh pass): map rating with Light/Heavy terrain, cover, obscured and Vantage (D24), new ratings
  and overlay, MDF traits as the user plays them; tests `mapgen-sight`. Check green (570 tests), smoke `mapgen` OK.
- Next: Approved Ops 2026 maps from Wahapedia (agent at work), coherent drawing style for all sets, newcomer help.
- 2026-12-19 (twelfth pass): heights, climbing, hatchways/breach points in the map rating (D25); 18 AO 2026 card-pack
  maps and an Armageddon set (D26); newcomer help layer and 22 rule diagrams (D27); weapon rules audit against the
  official Lite Rules and update log (texts sharpened, no engine change, `docs/research/weapon-rules-audit.md`);
  `core/concepts:intervening` set to uncertain (start point of targeting lines only from Wahapedia).
  Check green (662 tests), smoke OK: screens, game, combat, owntext, teamtext, mapgen, mapgen-ao2026, help, diagrams.
- Next: EN Devastating chip format, Seek Light + Vantage hint, head height for Vantage sight, missing heights,
  remaining plug points for term links, open questions A1-A7.
- 2026-12-19 (thirteenth pass, sanity and consistency check): fresh check and all nine smokes green. Fixed: "Base" is
  neuter everywhere (GW: "das Base"); combat step header (diagram button icon-only, title no longer 3-4 lines);
  newcomer tips share one label column; game tools as an even two-column grid; shorter gambit title; hyphenation for
  operative names. New opt-in layout audit: `KT_AUDIT=1` prints multi-line headings, uneven button rows, clipped text
  and displaced icons at every smoke screenshot. All t() keys exist, no hardcoded UI strings found.
- Next: long operative names in the two-column target picker still break mid-word where the browser has no German
  hyphenation; EN Devastating chip format; Seek Light + Vantage hint.
- 2026-12-20: "Kampfunfähig" step before removal (D28): `ui/game/incap.js`, engine fields `survive` / `lastAction`,
  2 engine tests, smoke `incap`. Check green (664 tests), all ten smokes OK. Not covered by a browser test: the same
  step reached from a combat outcome (only damage entered by hand is clicked through).
- 2026-12-20: public repo prepared: README (install and use), start language English (`startLocale`, D29),
  `.gitignore` covers rulebook files and local exports. Devices without a stored language choice now start in English.
- 2026-12-21: team options (D30: chapter-tactic style choices, 7 teams in the KTDash data), Command Re-roll as a hand
  card, token letters derived from the names (`ui/game/marks.js`). New smoke `options`. Fixed: the memo reducer dropped
  other memo fields when one was written. Next: option texts in the own-text import and the roster editor; KTDash
  option `effects` strings (weapon rule changes) are stored but not applied.
- 2026-12-26: `Procfile` and `HOST` for the dev server, so that a launcher can start the app like any other (D31).
  The start by hand is unchanged.
