---
paths:
  - "app/data/**"
  - "docs/research/**"
  - "docs/OPEN_QUESTIONS.md"
---

# Rules data: accuracy and sourcing

- Each pack (`app/data/packs/<id>.json`) declares `sources[]`: `{ id, title, url?, date?, kind: official|wahapedia|community }`.
  Every entity has `src: ["<sourceId>#<page-or-section>"]` and `confidence`.
- `verified` means an official GW source, or two independent reputable sources agree, with exact values confirmed.
  `uncertain` means one non-official source, or sources disagree (write the disagreement in `note`).
  `unverified` means a placeholder from memory. It must be in `docs/OPEN_QUESTIONS.md` and must not stay long.
- Keep mechanics (numbers, AP costs, timings, conditions, keywords) in the pack as **structured fields**, so the engine
  can use them. Prose goes in `i18n/<lang>/<pack>.json` as `{ name, short?, text }`.
- Paraphrase precisely: keep every number, condition, exception and timing word ("until the end of the activation",
  "once per turning point", "in the Firefight phase"). Drop nothing that changes the outcome. No long verbatim GW text.
- Rule updates (Balance Dataslate, Rules Commentary, new Approved Ops season): add a new source, update the entity,
  set `changed: "<YYYY-MM>"` and keep the old value in `history[]` if a game in progress may need it.
- Prefer exact terms from the official German rules (`docs/research/german-terms.md`). German texts address the
  player with "du"/imperative, as GW's German rules do.
- Never delete an entity id that saved games may reference. Mark it `"retired": true` instead.
