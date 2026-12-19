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
