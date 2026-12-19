# Killzone terrain heights (research for the map generator: Vantage, climbing, seeing over)

Researched 2026-12-19; every URL accessed on that date. Piece ids as in `app/src/engine/mapgen-sets.js`.
Status of every number: **official** (GW prints the number or an exact equivalence), **community** (third-party
measurement; the number of independent sources is given), **derived** (worked out from official rules or other
numbers; the working is given), **unknown**. Original units are kept (1" = 25.4 mm). Nothing here is a guess:
where we have no number, the entry says `null` / unknown.

## 0. Summary: what is solid

1. **GW prints no piece heights.** None of the official killzone rules, map packs, the AO 2026 Tournament Companion,
   the update logs or the shop pages state a height in inches or mm for any piece. Instead GW gives **height
   equivalences** and **rule thresholds**. The physical numbers below come from community measurements.
2. **The rules care only about these heights** (official, §1): 2" and 4" (Vantage: Accurate 1 / Accurate 2, Conceal
   targets 2" lower), 2" (you can jump only from Vantage higher than 2"; drops of up to 2" are free; climbs count at
   least 2"), 3" (most you can reach vertically to start or continue a climb), 1" (height difference ignored when
   jumping onto a piece). The generator only needs to know which band a level falls in, not its exact height.
3. **Volkus (usable):** stronghold upper levels at **3"** (A, B) and **6"** (B's highest level); large-ruin upper
   floor physically **3.5"**, but the rules say to treat it as the **same height as the stronghold's first upper level**
   (official equivalence) for intervening and targeting lines. Stronghold maximum heights are 15 cm (A) and 19 cm (B).
   Source: one measured review (Tale of Painters) plus a Reddit comment and an official FAQ that agree. Status:
   community, and the large-ruin equivalence is official.
4. **Hivesprawl (partly usable):** manufactorum-ruin mezzanine floor at **3"** (community, one source: the same
   reviewer says it matches Volkus). Scatter heights are unknown.
5. **Armageddon (partly usable):** bunker roof "a little over 2"" (community, one source). Derived from the climb and
   drop costs that source quotes: **more than 2" and at most 3"**. The large-ruin upper level counts as the **same
   height as the bunker's upper level** (official, for intervening and targeting lines).
6. **Gallowdark:** wall elements **6 cm = 2.36"** (community, one measured review). **Tomb World:** no measurement.
   One review says the walls are "similar in size" to Gallowdark. **The wall height does not matter for the rules of
   either killzone:** Wall terrain cannot be moved over or through, and visibility cannot be drawn over or through it
   (official, Killzone: Gruftwelt; it takes precedence over all other rules).
7. **Octarius:** no heights found anywhere. **Bheta-Decima:** only rule-equivalent climb distances: gantry 2",
   condenser 4" from the floor or 2" from a gantry. These come from a fan compilation of the rules; the official PDF
   was not reachable.
8. **Not found anywhere:** heights of rubble, wrecks, debris, barricades, scatter, ruin corners, small ruins, wall
   or rampart tops of the ruins, Volkus fire steps (L/M/N), teleport pads, and the whole Octarius set (§9).

## 1. Rules that make heights matter (official unless marked)

| Rule | Number | Source |
|---|---|---|
| Vantage: shooter on Vantage gets Accurate 1 against an Engage target at least 2" lower, Accurate 2 if at least 4" lower | 2" / 4" | WP-KZ (Killzones, Vantage) |
| Vantage: a Conceal target at least 2" lower cannot use Light terrain for cover (it can be selected as a valid target) | 2" | WP-KZ |
| Vantage: for obscured, ignore Heavy terrain connected to the Vantage terrain the shooter or target is on ("connected" = any part of the same terrain feature) | – | WP-KZ; CRUL (Rules Commentary) |
| Vantage: when targeting an operative on Vantage from below, a rampart above the targeting line and within the target's control range is intervening | – | CRUL |
| Jumping: only from Vantage terrain **higher than 2"** above the killzone floor; up to 4" horizontally; a height difference of 1" or less to the landing piece (including its rampart) is ignored | 2" / 4" / 1" | CRUL; WP-KZ |
| Climbing: must be within 1" horizontally and **3" vertically** of visible terrain; each climb counts at least 2"; vertical distance is totalled over the action and rounded up once (e.g. 2" + 1½" → 4") | 1" / 3" / 2" | WP-KZ; CRUL FAQ |
| Dropping: ignore the first 2" of vertical distance dropped per action | 2" | WP-KZ |
| Insignificant terrain: ignored for climbing and dropping ("usually very small") | – | WP-KZ |
| Ceiling: operatives on a round base up to 50 mm or an oval base of 60 × 35 mm can move underneath it regardless of their own height | – | CRUL; WP-KZ |
| Ladder (universal equipment): set up upright against terrain **at least 2" tall**; while climbing with it, the vertical distance counts as 1" (once per action) | 2" / 1" | UE (local `eng_02-12_kt_key_downloads_universal_equipment…txt`) |
| Volkus stronghold: for control range, ignore the door and **parts less than 2" high** when determining visibility | 2" | WP-KZ |
| Compound Siege (Volkus upgrade): visibility cannot be drawn over Heavy terrain of a bunker or stockade unless the operative (measured from its base) or the target is **at least 2" higher** than the bottom of that bunker or stockade | 2" | VOLK-EN p. "Fortified position" (local) |
| Compound Siege: climbing Heavy terrain of a bunker or stockade counts as **4" "even though the operative moves less"** → these pieces are less than 4" tall (derived) | 4" | VOLK-EN (local) |

## 2. Sources

| id | Source | Kind |
|---|---|---|
| WP-KZ | https://wahapedia.ru/kill-team3/the-rules/killzones/ (core-book killzone and terrain rules) | wahapedia |
| CRUL | Core Rules Update Log, local `local/sources/gw/eng_02-12_kt_key_downloads_core_rules_update_log-jkflhrcqzs-zcnt2bj4j3.txt` (jumping, Ceiling, Vantage rampart, Volkus errata, climbing FAQ) | official |
| UE | Universal Equipment, local `eng_02-12_kt_key_downloads_universal_equipment-nyrjml8iwn-h7nplz9nod.txt` (ladders + FAQ) | official |
| VOLK-EN | Volkus Compound Mission Pack, local `eng_kt_volkus_compound_mission_pack-oai8j5hmhd-a6ugpgdgkj.txt` | official |
| ARMKZ | Killzone: Armageddon terrain rules (DE), local `ger_09-12_kill_team_mission_packs_killzone_armageddon-xeb7vvpcea-tev60wq1dk.txt` (p. large ruin, bunker); EN: https://assets.warhammer-community.com/eng_09-12_kill_team_mission_packs_killzone_armageddon-8e33xh2gbg-y0b3wynkls.pdf | official |
| TOMBKZ | Killzone: Gruftwelt (DE), local `ger_28-10_kill_team_mission_packs_killzone_tomb_world-x6x61cvgtc-39bvqfjrpx.txt` (Wandgelände) | official |
| AOTC-EN | AO 2026 Tournament Companion, local `eng_09-12_…tournament_companion…txt` (Hivesprawl traits; kits = Combat Patrol Terrain Set Battlezone + Battlefields: Armageddon) | official |
| TOP-HS | Tale of Painters, "Review: Kill Team: Hivestorm Pt. 1 – the models" (Stahly, 2024-09-21) https://taleofpainters.com/2024/09/review-kill-team-hivestorm-pt-1-the-models/ | community (measured) |
| TOP-40K11 | Tale of Painters, "Every 11th Edition Warhammer 40k starter set unboxed & reviewed" (Stahly, 2026-07-11) https://taleofpainters.com/2026/07/every-11th-edition-warhammer-40k-starter-set-unboxed-reviewed/ | community |
| TOP-ITD | Tale of Painters, "Review: Kill Team: Into the Dark Pt. 1 – terrain & rules" (2022-09) https://taleofpainters.com/2022/09/review-kill-team-into-the-dark-part-1-terrain-rules/ | community (measured) |
| TOP-ARM | Tale of Painters, "Fire, fury and recycled ruins: Kill Team: Armageddon reviewed" (Stahly, 2026-12-05) https://taleofpainters.com/2026/12/fire-fury-and-recycled-ruins-kill-team-armageddon-reviewed/ | community |
| TB-ARM | Tabletop Battles (Goonhammer's successor site), "Kill Team Deep Dive: Killzone Armageddon" https://www.tabletopbattles.com/kill-team-deep-dive-killzone-armageddon (HTTP 403 to our fetcher; quoted from search-engine excerpts of the page) | community |
| TB-EXO | Tabletop Battles, Exodite Dragon Masters review and October 2026 update hot take: https://www.tabletopbattles.com/tabletop-battles-reviews-kill-team-exodite-dragon-masters/ , https://www.tabletopbattles.com/kill-team-tabletop-battles-hot-take-the-october-2026-update (search excerpts) | community (reports official rulings) |
| RD-VK | r/killteam monthly question thread, July 2025, comment n2ix1b1 (mirror https://libreddit.winscloud.net/r/killteam/comments/1londjc/monthly_general_question_and_discussion_thread/n2ix1b1/?context=3; 403 to our fetcher, search excerpt only) | community (single comment) |
| BC-VF | Bolter & Chainsword, "Kill Zones Volkus and Fronteris compatibility" https://bolterandchainsword.com/topic/385780-kill-zones-volkus-and-fronteris-compatibility/ | community (qualitative) |
| SB-TW | Sprues & Brews, "Kill Team: Tomb World Unboxing and Review" (2025-08-30) https://spruesandbrews.com/2025/08/30/kill-team-tomb-world-unboxing-and-review-warhammer-40k/ | community (qualitative) |
| NECRO-BD | https://max.harmonica.ru/killteam3/books/kz-bheta_decima/ (fan rules compilation) | community |
| KTDOJO | https://www.ktdojo.com/maps (names Volkus L/M/N "Fire Step"; footprints only, no heights) | community |
| AA-FRON | Adeptus Ars shop listing, Battlezone: Fronteris – STC Hab-bunker and Stockades https://www.adeptusars.com/?p=24194 ("Height: 2″ & 4″", not tied to a piece) | retailer |

## 3. Volkus (`volkus`)

Physical identification (derived): Stronghold A is the building with the promethium tanks (WP-KZ: "three barrel
containers on Stronghold A"), TOP-HS's "stronghold 1" (about 18 × 13 cm footprint; our map-derived U walls are
19.8 × 14.7 cm). Stronghold B is TOP-HS's "stronghold 2" (about 19 × 19 cm; map-derived 20.1 × 20.0 cm), with a
lower Vantage level and a small highest level for one operative (WP-KZ; CRUL; render `local/tmp/research/vk-B.jpg`).
L/M/N are the stronghold **fire steps** (KTDOJO; the render `vk-L.jpg` shows a low platform with a grating). WP-KZ lists
fire steps as part of the stronghold: Vantage, Insignificant and Exposed.

| Piece id | Wall / top height | Vantage level(s) | Source | Status |
|---|---|---|---|---|
| stronghold-a | max. **15 cm (5.91")** (tallest point; the courtyard U walls are lower, height unknown) | **3"** | TOP-HS ("floor at 3″ height", "max. height of 15 cm") | community (1 measured source) |
| stronghold-b | max. **19 cm (7.48")** | **3"**, **6"** (highest level, one operative only) | TOP-HS ("floors placed at 3″ and 6″ height"); RD-VK (counts 3" + 3" up, plus 2" of railing at the top); UE FAQ: reaching "the highest level of the Killzone: Volkus large stronghold from the outside" needs more than one ladder climb | community (2 sources agree); official FAQ is consistent |
| large-ruin-c, large-ruin-d | unknown (upper rampart above the floor: Light) | physical **3.5"**; **rules: same height as the stronghold's first upper level (3")** for intervening and targeting lines | TOP-HS ("top floor (placed at 3.5″ from the bottom)"); WP-KZ large ruin bullet A (official equivalence) | community (physical); official (equivalence) → 3" is derived |
| small-ruin-e, small-ruin-f | unknown | none (Heavy only) | – | unknown |
| heavy-rubble-g, -h | unknown | none | – | unknown |
| light-rubble-i, -j, -k | unknown | none | – | unknown |
| stronghold-part-l, -m, -n (fire steps) | unknown | Vantage, height unknown; Insignificant, so it costs nothing to climb | WP-KZ (traits); KTDOJO (name) | unknown |

Notes:
- The official large-ruin rule exists because the physical floors differ (3.5" against 3"). That agrees with TOP-HS.
  For Vantage bands against the killzone floor, 3" and 3.5" give the same result: at least 2", under 4".
- BC-VF: Volkus is "a tad less high than mechanicus or administratum ranges"; Stronghold A's floor and roof line up
  with a Ryza-pattern bunker; B has "a single platform that is higher". This is qualitative and agrees with the above.
- TOP-40K11 (same reviewer as TOP-HS, so not independent) says the 40k Manufactorum ruins floor at 3" is "in line with
  the Killzone: Volkus terrain". Dakka posters call a 3" storey "pretty standard" for GW ruins (search excerpt only).
- Official rule: "parts of this terrain feature less than 2" high" are ignored for control-range visibility. GW does not
  say which parts are meant. Do not read the courtyard-wall height from it.

```json
{
  "stronghold-a": { "h": 5.91, "levels": [3], "status": "community", "src": "TOP-HS (max 15 cm = 5.91\" is the tallest point; floor 3\")" },
  "stronghold-b": { "h": 7.48, "levels": [3, 6], "status": "community", "src": "TOP-HS (max 19 cm; floors 3\" and 6\"); RD-VK agrees (3\"+3\")" },
  "large-ruin-c": { "h": null, "levels": [3.5], "rulesLevel": 3, "status": "community", "src": "TOP-HS (floor 3.5\"); WP-KZ: treat as stronghold first upper level for intervening/targeting lines (official)" },
  "large-ruin-d": { "h": null, "levels": [3.5], "rulesLevel": 3, "status": "community", "src": "TOP-HS (floor 3.5\"); WP-KZ equivalence (official)" },
  "small-ruin-e": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "small-ruin-f": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "heavy-rubble-g": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "heavy-rubble-h": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "light-rubble-i": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "light-rubble-j": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "light-rubble-k": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "stronghold-part-l": { "h": null, "levels": [], "vantage": true, "status": "unknown", "src": "fire step: Vantage+Insignificant+Exposed (WP-KZ); height not found" },
  "stronghold-part-m": { "h": null, "levels": [], "vantage": true, "status": "unknown", "src": "fire step (WP-KZ, KTDOJO)" },
  "stronghold-part-n": { "h": null, "levels": [], "vantage": true, "status": "unknown", "src": "fire step (WP-KZ, KTDOJO)" }
}
```

`rulesLevel` = the height the rules tell you to use for intervening and targeting lines; `levels` = physical height.
Courtyard U walls of A/B (the `walls` polylines in the set): height unknown.

## 4. Hivesprawl / Makropolweite (`hivesprawl`)

AOTC-EN: the pieces come from the "Combat Patrol Terrain Set Battlezone" and "Battlefields: Armageddon". The
manufactorum ruins are the "large ruin sections with mezzanine floors" of the 40k Manufactorum Ruins sprues; the ruin
corners are the "small ruin corners" (TOP-40K11).

| Piece id | Wall / top height | Vantage level(s) | Source | Status |
|---|---|---|---|---|
| manufactorum-ruin-a … -d | unknown | **3"** (mezzanine) | TOP-40K11 ("Floor height sits at 3″, in line with the Killzone: Volkus terrain") | community (1 source) |
| ruin-corner-e … -h | unknown | none | – | unknown |
| capacitor-cluster | unknown | none | – | unknown |
| generator-shrine | unknown | none (Electrified: D3+1 damage when climbed) | AOTC-EN | unknown |
| galvanic-pylon | unknown; the cables between the pylons are Ceiling, so operatives (up to 50 mm round or 60 × 35 mm oval bases) can pass under them | none | AOTC-EN | unknown |
| shock-array | unknown | none | – | unknown |
| rockcrete-barricade | unknown | none | – | unknown |

```json
{
  "manufactorum-ruin-a": { "h": null, "levels": [3], "status": "community", "src": "TOP-40K11 (Manufactorum Ruins mezzanine floor 3\")" },
  "manufactorum-ruin-b": { "h": null, "levels": [3], "status": "community", "src": "TOP-40K11" },
  "manufactorum-ruin-c": { "h": null, "levels": [3], "status": "community", "src": "TOP-40K11" },
  "manufactorum-ruin-d": { "h": null, "levels": [3], "status": "community", "src": "TOP-40K11" },
  "ruin-corner-e": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "ruin-corner-f": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "ruin-corner-g": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "ruin-corner-h": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "capacitor-cluster": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "generator-shrine": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "galvanic-pylon": { "h": null, "levels": [], "status": "unknown", "src": "cables are Ceiling (AOTC-EN): passable underneath" },
  "shock-array": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "rockcrete-barricade": { "h": null, "levels": [], "status": "unknown", "src": "" }
}
```

Caveat: whether all four Hivesprawl ruins use the same mezzanine height is not stated. TOP-40K11 gives one floor
height for the kit.

## 5. Tomb World / Gruftwelt (`tomb-world`)

| Piece id | Wall / top height | Vantage level(s) | Source | Status |
|---|---|---|---|---|
| A1–A4, B1–B4 (walls) | no measurement. Gallowdark walls measure 6 cm (2.36"), and SB-TW calls Tomb World "similar in size and layout to the Gallowdark scenery" | none | TOP-ITD (Gallowdark 6 cm); SB-TW (qualitative) | derived (by analogy; not measured) |
| teleport-pad | unknown (low). Exposed + Insignificant + Vantage: only one operative, which cannot also touch the floor | Vantage, height unknown | TOMBKZ | unknown |
| sarcophagus | unknown ("a substantial piece", SB-TW) | none | – | unknown |
| debris-c2 … c5 | unknown | none | – | unknown |

**Rules make the wall height irrelevant** (official, TOMBKZ "Wandgelände"): operatives cannot move over or through Wall
terrain, visibility cannot be drawn over or through it, and distances are measured around it. This takes precedence over
all other rules. For LOS and movement, treat the walls as infinitely high.

```json
{
  "A1": { "h": 2.36, "levels": [], "status": "derived", "src": "Gallowdark wall 6 cm (TOP-ITD) + 'similar in size' (SB-TW); rules: Wall terrain blocks movement and visibility over it, so h is cosmetic" },
  "A2": { "h": 2.36, "levels": [], "status": "derived", "src": "as A1" },
  "A3": { "h": 2.36, "levels": [], "status": "derived", "src": "as A1" },
  "A4": { "h": 2.36, "levels": [], "status": "derived", "src": "as A1" },
  "B1": { "h": 2.36, "levels": [], "status": "derived", "src": "as A1" },
  "B2": { "h": 2.36, "levels": [], "status": "derived", "src": "as A1" },
  "B3": { "h": 2.36, "levels": [], "status": "derived", "src": "as A1" },
  "B4": { "h": 2.36, "levels": [], "status": "derived", "src": "as A1" },
  "teleport-pad": { "h": null, "levels": [], "vantage": true, "status": "unknown", "src": "Vantage+Insignificant+Exposed (TOMBKZ); height not found" },
  "sarcophagus": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "debris-c2": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "debris-c3": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "debris-c4": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "debris-c5": { "h": null, "levels": [], "status": "unknown", "src": "" }
}
```

## 6. Octarius (`octarius`, legacy)

No height of any Octarius piece was found: not in GW's 2021 terrain article (it says only that the upper deck and the
oil-pump platform are Vantage Points), not in AOTC25, not in the reviews (Fauxhammer, Sprues & Brews, Goonhammer,
Can You Roll a Crit), and not in forums. Upper levels (official, AOTC25): ramshackle wall upper level, oil-pump upper
level, walkway and pillars are Vantage.

```json
{
  "ramshackle-wall-a": { "h": null, "levels": [], "vantage": true, "status": "unknown", "src": "upper level Vantage+Ceiling (AOTC25); height not found" },
  "ramshackle-wall-b": { "h": null, "levels": [], "vantage": true, "status": "unknown", "src": "as A" },
  "oil-pump": { "h": null, "levels": [], "vantage": true, "status": "unknown", "src": "upper level Vantage+Ceiling (AOTC25)" },
  "barricade-d": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "barricade-e": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "barricade-f": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "scrap-pile-g": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "scrap-pile-h": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "scrap-pile-i": { "h": null, "levels": [], "status": "unknown", "src": "" }
}
```

## 7. Armageddon (`armageddon`; no set in mapgen-sets.js yet, so ids are proposals)

Kits (TOP-ARM): the large ruin is built from the Battlezone: Fronteris STC Hab-bunker sprue ("a slightly larger
L-shaped ruin with a half roof"); the small ruins are 2017 Ryza-pattern L-shaped ruins; the heavy wrecks are a three-part
Rogal Dorn wreck and Redemptor Dreadnought wreck parts; the 2 bunkers are new kits (a firing nest that fits a 32 mm base
or smaller: "not particularly big").

| Piece | Wall / top height | Vantage level(s) | Source | Status |
|---|---|---|---|---|
| bunker | roof = top | roof "a little over 2"" → **> 2" and ≤ 3"** | TB-ARM: "The roof of the bunker is a little over 2” high so you’ll be paying 3” to climb up there and 1” to drop down" | community (1 source); the interval is derived: a 3" climb cost (rounded up to whole inches, minimum 2") means a height in (2", 3"], and a 1" drop cost (first 2" free) means the same |
| large-ruin | unknown | upper level: **rules: same height as the bunker's upper level** for intervening and targeting lines; physically "slightly" higher than the bunker | ARMKZ large ruin A and bunker A (official equivalence); TB-ARM (search excerpt, paraphrased: the bunker counts as the same height as the ruin although it is slightly shorter) | official (equivalence); physical unknown |
| small-ruin | unknown | none | – | unknown |
| heavy-wreck | "over 2" tall in places" (so crossing can cost 3" up and 1" down) | none | TB-ARM | community (qualitative) |
| light-wreck, light-debris | unknown | none | – | unknown |

```json
{
  "bunker": { "h": null, "levels": [2.5], "range": [2, 3], "status": "derived", "src": "TB-ARM 'a little over 2\"' + its 3\" climb / 1\" drop costs → (2\", 3\"]; 2.5 = midpoint of that interval, not a measurement" },
  "large-ruin": { "h": null, "levels": [2.5], "range": [2, 3], "rulesLevel": "same as bunker", "status": "derived", "src": "ARMKZ: same height as bunker upper level for intervening/targeting lines (official); value from bunker" },
  "small-ruin": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "heavy-wreck": { "h": null, "levels": [], "status": "unknown", "src": "TB-ARM: over 2\" in places (no number)" },
  "light-wreck": { "h": null, "levels": [], "status": "unknown", "src": "" },
  "light-debris": { "h": null, "levels": [], "status": "unknown", "src": "" }
}
```

For Vantage bands, any bunker height in (2", 3"] gives the same result against the floor: at least 2" lower (Accurate 1;
Conceal targets in Light cover lose that cover), never 4". The midpoint is there only so code has a number.

## 8. Gallowdark, Bheta-Decima (legacy)

- **Gallowdark:** wall elements **6 cm (2.36")**, flat tops, stackable (two = 12 cm, which equals one Sector Mechanicus
  platform or one Sector Imperialis storey) (TOP-ITD, measured; one source). The same Wall terrain rules as Tomb World
  apply, so the height is cosmetic. Scatter heights are unknown.
- **Bheta-Decima:** NECRO-BD: "When an operative is climbing a Gantry terrain feature, treat vertical distance as 2"";
  thermometric condenser: 4" from the killzone floor, 2" from a gantry. These are rule equivalents for climbing, not
  physical heights. The official source was not reachable (the WarCom PDFs answered HTTP 403), and WP-KZ's Bheta-Decima
  section shows no such rule. Status community. Derived reading if true: the condenser roof is about one gantry step
  above a gantry deck. Gantry deck heights: unknown.

```json
{
  "gallowdark-wall": { "h": 2.36, "levels": [], "status": "community", "src": "TOP-ITD: 6 cm; Wall terrain blocks movement and visibility over it" },
  "bheta-gantry": { "h": null, "levels": [], "climbAs": 2, "status": "community", "src": "NECRO-BD: climbing a gantry counts as 2\" (rule equivalent, not physical height)" },
  "bheta-condenser": { "h": null, "levels": [], "climbAs": 4, "climbFromGantry": 2, "status": "community", "src": "NECRO-BD" }
}
```

## 9. Not found (searched, nothing usable)

- Any official GW statement of a piece height in inches or mm: rules PDFs, AO 2026 companion, update logs, WarCom
  articles (Volkus, Octarius, Tomb World, Bheta-Decima) and shop pages. Shop pages give only box contents; warhammer.com
  refuses our fetcher.
- Volkus: heights of the courtyard U walls, small ruins, heavy and light rubble, fire steps L/M/N, and the large-ruin
  rampart; the height of Stronghold A's roof (BC-VF says it has a roof level).
- Hivesprawl: heights of the ruin corners, capacitor cluster, generator shrine, galvanic pylons and cable, shock array,
  barricades, and the manufactorum ruin wall tops.
- Tomb World: a measured wall height; teleport pad, sarcophagus, debris heights.
- Octarius: everything (walls, deck, oil pump, barricades, scrap piles).
- Armageddon: small ruins, wrecks, debris; a measured large-ruin floor. AA-FRON lists "Height: 2″ & 4″" for the Fronteris
  STC Hab-bunker & Stockades kit without saying which piece has which height. That is the kit the Armageddon large ruin
  comes from, but the listing is not attributable, so we do not use it.
- Bheta-Decima: physical gantry and condenser heights; the official KT 2024 Bheta-Decima text for the climb equivalents.
- Machine-readable sources (STL, TTS meshes with provenance, footprint/height datasets): none found with heights.
- Blocked for our fetcher, and likely to hold more measurements: goonhammer.com and tabletopbattles.com (HTTP 403;
  Goonhammer's Into the Dark terrain review measured Gallowdark walls and columns), Reddit and its mirrors, Dakka (captcha).
  A person with a browser, or the user with a ruler, could close most gaps: about 15 measurements per killzone.

## 10. Recommendation for the generator (lead's call)

- Model levels by band, not by exact height. Use `levels` as given and `rulesLevel` where an official equivalence exists.
  Volkus (3 / 3 / 6, large ruins 3), Hivesprawl ruins (3) and Armageddon (bunker and large ruin both in (2", 3"]) are
  good enough for the 2" / 4" Vantage bands and the 3" climb reach.
- Tomb World and Gallowdark walls: treat as unclimbable, opaque, and of unlimited height (official Wall terrain rule).
  The height value is only for drawing.
- Everything marked unknown: do not compute "can see over" from height. Keep using the existing `blocksLos` / `solid`
  flags (trait-based), and mark any height-dependent output `unverified`.
