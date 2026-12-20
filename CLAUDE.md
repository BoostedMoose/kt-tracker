# KT Tracker: Kill Team companion app

A mobile-first, offline-capable web app that walks players through a full game of
**Warhammer Kill Team (current edition) with the current Approved Ops ("Genehmigte Einsätze") mission pack**:
setup → turning points → activations → every action → shooting/fight resolution → scoring.
It tracks state (CP, VP, wounds, orders, tokens), reminds players of the exact rule at the point it applies,
and lets updated rules be imported as data packs. German and English; built for more languages. The app starts in English (`startLocale`), German is the complete fallback locale.

## Golden rules (non-negotiable)

1. **Accuracy beats completeness.** Never invent or "remember" a rule. Every rule entity in `app/data/packs/*.json`
   carries `src` (ids from the pack's `sources[]`) and `confidence` (`verified` | `uncertain` | `unverified`).
   Unverified mechanics are shown in the UI with an "unbestätigt" badge and listed in `docs/OPEN_QUESTIONS.md`.
2. **Precise paraphrase, not copies.** Do not paste long verbatim Games Workshop rules text into the repo.
   Write exact paraphrases with exact numbers, terms and conditions. Official names and short terms are fine.
   Users can import their own full-text packs locally (see `docs/DATA_FORMAT.md`).
   **Never commit faction or datacard data** (operatives, weapons, ploys, faction equipment) to the repo. Kill teams come
   only from the roster editor or a user-triggered import (file / KTDash fetch), stored on-device (decision D5).
   Test fixtures use invented, clearly fictional operatives.
3. **Exact game flow.** The engine models the real sequence (setup steps, strategy phase, firefight phase,
   alternation, counteract, end of turning point, scoring). Where the rules give a choice, the app offers it.
   It never silently decides for the player.
4. **Official German terminology.** Use GW's German terms from `docs/research/german-terms.md`.
   If a term is unverified there, use the best candidate and add it to `docs/OPEN_QUESTIONS.md`.
5. **Run `.\kt.ps1 check` before calling anything done.** A PostToolUse hook already validates every edit under
   `app/data` and `app/src`. If it reports errors, fix them before moving on.

## Commands

Node is portable at `.tools/node/node.exe` (git-ignored; not on PATH). The `kt.ps1` script finds it.

| Command | Purpose |
|---|---|
| `.\kt.ps1 check` | validate + all tests (the definition-of-done gate) |
| `.\kt.ps1 validate` | data/i18n/source integrity (`tools/validate.mjs`) |
| `.\kt.ps1 test` | unit tests (`node --test tests/`) |
| `.\kt.ps1 serve` | dev server on :8080, prints LAN URL for phones |
| `.\kt.ps1 smoke` | headless browser click-through of screens, a full game and a combat (`tools/smoke/`; needs `serve` running and Edge/Chromium). Run it after UI changes: unit tests do not render the DOM |

From Bash: `.tools/node/node.exe tools/validate.mjs`, `.tools/node/node.exe --test tests/`.

## Architecture

- `app/` is the deployable static site: no build step, no runtime dependencies, native ES modules.
  - `app/src/core/`: store (state, persistence, undo), i18n, data loading and pack merging, utilities.
  - `app/src/engine/`: **pure rules logic, no DOM**: game state machine, combat resolution, scoring.
    Everything here is unit-tested from `tests/`.
  - `app/src/ui/`: views and components (DOM only, no rules logic: ask the engine).
  - `app/data/`: `manifest.json`, `packs/<id>.json` (mechanics and structure), `i18n/<lang>/<pack>.json`
    (texts per pack), `i18n/<lang>/ui.json` (UI strings).
  - `app/sw.js` + `manifest.webmanifest` for the offline PWA.
- `tools/`: validator, dev server. `tests/`: `node:test` suites. `docs/`: plan, progress, research, decisions.
- Imported packs (user JSON) merge over the shipped packs by `pack/collection:id` and live in localStorage/IndexedDB.
- No frameworks, no npm dependencies, no bundler. Ask the user before changing that.

## How to work autonomously here

1. Read `docs/PLAN.md` (milestones and checklist) and the tail of `docs/PROGRESS.md`.
2. Take the next unchecked item. Keep changes scoped to it.
3. Rule detail you don't have? Check `docs/research/` first. Still missing: research it (WebSearch/WebFetch, prefer
   official GW sources, then Wahapedia, then reputable community sources) and add findings with URLs to
   `docs/research/`. Still unresolved: mark the entity `uncertain`, log it in `docs/OPEN_QUESTIONS.md`, continue.
   Don't block on it.
4. Engine changes need tests. UI strings go through `t('key')`, never hardcoded.
5. Run `.\kt.ps1 check`. It must be green.
6. Tick the item in `docs/PLAN.md` and append a dated line to `docs/PROGRESS.md` (what changed, what's next, any open questions).
7. Record any architecture or design decision in `docs/DECISIONS.md` (one short entry: context, decision, why).

**Parallelize (user preference):** run independent workstreams as background agents while you work on another.
Give each agent explicit file ownership (no shared files). Only the lead session edits `docs/PLAN.md`, `docs/PROGRESS.md`,
`docs/OPEN_QUESTIONS.md` and makes commits. Agents may see validator-hook errors from other agents' files and should ignore those.

**Ask the user before:** publishing or sharing anything externally, adding dependencies or a build step,
deleting user-facing data or files you didn't create, changing the data-pack format in a breaking way,
pushing to any remote.

**Stay inside this directory (user rule, 2026-12-19):** `.claude/settings.json` pre-approves shell and file tools so work
runs without prompts. Never read, write or run anything outside the project folder. Temporary files go to `local/tmp/`,
smoke screenshots to `local/smoke/` (both git-ignored). The only outside program is the headless browser the smoke
harness starts. Do not kill processes you did not start.

**Git:** standing permission (granted 2026-12-19) to make **local commits** at milestones or meaningful checkpoints,
only with `.\kt.ps1 check` green. Message format: `M<n>: <what>`. Push to `origin` (public GitHub repo) only when the user explicitly asks. Never commit `local/` or `.tools/`.

## Detailed rules
Path-scoped rules in `.claude/rules/` load automatically: `rules-data.md` (packs/sources),
`engine.md`, `ui-design.md`, `i18n.md`.
