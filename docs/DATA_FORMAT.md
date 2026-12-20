# Data pack format (schema 1)

## Files
```
app/data/manifest.json              { schema, defaultLocale, startLocale?, locales[], packs[] }
app/data/packs/<packId>.json        mechanics + structure
app/data/i18n/<lang>/<packId>.json  texts for that pack
app/data/i18n/<lang>/ui.json        UI strings
```

## Pack
```jsonc
{
  "id": "core",                       // kebab-case, = filename
  "kind": "rules",                    // rules | mission | killteam
  "version": "2026.12",               // pack content version
  "baseline": "Kill Team (2024) + Rules Commentary 2026-xx",
  "sources": [
    { "id": "core-pdf", "kind": "official", "title": "Kill Team Core Rules", "url": "https://…", "date": "2024-09" }
  ],
  "collections": {
    "<collection>": [
      {
        "id": "reposition",           // unique in collection, kebab-case
        "src": ["core-pdf#p12"],      // required, ids from sources[] (+ optional #locator)
        "confidence": "verified",     // verified | uncertain | unverified
        "note": "…",                  // optional: why uncertain, disagreements
        "changed": "2026-03",         // optional: last rules change affecting this entity
        "ref": "core/actions:dash",   // optional cross-refs (validated)
        "...": "structured mechanics (ap, params, conditions, steps …)"
      }
    ]
  },
  "i18n": { "de": { } }               // optional inline texts (for user-imported single-file packs)
}
```

## Texts
```jsonc
// app/data/i18n/de/core.json
{ "actions": { "reposition": { "name": "…", "short": "one-liner for buttons/tooltips", "text": "full precise paraphrase (markdown-lite)" } } }
```

## Merging (runtime)
Shipped packs load first. Imported packs (localStorage/IndexedDB) apply on top: same `pack/collection:id` →
shallow-merge the entity (import wins). New ids are added. `"retired": true` hides an entity.
An imported pack with a new `id` is added as a separate pack.

Collections are defined as the packs are written (M2). Document each collection's mechanics fields here when introduced.

### Collection `glossary` (core pack)
One entity per game term: the canonical German term ↔ the English term (source: `docs/research/german-terms.md`).
```jsonc
{ "id": "apl",                              // kebab-case English
  "src": ["gw-lite-de"], "confidence": "uncertain", "note": "why uncertain",
  "abbr": { "de": "APG", "en": "APL" },     // optional, keyed by locale (abbreviations differ per language)
  "ref": "core/stats:apl" }                 // optional, the rule entity the term names (may point into another pack)
```
Texts: `glossary.<id>.name` = the term in that language, `short` = one-line explanation. No `text`.
`confidence: verified` means the German term was seen in an official GW German source; anything inferred is `uncertain` with a `note`.
The rules browser shows the term in every locale plus abbreviations side by side, and finds entries by either language
or abbreviation. The validator checks the `abbr` shape (locales must be listed in the manifest).

## Official-text overlay (D6), local only
An overlay replaces **display text only** with official text from material the user owns. It never changes mechanics,
is stored on-device (IndexedDB, falling back to localStorage), is never exported, and is never committed.
```json
{
  "id": "my-core-text",
  "kind": "overlay",
  "local": true,
  "target": "core",
  "i18n": { "de": { "actions": { "dash": { "name": "…", "text": "…", "steps": { "<stepId>": { "name": "…", "text": "…" } } } } } }
}
```
Each field is optional. Missing fields fall back to the pack's paraphrase. The UI shows a badge "Offizieller Text · aus deinem Besitz".

## Kill team pack (`ktpack`, format version 1), user data only (D5)
Kill teams are **never** shipped or committed. They come from the roster editor or a user-triggered import and are stored
on-device. Fixtures in tests use invented operatives. Schema (proposal source: `docs/research/data-sources.md`):
```jsonc
{
  "format": "ktpack", "formatVersion": 1,
  "id": "my-teams",                 // re-import with the same id replaces
  "name": "…", "updated": "2026-12-13T00:00:00Z",
  "source": { "name": "KTDash", "url": "…", "credit": "…" },   // optional
  "teams": [{
    "id": "my-team", "name": "…", "faction": "…", "archetypes": ["security", "recon"],   // ids of approved-ops archetypes
    "composition": "markdown", "factionRules": [{ "id", "name", "text" }],
    "operatives": [{
      "id": "my-op", "name": "…", "apl": 2, "move": 6, "save": 4, "wounds": 8,   // move in inches, save N = "N+"
      "keywords": ["…"], "base": 28, "max": 1,                                    // max: optional selection limit
      "weapons": [{ "id": "…", "name": "…", "type": "R",                          // R ranged | M melee
        "profiles": [{ "name": "", "atk": 4, "hit": 3, "dmg": [3, 4], "wr": ["range:8", "piercing:1"] }] }],
      "abilities": [{ "id", "name", "text" }], "actions": [{ "id", "name", "ap": 1, "text" }],
      "killOpIgnore": false                                                       // optional, from team rules
    }],
    "ploys": { "strategy": [{ "id", "name", "cp": 1, "text" }], "firefight": [{ "id", "name", "cp": 1, "text" }] },
    "equipment": [{ "id", "name", "text" }],
    "teamRules": [{ "id": "poison", "name": "…", "text": "…" }]                    // targets of "*poison" tokens
  }]
}
```
**Weapon rule tokens** use the ids of `core/weaponRules` (`app/src/engine/weapon-rules.js` parses them):
`accurate:1`, `balanced`, `blast:2`, `brutal`, `ceaseless`, `devastating:3` / `devastating:3@1` (1" Devastating 3),
`heavy` / `heavy:dash`, `hot`, `lethal:5`, `limited:1`, `piercing:1`, `piercing-crits:1`, `punishing`, `range:8`,
`relentless`, `rending`, `saturate`, `seek`, `seek-light`, `severe`, `shock`, `silent`, `stun`, `torrent:1`.
`*name` = team-specific rule (looked up in `teamRules`). Unknown tokens are kept and shown verbatim, never dropped.
Adapters (e.g. KTDash) map their aliases (`Prc1`, `Tor 1"`, `Sil`, …) to these tokens.
