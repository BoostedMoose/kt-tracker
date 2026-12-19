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
