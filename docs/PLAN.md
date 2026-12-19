# Plan

Milestones run in order. Within a milestone, items can be parallelized. Tick `[x]` when done and `.\kt.ps1 check` is green.
Each item should be finishable in one focused work session. Split it if it isn't.

## M0 Harness
- [x] Portable Node in `.tools/node`, `kt.ps1` runner, `package.json` (ESM, no deps)
- [x] `tools/validate.mjs` (JSON, ids, sources, confidence, i18n coverage, refs, UI keys, JS syntax) + PostToolUse hook
- [x] `tools/serve.mjs` LAN dev server
- [x] CLAUDE.md, `.claude/rules/*`, `.claude/settings.json` permissions
- [x] docs: PLAN, PROGRESS, OPEN_QUESTIONS, DECISIONS, DATA_FORMAT
- [x] git init + `.gitignore` (commits only with user permission)

## M1 Research consolidation
- [x] Move research outputs into `docs/research/` (core-rules, approved-ops, german-terms, data-sources)
- [x] Reconcile conflicts between sources and record each unresolved point in OPEN_QUESTIONS
- [x] Confirm the current edition/season baseline in DECISIONS (D8): KT 2024 core + AO 2026 + Dec 2026 update logs
      (this edition has no Balance Dataslate / Rules Commentary; changes come as Update Logs)

## M2 Data packs (structure + German text, sources on everything)
- [x] `core` pack: game sequence, TP structure, phases, orders, operative stats, injured, control range, distances
- [x] `core`: universal actions (AP, conditions, restrictions) + movement/terrain/visibility/cover/obscured
- [x] `core`: shooting + fight procedures as step lists (engine-readable)
- [x] `core`: all weapon rules with parameters
- [x] `core`: universal ploys, universal equipment, markers/tokens
- [x] `approved-ops-2026` pack: setup sequence, killzones, crit ops, tac ops (by archetype), kill op table, primary op, VP caps
- [x] `glossary` collection (de canonical terms ↔ en)
- [x] `en` texts for everything (may trail German)

## M3 Engine (pure, tested)
- [x] Game state model + serialization + undo stack
- [x] Setup sequence state machine driven by the mission pack's step list
- [x] Turning point machine: initiative, ready, CP gain, strategic gambit alternation/passing, firefight alternation, counteract, end of TP
- [x] Activation: order, AP budget with APL modifiers (cap rules), available actions filtered by conditions, action log
- [x] Shooting resolver: valid-target checklist, dice in (manual or rolled), weapon rules, cover/obscured, save allocation (suggested optimum), damage
- [x] Fight resolver: dice in, weapon rules, alternate strike/block with suggestions
- [x] Wounds/injured/incapacitated, kill grade, VP per op per TP, primary op, end-of-game totals
- [ ] Tournament ranking tiebreak (approved-ops rules:tournament-ranking), only for an optional event mode

## M4 UI
- [x] Shell: theme, layout, bottom nav, sheets/modals, store wiring, i18n loading, error boundary
- [x] Home: new game / continue / rules / teams / settings (game/teams screens are placeholders until built)
- [x] Roster editor: kill team + operatives + weapons (manual entry with weapon-rule pickers) + JSON import
- [x] New-game wizard (click-through Approved Ops setup incl. secret selections)
- [x] Game screen: TP/phase header, both teams' operative cards, activation flow, action picker with rule hints
- [x] Combat assistant (shoot/fight) with step-by-step guidance
- [x] Scoreboard + end-of-game summary
- [x] Rules browser: search, categories, glossary, "unbestätigt" badges, source links
- [x] Settings: language, dice mode (physical/virtual), import/export packs and saves, reset

## M5 Offline / quality
- [x] Service worker precache + update flow; installable manifest + icons
- [x] a11y pass (contrast measured, focus rings, 44 px targets, spoken stepper labels)
- [ ] Performance pass on a real low-end phone
- [x] Scripted playtest scenarios as engine tests (full game smoke) + headless browser smoke (`.\kt.ps1 smoke`)
- [x] Lite Rules mode (official Kurzregeln) next to Approved Ops and core-only
- [x] Compact view (phases, turn order, reminders) next to the guided view; reminders panel in both (D16)
- [x] Rules-interaction audit of the combat engine: 13 interaction groups with tests (`combat-interactions.test.mjs`)

## M6 Kill team data
- [x] Importer for the best community data format (see `docs/research/data-sources.md`)
- [x] Faction rules / ploys / equipment per kill team surfaced in-game (team sheet, datacard actions in the activation)

- [x] Official-text overlay (D6): `kind: "overlay"` local-only packs, display swap + badge, excluded from exports
- [x] Overlay capture (a): paste-from-phone-OCR flow per entity with review screen (rule detail page)
- [ ] (only if needed, ask user first) in-app camera OCR (D6c)

## M7 Polish
- [ ] Strategy tips layer (non-rules, clearly labelled)
- [x] English localization complete
