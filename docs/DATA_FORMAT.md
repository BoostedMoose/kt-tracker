# Data pack format (schema 1)

## Files
```
app/data/manifest.json              { schema, defaultLocale, locales[], packs[] }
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
