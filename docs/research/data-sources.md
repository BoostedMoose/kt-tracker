# Kill Team (2024 edition / "KT24" / KT3) – open data sources research

Researched 2026-12-19. All dates and sizes below were checked directly (GitHub API, raw downloads, HTTP headers) unless marked otherwise.

## TL;DR

| Source | Format | KT24 coverage | Last updated | License | Browser fetch (CORS) |
|---|---|---|---|---|---|
| **KTDash `ktdash-v4-public/prisma/seed-data.json`** | JSON, normalised tables | **56 teams** (incl. Nobz Mob, Legion of the Damned, Exodite Dragon Masters, Nemesis Operatives) | **2026-12-13** | No license file; README asks for credit. Rules text © GW | **Yes**: raw.githubusercontent.com sends `Access-Control-Allow-Origin: *` |
| KTDash `killteamjson/kt24_v4.json` | JSON, nested tree | 52 teams | 2026-05-31 (**stale**) | No license file; README asks for credit | Yes (raw.githubusercontent.com) |
| KTDash live API `ktdash.app/api/killteams?full=Y` | JSON, nested (same shape as kt24_v4) | 56 teams | Live | README: "If you use the KTDash API… disclose so clearly and prominently" | **No**: no ACAO header. You'd need a proxy or a manual download |
| BSData `wh40k-killteam` | BattleScribe XML (.gst/.cat) | – | **Removed**: named in the GW DMCA notice of 2026-11-12 | – | – |
| Guil-Lima `kill-team-new-recruit` (BSData-derived fork) | BattleScribe XML | 45 teams | 2026-12-17 | No license; "community paraphrase" text, machine-translated from Spanish | Yes (raw.githubusercontent.com) |
| Wahapedia `kill-team3` | HTML only | Full | Live | No KT export. 40k/AoS exports only | No ACAO; scraping only |
| Official "Kill Team: The App" (GW) | Proprietary | Full | Live | GW proprietary | No export (print/share only) |

**Recommendation:** make your own compact **`ktpack` JSON** the app's only native import format (schema below). Ship a **KTDash adapter**, in-app or as a small Node script, that converts `seed-data.json` (preferred) or the `kt24_v4.json` / `?full=Y` nested shape into `ktpack`. Don't bundle or host GW rules text yourself; the user imports a file they fetched. Optionally add a BattleScribe `.cat` adapter later.

---

## 1. KTDash (ktdash.app), by vjosset

KTDash is the most complete and actively maintained structured KT24 dataset. One schema is used in three places.

### 1a. `vjosset/ktdash-v4-public`, `prisma/seed-data.json` (best source)

- Repo: https://github.com/vjosset/ktdash-v4-public (Next.js + Prisma + MySQL; forked from vjosset/ruinstars)
- File: https://raw.githubusercontent.com/vjosset/ktdash-v4-public/main/prisma/seed-data.json (≈2.8 MB)
- Recent commits touching the file:
  - 2026-12-13 "LIl cleanups"
  - 2026-12-10 "Update seeding data with new Nobz and Legion of the Damned teams"
  - 2026-12-05 "Update seeding data with latest data and errata"
- License: **none** (GitHub API `license: null`, no LICENSE file), so by default all rights are reserved. The game text itself is GW's.
- CORS: served by raw.githubusercontent.com with `Access-Control-Allow-Origin: *` and `Cache-Control: max-age=300`, so a browser/PWA can `fetch()` it directly.
- Encoding: clean UTF-8 with curly apostrophes and no U+FFFD.
- Shape: one object holding flat, normalised tables linked by string IDs:

```
factions[10]        {factionId, factionName, description}
killteams[56]       {killteamId:"IMP-KAS", factionId:"IMP", seq, killteamName, description, composition (markdown),
                     archetypes:"Security/Seek And Destroy", isPublished, userId, defaultRosterId}
optypes[577]        {opTypeId:"IMP-KAS-SGT", killteamId, seq, opTypeName, MOVE:"6\"", APL:3, SAVE:"4+", WOUNDS:9,
                     keywords:"KASRKIN, IMPERIUM, ASTRA MILITARUM, LEADER, SERGEANT", basesize:28, nameType}
weapons[1698]       {wepId:"IMP-KAS-SGT-PP", opTypeId, seq, wepName:"Plasma Pistol", wepType:"R"|"M"|"E", isDefault}
weaponprofiles[1949]{wepprofileId:"IMP-KAS-SGT-PP-1", wepId, seq, profileName:"Supercharge",
                     ATK:"4", HIT:"3+", DMG:"4/5", WR:"Rng 8\", Hot, Lethal 5+, Prc1"}
abilities[1781]     {abilityId, opTypeId, abilityName, description (markdown), AP:null|0|1|2, isFactionRule:bool}
options[364]        {optionId, opTypeId, seq, optionName, description, effects:"W|+1" | "weptype:M|SR:Severe"}
ploys[407]          {ployId, killteamId, seq, ployType:"S"|"F", ployName, description, effects}
equipments[200]     {eqId, killteamId, seq, eqName, description, effects:"ADDWEP:Choppa|M|3|3+|4/5|" | "wepid:AOB|ATK:+1"}
weaponrules[45]     {code:"LETHAL_", ruleName:"Lethal _", description}      <- glossary, "_" = parameter
users, rosters, ops  <- KTDash app data (prebuilt rosters); ignore
```

Semantics to know when you map it:
- **Unique actions** are `abilities` with a non-null `AP`; passive abilities have `AP:null`.
- **Faction rules** are `abilities` with `isFactionRule:true`, **copied onto every operative**. Dedupe them by name to get team-level faction rules.
- **Weapon rules** (`WR`) is a free-text, comma-separated string of abbreviations: `Rng 8"`, `Lethal 5+`, `Prc1`, `PrcCrit1`, `Dev3`, `Hvy(Dash)`, `Lim1`, `Tor 1"` / `Tor1"` (spacing is inconsistent), `Blast 2"`, `Sat`, `Rnd`, `Sil`, `Seek Light`, `Acc1`. A leading `*` (`*Poison`, `*Blaze`) means a team-specific rule defined in the team's abilities. Most-used values in the dataset: `Rng 8"` 258, `Lethal 5+` 202, `Prc1` 178, `Rnd` 108, `Sat` 84.
- `DMG` is `"normal/crit"`. `MOVE` includes the `"` symbol and `SAVE` includes `+`.
- `effects` strings are a KTDash-specific mini-DSL, used to apply equipment and options to stat blocks. Useful but undocumented.
- Universal equipment is **not** in `seed-data.json`; KTDash injects it at runtime. It does appear in the API/`kt24_v4` dump as `UNIVERSAL-UE-*` items on each team.

### 1b. `vjosset/killteamjson`, `kt24_v4.json`

- Repo: https://github.com/vjosset/killteamjson ("JSON Dataset for Killteam 2024", 22★, created 2021-11)
- Files: `kt24_v4.json` (9.2 MB, current); `kt24_deprecated.json`, `kt21_deprecated.json`, `compendium*.json` (old)
- Last commit 2026-05-31 ("Big fixes and updates, plus basesize cleanup"). **52 teams**, so it's missing Exodite Dragon Masters, Legion of the Damned, Nobz Mob and Nemesis Operatives. It is behind the seed file.
- License: none. README: *"If you are using this dataset for your own applications, please give the appropriate credit. These teams take hours to load."*
- CORS: yes (raw.githubusercontent.com).
- Shape: an array of kill teams with everything nested (`opTypes[].weapons[].profiles[]`, `opTypes[].abilities[]`, `opTypes[].options[]`, `ploys[]`, `equipments[]`). Field names match the seed file. Extra baggage: `defaultRoster`, and `spotlightRosters[]` (317 per team for AoD), which includes **other users' usernames**. Strip these on import. In this file `ployType` uses `T` for firefight; the seed file uses `F`.

Example operative (trimmed, from kt24_v4.json):

```json
{
  "opTypeId": "IMP-KAS-SGT", "killteamId": "IMP-KAS", "seq": 1,
  "opTypeName": "Kasrkin Sergeant",
  "MOVE": "6\"", "APL": 3, "SAVE": "4+", "WOUNDS": 9,
  "keywords": "KASRKIN, IMPERIUM, ASTRA MILITARUM, LEADER, SERGEANT",
  "basesize": 28,
  "weapons": [{
    "wepId": "IMP-KAS-SGT-PP", "wepName": "Plasma Pistol", "wepType": "R", "isDefault": false,
    "profiles": [
      {"wepprofileId": "IMP-KAS-SGT-PP-0", "seq": 0, "profileName": "Standard",
       "ATK": "4", "HIT": "3+", "DMG": "3/5", "WR": "Rng 8\", Prc1"},
      {"wepprofileId": "IMP-KAS-SGT-PP-1", "seq": 1, "profileName": "Supercharge",
       "ATK": "4", "HIT": "3+", "DMG": "4/5", "WR": "Rng 8\", Hot, Lethal 5+, Prc1"}
    ]
  }],
  "abilities": [
    {"abilityId": "IMP-KAS-SGT-A-RF", "abilityName": "Rapid Fire", "AP": null,
     "description": "Each friendly KASRKIN operative that doesn't perform an action in which it moves ...",
     "isFactionRule": false}
  ],
  "options": []
}
```

### 1c. KTDash live API

- `https://ktdash.app/api/killteams` returns a team list (~97 KB). The README notes it can include homebrew teams; 0 homebrew teams were returned today.
- `https://ktdash.app/api/killteams?full=Y` returns all teams with full detail (~3.4 MB, 56 teams, same nested shape as kt24_v4).
- `https://ktdash.app/api/killteams/IMP-KAS` returns one team (~57 KB).
- **CORS: not usable from the browser.** Both GET and OPTIONS preflight return no `Access-Control-Allow-Origin`. The user would have to download the file manually, or you'd need a proxy, which goes against your offline/local goal.
- Terms: README says *"If you use the KTDash API in your own projects or apps, please disclose so clearly and prominently."*

---

## 2. Wahapedia, Kill Team (`wahapedia.ru/kill-team3/`)

- Full KT24 coverage: core rules, universal equipment, all kill teams by faction, mission packs (Approved Ops 2025/2026), Nemesis Operatives.
- **No data export for Kill Team.** `/kill-team3/the-rules/data-export` returns 404. The 40k export page says *"For now export data is being done for the 40k and AoS"*. The 40k/AoS exports are pipe-delimited CSVs linked by IDs, documented in `Export Data Specs.xlsx`. The page only asks for a credit ("powered by Wahapedia"); there's no formal license.
- Pages are HTML (`/kill-team3/kill-teams/{slug}`), with no `Access-Control-Allow-Origin`. You could only scrape them server-side. Not recommended: the HTML is fragile, and you'd be copying GW text.
- Freshness: live, no update date shown.

## 3. BattleScribe / New Recruit (BSData)

- **`BSData/wh40k-killteam` no longer exists (HTTP 404).** It is explicitly listed in Games Workshop's DMCA notice of **2026-11-12** (https://github.com/github/dmca/blob/master/2026/11/2026-11-12-warhammer.md), alongside wh40k-11e, horus-heresy-3rd-edition, age-of-sigmar-4th, mordheim and others. BSData then took down its entire GitHub org (the org endpoint returns 404). GW's complaint centred on **official rules text** in the data files.
- Before the takedown, the repo had monthly release threads; the last one seen in the mirror is October 2024, with a `2024 - Kill Team.gst` plus a `.cat` file per team. New Recruit has since said it shows its own rules descriptions instead of official text for affected games.
- **Surviving derivative:** https://github.com/Guil-Lima/kill-team-new-recruit (forked from `jersonleonel33-crypto/kill-team-new-recruit-espanol`). It has 45 `.cat` files plus `2024 - Kill Team.gst`, last commit 2026-12-17, no license, 0★. The README says the text is a *"community paraphrase, not official Games Workshop wording"* translated back from Spanish (with Copilot), and it marks Legion of the Damned as homebrew. Treat its quality and longevity as low.
- Format: BattleScribe XML with namespace `http://www.battlescribe.net/schema/catalogueSchema`. Data lives in nested `selectionEntry` → `profiles/profile[@typeName]` → `characteristics/characteristic[@name]`, with `typeId` GUIDs defined in the `.gst`. Profile types: `Operative` (APL, Move, Save, Wounds), `Weapons` (ATK, HIT, DMG, WR), `Abilities` (Ability), `Unique Actions` (Unique Action; AP is embedded in the name, e.g. `"TACTICAL ORDER (0AP)"`), `Equipment`, `Psychic Power`. Example:

```xml
<profile name="KASRKIN SERGEANT" typeName="Operative" typeId="5156-3fb9-39ce-7bdb">
  <characteristics>
    <characteristic name="APL">3</characteristic>
    <characteristic name="Move">6"</characteristic>
    <characteristic name="Save">4+</characteristic>
    <characteristic name="Wounds">9</characteristic>
  </characteristics>
</profile>
<profile name="Combat dagger" typeName="Weapons">
  <characteristics>
    <characteristic name="ATK">3</characteristic><characteristic name="HIT">4+</characteristic>
    <characteristic name="DMG">3/4</characteristic><characteristic name="WR">-</characteristic>
  </characteristics>
</profile>
```

- This format can be parsed client-side with `DOMParser`, but it is verbose and built for list construction (constraints, entryLinks, GUID cross-refs). Ploys and faction rules are modelled loosely as `rule`/`profile` entries. It's a poor fit for a datacard/tracker app, and the main upstream is gone.

## 4. Other GitHub datasets (searched `killteam`, `kill-team`, `kill team 2024`, `killteam json`, `kt24`)

- `OA-Guxue8/kt-helper`: per-team `data/teams/<slug>/team.json` plus `gw-weapons.json` and Chinese translations; a handful of teams; no license. Niche.
- `Mr-Kothy/kt-arena`: a private-use rules engine; data is embedded in client JS (`models-data.js`). Not a reusable dataset.
- `Hantick/kill-team-datacard-generator` (MIT): has a `sample-team.json` datacard shape, but it's a single sample and not a dataset.
- `jmegner/KT21Calculator` (Unlicense), `ArtificialAnaleptic/kt24DCG` (MIT), `krones9000/KT24CheatSheet`: tools, not team datasets.
- `HoopyFreud/killteamjson`: fork of the 2021 KTDash data, stale (2022).
- Curated list: https://github.com/spilth/awesome-kill-team-24 (CC0) points to KTDash, KTCards, kttools.app, and none others as data sources.

Nothing else comes close to KTDash in coverage or freshness.

## 5. Official "Kill Team: The App" (Games Workshop)

- iOS: https://apps.apple.com/app/id6479447973; Android: `com.gamesworkshop.kt3`. It's a free rules reference with downloadable team rules and favourites. Warhammer Community says you can "print and share directly from your app".
- **No documented data export or API.** Content is proprietary and can't be used as an import source. The third-party KTCards app has a JSON export, but only for maps.

---

## Legal / IP notes (matters for design)

- All of the rules text (abilities, ploys, equipment, weapon-rule descriptions) is GW copyright, whatever the source. GW is actively enforcing: the 2026-11-12 DMCA named `wh40k-killteam`, and a fan "Kill Team Battlekit" site was reportedly taken down earlier. Stats and numbers are lower-risk than prose, but GW's notices target the whole data files.
- KTDash datasets have no license (all rights reserved by default) but invite use with credit.
- **Design implication:** ship the app with **no bundled GW content**, or only a tiny hand-written demo team. Let the user import a file themselves (local file picker or a URL they paste), and store it in IndexedDB. Credit KTDash in the import UI when its adapter is used. Don't run a public mirror or proxy of the data. A personal, offline, import-your-own-file app is the lowest-risk pattern.

---

## Recommendation

1. **Native format: your own `ktpack` JSON** (below). It's small, versioned, and doesn't depend on any one upstream, so if KTDash changes or disappears, users can still hand-edit or generate packs.
2. **Adapter #1 (must-have): KTDash → ktpack.** Accept either:
   - `seed-data.json` (flat tables; freshest at 2026-12-13; CORS-fetchable from raw.githubusercontent.com), or
   - the nested shape (`kt24_v4.json` or a manually downloaded `ktdash.app/api/killteams?full=Y`).

   Detect which one by shape: an object with `optypes` + `weaponprofiles` means seed; an array with `opTypes` means nested. You could even offer a one-tap "Update from KTDash (GitHub)" that fetches seed-data.json, converts it, and caches it offline. Mind the IP note above: that is the user's action, not data you host.
3. **Adapter #2 (optional, later): BattleScribe `.cat`/`.gst`** via DOMParser. It covers New Recruit-style community data if it resurfaces. Low priority.
4. Skip Wahapedia (no export, no CORS, scraping fragile) and the official app (no export).

---

## Proposed `ktpack` schema (v1)

Design goals: one file holds 1..N teams; merge on import by stable `id` (reuse KTDash IDs for interop); numbers are numbers; weapon rules are compact parseable tokens; stats are kept separate from text; there's room for errata versioning.

```jsonc
{
  "format": "ktpack",
  "formatVersion": 1,
  "id": "ktdash-2026-12-13",            // pack id; re-import with same id = replace
  "name": "KTDash export",
  "edition": "kt24",
  "updated": "2026-12-13T01:45:11Z",     // source data date (for "newer pack available")
  "rulesVersion": "Balance Dataslate Q4 2026",   // optional, free text
  "source": { "name": "KTDash", "url": "https://github.com/vjosset/ktdash-v4-public", "credit": "Data © Games Workshop; compiled by KTDash" },

  // Glossary for weapon-rule tokens; "x" marks a parameter. Packs may extend/override.
  "weaponRules": [
    { "id": "lethal", "name": "Lethal", "param": "x+", "text": "..." },
    { "id": "rng",    "name": "Range",  "param": "x\"", "text": "..." },
    { "id": "hvy",    "name": "Heavy",  "param": "variant", "text": "..." }
  ],

  "universalEquipment": [ { "id": "UNIVERSAL-UE-MN", "name": "Mines", "qty": "x1", "text": "..." } ],

  "teams": [{
    "id": "IMP-KAS",
    "name": "Kasrkin",
    "faction": "Imperium",
    "archetypes": ["Security", "Seek and Destroy"],
    "composition": "markdown...",
    "factionRules": [ { "id": "IMP-KAS-FR-SAA", "name": "Skills at Arms", "text": "markdown..." } ],
    "operatives": [{
      "id": "IMP-KAS-SGT",
      "name": "Kasrkin Sergeant",
      "apl": 3, "move": 6, "save": 4, "wounds": 9,          // move in inches, save as N for "N+"
      "keywords": ["KASRKIN", "IMPERIUM", "ASTRA MILITARUM", "LEADER", "SERGEANT"],
      "base": 28,
      "weapons": [{
        "id": "IMP-KAS-SGT-PP",
        "name": "Plasma pistol",
        "type": "R",                                       // R | M (E = equipment-granted)
        "default": false,
        "profiles": [
          { "name": "Standard",    "atk": 4, "hit": 3, "dmg": [3, 5], "wr": ["rng:8", "prc:1"] },
          { "name": "Supercharge", "atk": 4, "hit": 3, "dmg": [4, 5], "wr": ["rng:8", "hot", "lethal:5", "prc:1"] }
        ]
      }],
      "abilities": [ { "id": "IMP-KAS-SGT-A-RF", "name": "Rapid Fire", "text": "markdown..." } ],
      "actions":   [ { "id": "IMP-KAS-SGT-TO",   "name": "Tactical Order", "ap": 0, "text": "markdown..." } ],
      "options":   [ { "id": "...", "name": "...", "text": "...", "effects": "W|+1" } ]   // optional, raw KTDash DSL passthrough
    }],
    "ploys": {
      "strategy":  [ { "id": "IMP-KAS-S-CS", "name": "Clearance Sweep", "cp": 1, "text": "markdown..." } ],
      "firefight": [ { "id": "IMP-KAS-F-GNG", "name": "Give No Ground", "cp": 1, "text": "markdown..." } ]
    },
    "equipment": [ { "id": "IMP-KAS-FG", "name": "Foregrip", "text": "markdown...", "effects": "" } ],
    "teamRules": [ { "id": "...", "name": "Poison", "text": "..." } ]   // "*Poison"-style team-specific weapon rules -> wr token "*poison"
  }]
}
```

Weapon-rule token grammar: `id[:value]`, lowercase. Examples: `lethal:5`, `prc:1`, `prccrit:1`, `dev:3`, `dev:3@1` (1" Devastating 3), `blast:2`, `tor:1`, `rng:8`, `hvy:dash`, `hvy:repos`, `lim:1`, `acc:1`, `sat`, `rending`, `severe`, `silent`, `shock`, `stun`, `hot`, `brutal`, `balanced`, `ceaseless`, `relentless`, `punishing`, `seek`, `seek:light`, `psychic`. A `*` prefix means a team-specific rule looked up in `teams[].teamRules`. Unknown tokens should be displayed verbatim, never rejected.

Mapping from KTDash (seed-data.json or nested):

| ktpack | KTDash |
|---|---|
| `team.id/name/composition` | `killteamId / killteamName / composition` |
| `team.faction` | `factions[factionId].factionName` |
| `team.archetypes` | `archetypes.split("/")` |
| `operative.*` stats | `APL`; `parseInt(MOVE)`; `parseInt(SAVE)`; `WOUNDS`; `basesize`; `keywords.split(/,\s*/)` |
| `weapon` | `weapons` (+ `weaponprofiles` joined on `wepId`, sorted by `seq`) |
| `profile.atk/hit/dmg` | `+ATK`, `parseInt(HIT)`, `DMG.split("/").map(Number)` |
| `profile.wr` | `WR.split(/,\s*/)`, normalised via an alias table (`Prc1`→`prc:1`, `Tor1"`/`Tor 1"`→`tor:1`, `Rnd`/`Rending`→`rending`, `Sil`→`silent`, `Hvy(Dash)`→`hvy:dash`, …). Seed `weaponrules[].code` already lists the aliases (`PRC_`, `PIERCING _`, `SIL`, `SILENT`…) |
| `factionRules` | `abilities.filter(isFactionRule)`, deduped by `abilityName` across the team's operatives |
| `abilities` | `abilities.filter(a => !a.isFactionRule && a.AP == null)` |
| `actions` | `abilities.filter(a => a.AP != null)` → `{ap: AP}` |
| `ploys.strategy / firefight` | `ploys` with `ployType == "S"` / `"F"` (or `"T"` in kt24_v4) |
| `equipment` | `equipments` where id doesn't start `UNIVERSAL-`; those go to `universalEquipment` (deduped) |
| `weaponRules` | `weaponrules` (dedupe aliases by `ruleName`) |
| `ploy.cp`, `equipment.qty` | not in KTDash: default `cp` to 1; parse `qty` from the name suffix, e.g. `"Mines (x1)"` |
| drop | `users`, `rosters`, `ops`, `defaultRoster`, `spotlightRosters`, `isActivated`, `currWOUNDS`, `opName` |

Import behaviour suggestions: validate with a JSON Schema (Ajv) and show a diff summary (teams added / updated / unchanged by `updated`). Store the pack in IndexedDB keyed by `pack.id` + `team.id`. Keep old pack versions so in-progress games don't change mid-battle. Allow single-team packs so users can patch errata by hand.

---

## Sources

- KTDash app: https://ktdash.app/ · repo: https://github.com/vjosset/ktdash-v4-public · seed: https://raw.githubusercontent.com/vjosset/ktdash-v4-public/main/prisma/seed-data.json
- killteamjson: https://github.com/vjosset/killteamjson
- KTDash API: https://ktdash.app/api/killteams?full=Y
- GW DMCA notice (2026-11-12): https://github.com/github/dmca/blob/master/2026/11/2026-11-12-warhammer.md
- Coverage: https://frontlinegaming.org/2026/11/13/gw-dmca-hits-the-backbone-of-unofficial-warhammer-army-builders/ · https://spikeybits.com/gw-hits-bsdata-with-dmca-notices-37-warhammer-repos-gone/ · https://www.wargamer.com/warhammer-40k/new-recruit-rules-rewrite
- BSData KT issue mirror: https://issues.ecosyste.ms/hosts/GitHub/repositories/bsdata%2Fwh40k-killteam/issues
- Guil-Lima fork: https://github.com/Guil-Lima/kill-team-new-recruit
- Wahapedia KT: https://wahapedia.ru/kill-team3/nav.html · 40k export page: https://wahapedia.ru/wh40k11ed/the-rules/data-export
- Official app: https://apps.apple.com/app/id6479447973 · https://www.warhammer-community.com/en-gb/articles/xfV8vUOg/download-the-kill-team-app-and-faction-rules-today/
- Awesome list: https://github.com/spilth/awesome-kill-team-24
