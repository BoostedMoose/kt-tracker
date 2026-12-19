# Killzones, terrain sets and official maps (research for the map generator)

Researched 2026-12-19 (all URLs accessed on that date). Coordinates: inches, **x from the left edge, y from the bottom
edge** (as in `app/src/engine/mapgen.js`) unless a line says otherwise.
Status of every number: **official** (GW prints it as a number), **map-derived** (we measured it from the vector
geometry of an official GW map PDF, §3.3), **community** (third-party measurement), **unknown**.

## 0. Summary: what is solid enough to implement now

1. **Board sizes:** Volkus, Hivesprawl, Octarius (and by default every non-Close-Quarters killzone) are 30" × 22"
   (official). **Tomb World and Gallowdark are not:** 606 × 703 mm (≈ 23.9" × 27.7") with a **6 × 7 grid** (official).
2. GW's own mission-map PDFs are **vector drawings**: every wall, floor outline, door, drop zone and objective is a path
   with exact coordinates, and objective markers come out at exactly 40 mm. That is the best schematic source there is;
   we found no web resource (SVG/JSON/STL/map builder) that beats it (§7).
3. **Volkus:** wall polylines, floor polygons, doors and rubble rectangles extracted from 4 official maps, consistent
   across maps to ±0.02". Ready to use (`uncertain`, map-derived; §7.2 JSON).
4. **Hivesprawl (Makropolweite):** all 6 Tournament-Companion maps extracted as numbers (pieces, drop zones, objectives).
   Pieces are known only as bounding rectangles of their art (no wall lines in the PDF): usable, coarse (§7.3).
5. **Tomb World:** walls lie on grid edges; long wall = 2 cells, short wall = 1 cell; cell = 96.7 mm (3.81") with a 13 mm
   border (map-derived, community value 9.7 cm agrees). Any Tomb World map is exactly representable (§7.4).
6. **Octarius (AO 2025 companion, legacy):** wall polylines of the 2 ramshackle wall types extracted; scatter as rectangles.
7. **Gallowdark:** same grid as Tomb World (community: 9.7 cm squares, wall height 6 cm); box contents known; wall
   lengths 2 / 1 cells likely, unverified. **Armageddon, Bheta-Decima:** no footprints found; do not generate yet.
8. AO 2026 maps for Armageddon / Volkus / Tomb World (6 each) exist only in the paid card pack (Wahapedia: raster images).
   No machine-readable community dataset exists.
9. Legal: our own measured sizes are low risk; full official layouts as numbers are a lead decision (§4). A local importer
   reading the user's own GW PDF on the device (like D21) avoids shipping layouts.
10. Format: the `mapgen.js` terrain-set format fits all of this (custom walls + footprint); a small layout structure and a
    grid option are proposed in §5.

## 1. Sources

| id | Source | Kind |
|---|---|---|
| AOTC-EN / -DE | AO 2026 Tournament Companion, local `local/sources/gw/eng_09-12_…tournament_companion-vhztk7wb6x-msxmxtfjb5.pdf` / `ger_…-mpdd0mu1ja-rohpfu6vha`; https://assets.warhammer-community.com/eng_09-12_kill_team_approved_ops_2026_key_downloads_tournament_companion-vhztk7wb6x-msxmxtfjb5.pdf | official |
| AOTC25 | AO 2025 Tournament Companion (Killzone: Octarius + 6 maps) https://assets.warhammer-community.com/eng_06-05_kt_approved_ops_2025_tournament_companion-9yxtdulpgd-ktlq8bvdto.pdf (scratch copy `local/tmp/research/dl/ao25-tc.pdf`) | official |
| VOLK-EN / -DE | Volkus Compound Mission Pack https://assets.warhammer-community.com/eng_kt_volkus_compound_mission_pack-oai8j5hmhd-a6ugpgdgkj.pdf (local) | official |
| TYPH-EN / -DE | Typhon Mission Pack (local `eng_aug25_kt_typhon_mission_pack-ydwnd50fsr-2twheuflko.pdf`) | official |
| SHADOW | Shadowhunt Mission Pack (Descent killzone: Volkus + Tomb World) https://assets.warhammer-community.com/eng_25-02_kt_missionpacks_shadowhunt_mission_pack-rwuncqguq4-cchozr3air.pdf (scratch copy) | official |
| TOMBKZ | Killzone: Gruftwelt (DE, local `ger_28-10_…-x6x61cvgtc-39bvqfjrpx.pdf`); EN: https://assets.warhammer-community.com/eng_sep25_killteam_rules_killzone_tomb_world-ysrmroduf0-drwhut5czg.pdf | official |
| TOMBMP | Missionspaket Gruftwelt (DE, local `ger_19-11_kt_mission_pack_tomb_world-ykfr54otd3-vubh2x7g8i.pdf`) | official |
| ARMKZ | Killzone: Armageddon – Geländeregeln (DE, local `ger_09-12_…armageddon-xeb7vvpcea-tev60wq1dk.pdf`) | official |
| WC-AO26 | https://www.warhammer-community.com/en-gb/articles/kgxjgcwa/shake-up-your-games-with-kill-team-approved-ops-2026/ | official |
| WC-DL | https://www.warhammer-community.com/en-gb/downloads/kill-team/ (download hub) | official |
| WC-BD | https://www.warhammer-community.com/en-gb/articles/WyXoLK9I/kill-team-how-to-turn-the-tangled-terrain-of-bheta-decima-from-obstacle-to-opportunity/ | official |
| WP-KZ | https://wahapedia.ru/kill-team3/the-rules/killzones/ | wahapedia |
| WP-AO26 | https://wahapedia.ru/kill-team3/the-rules/approved-ops-2026/ | wahapedia |
| GW-SHOP-V | https://www.warhammer.com/en-GB/shop/killzone-volkus-2024 ("30" by 22" double-sided game board", 14 terrain pieces) | official (shop) |
| TOP-ITD | https://taleofpainters.com/2022/09/review-kill-team-into-the-dark-part-1-terrain-rules/ | community |
| GH-ITD | https://www.goonhammer.com/kill-team-into-the-dark-terrain-review (blocked for our fetcher: HTTP 403) | community |
| BC-GDM | https://bolterandchainsword.com/topic/377098-gallowdark-terrain-measurements/ | community |
| BC-GD | https://bolterandchainsword.com/files/file/702-gallowdark-map-workbook-for-warhammer-40000-kill-team | community |
| CYRAC | https://goonhammer.com/cyrac-kill-team-map-pack | community |
| NECRO-BD | https://max.harmonica.ru/killteam3/books/kz-bheta_decima/ | community |
| SS24 | https://www.gamesradar.com/tabletop-gaming/kill-team-starter-set-2024-review | community |

## 2. Killzones and terrain sets

German killzone names from `german-terms.md`; app ids from `approved-ops-2026.json`.

### 2.1 Volkus (`volkus`, Killzone: Volkus) — 30" × 22" (official: WP-KZ default, GW-SHOP-V; map frames)

Contents (official, VOLK-EN/DE key; TYPH-EN key): 2 strongholds (**Stützpunkt**), 2 large ruins (**große Ruine**),
2 small ruins (**kleine Ruine**), 2 heavy rubble (**schwere Trümmer**), 3 light rubble (**leichte Trümmer**). Key letters:
stronghold A, B; large ruin C, D; small ruin E, F; heavy rubble G, H; light rubble I, J, K; **L, M, N = "stronghold
terrain"** (WP-AO26 key; drawn inside the stronghold courtyards with "under Vantage" dashes; physical role not stated).

Traits (WP-KZ only → `uncertain`; core book pp. 62–65 not in the project): stronghold upper levels Ceiling + Vantage, door
Accessible + Heavy, fire steps Vantage + Insignificant + Exposed, broken vent and floor gaps Blocking, rest Heavy;
large ruin upper level Ceiling + Vantage, upper rampart Light, door Accessible + Heavy, unbroken windows Barred + Heavy,
rest Heavy; small ruin Heavy; heavy rubble Heavy; light rubble Light.

Geometry, **map-derived** from the vector paths (TYPH Adversary map 01, VOLK maps 1–2, cross-checked on TYPH Adversary
02–04): black lines = walls (line width 0.21"), grey-green fills = floors/buildings/rubble, white thick dashes = doors.
Values are path centrelines; spread between maps ≤ 0.02". Full geometry in §7.2.

| Key | Piece | Walls | Floor / footprint | Door |
|---|---|---|---|---|
| A | Stronghold A | U: 7.81 / 5.80 / 7.81 | building polygon 6.01 × 5.48 inside the U | 1.89 |
| B | Stronghold B | U: 7.80 / 7.89 / 7.80 | building polygon 3.79 × 8.00; higher level 2.35 × 2.13 | 1.89 |
| C | Large ruin | L: 6.37 and 4.24 | upper floor polygon 5.99 × 4.35 | 1.90 |
| D | Large ruin | L: 5.63 and 3.75 | upper floor polygon 5.74 × 3.48 | 1.90 |
| E | Small ruin | L: 5.42 and 2.79 | – | – |
| F | Small ruin | L: 4.55 and 1.44 | – | – |
| G / H | Heavy rubble | – | rectangles 3.03 × 1.07 / 2.74 × 0.97 | – |
| I / J / K | Light rubble | – | rectangles 3.56 × 2.06 / 2.43 × 0.73 / 2.07 × 0.76 | – |
| L / M / N | Stronghold terrain | – | rectangles 3.41 × 1.91 / 2.47 × 1.60 / 2.42 × 1.17 | – |

Heights: **unknown**. Note: the small top-down JPEGs placed on these maps are only shadow/plate rectangles (all-white
alpha masks), **not** the outline; an earlier draft of this file used them and has been corrected.
Compound Siege upgrade (VOLK): 6 stockades (**Palisade**), 2 bunkers, 6 fire steps (**Schießpodest**); stockade drawn as a
5.00" line with a 1.60" breach point (map-derived). Tyranid Infestation (TYPH-DE: Brutreifebeutel, Splitterspucker-
auswüchse, Kapillartürme, Brutnest, Tiefenbruthügel, Kapillarwurzeln, Sporenrohre, Sporenschlot): extractable, not done.

### 2.2 Hivesprawl (`hivesprawl`, Killzone: Makropolweite) — 30" × 22" (map-derived: all 6 frames 30.00 × 22.01)

Contents (official, AOTC-EN p.5 / -DE): 4 manufactorum ruins (**Manufactorum-Ruine**), 4 ruin corners (**Ruineneck**),
2 galvanic pylons (**Galvanikpylon**; EN intro says "galvanic relays"), 2 rockcrete barricades (**Felsbetonbarrikade**),
1 capacitor cluster (**Kondensatorblock**), 1 shock array (**Entladungsgitter**), 1 generator shrine (**Generatorschrein**);
from the Combat Patrol terrain set or half of Battlefields: Armageddon. New types Electrified (D3+1 damage when climbing)
and Obscuring (wholly intervening → target obscured).

Traits (official, AOTC-EN pp. 5–7): manufactorum ruin upper level Vantage + Ceiling, door Accessible + Heavy (ignored for
visibility when determining control range), upper rampart Light, small broken ramparts at the Vantage edge of ruins A and C
Insignificant + Exposed, small gaps in upper floors Blocking, rest Heavy. Capacitor cluster Heavy. Generator shrine Heavy +
Electrified. Shock array Electrified + Obscuring, neither Light nor Heavy (no cover). Galvanic pylon: pipes and wires
between pylons Ceiling, rest Heavy. Rockcrete barricade Light, feet Exposed + Insignificant. Ruin corner Light.

Geometry, **map-derived**: here each piece IS a real top-down artwork with transparency (Flate images, 5–25 KB), but
there are no wall lines. We only get the art rectangle (an upper bound of the footprint), identical in all 6 maps:
A–D ruins 6.18 × 4.77 / 4.84 × 4.38 / 6.18 × 3.06 / 6.35 × 3.17; E–H corners 2.88 × 1.79 / 2.82 × 1.80 / 3.01 × 1.67 /
1.80 × 1.60; I capacitor cluster 2 parts 4.15 × 1.70 + 2.63 × 1.37; J generator shrine 3.38 × 2.58; K pylon pair incl.
cable 1.88 wide × 3.46–4.56 (cable length differs per map); L shock array 4.83 × 1.59; M barricade 3.70 × 1.24.

### 2.3 Tomb World (`tomb-world`, Killzone: Gruftwelt) — 606 × 703 mm, 6 × 7 grid (official, TOMBKZ p.1; WP-KZ)

Contents (official, TOMBKZ p.1): 1 sarcophagus (**Sarkophag**), 4 debris (intro "Schutt", legend **Trümmer**), 2 of every
other legend piece, 16 half pillars. Legend codes (TOMBKZ pp. 8–9; code↔name checked by position on the page): **A1** long
wall with breach, **A2** long wall with pillars, **A3** long wall with hatchway (Schott), **A4** long wall with hatchway and
pillars, **B1** short wall, **B2** short wall with breach, **B3** short wall with hatchway and pillars, **B4** short wall with
pillars, **T** teleport pad (Teleporterplattform), **C1** sarcophagus, **C2–C5** debris; symbols for access-point position
and wall end (Wandende); the legend marks the wall side with the Necron warriors.

Traits (official, TOMBKZ): wall Heavy + Wall; hatchway closed: access point + hatch Heavy + Wall; open: access point
Accessible + Insignificant + Exposed; breach point same pattern (cannot be closed again); teleport pad Exposed +
Insignificant + Vantage; sarcophagus and debris Light. Room = area enclosed by walls and killzone edges.

Geometry, **map-derived** (TOMBMP Missionskarten 1–6, scale fixed by the official board size; check: objective markers
measure 40 × 40 mm): every map uses all 8 long walls (A1–A4 ×2), 8 short walls (B1–B4 ×2), T ×2, C1–C5. Wall lines lie on
the grid lines (residual ≤ 0.5 mm). Grid: **7 × 6 cells of 96.7 × 96.8 mm (3.81")**, first grid line 13.1 mm from the left
and 12.5 mm from the bottom edge (TOP-ITD measured 9.7 cm squares on the same Gallowdark board: agrees). Long wall =
2 cells (drawn 192.8 mm), short wall = 1 cell. Scatter: teleport pad circle Ø 60 mm, sarcophagus 80 × 62 mm (8-point
polygon), debris C2 45 × 60, C3 47 × 47, C4 43 × 43, C5 38 × 38 mm (bounding boxes as drawn). Wall thickness, pillars: unknown.

### 2.4 Armageddon (`armageddon`, Killzone: Armageddon) — board size not stated in ARMKZ (30" × 22" assumed, unverified)

Contents (official, ARMKZ p.1): 2 bunkers, 1 large ruin (**große Ruine**), 2 small ruins (**kleine Ruine**), 3 heavy wrecks
(**schweres Wrackteil**), 3 light wrecks (**leichtes Wrackteil**), 4 light debris (**leichte Trümmer**); "some maps use
fewer". Traits (official, ARMKZ pp. 2–5): large ruin upper level Ceiling + Vantage (same height as the bunker's upper level),
door Accessible + Heavy, open window above the fan Barred, fan and sealed-window gaps Blocking, rest Heavy; small ruin Heavy,
sealed-window gaps Blocking; light debris Light, gaps in fan and between barricades Blocking; heavy wreck Heavy; light wreck
Light; bunker upper level Vantage, window openings Blocking (no visibility through, but to/from them), reinforced rampart
Heavy with its lowest part also Insignificant, rest Heavy; garrison rules. Key letters A–N (WP-AO26).
**Footprints and heights: unknown** (no official map PDF; ARMKZ shows only 3D renders).

### 2.5 Octarius (legacy; AO 2025 Tournament Companion) — 30" × 22" (map-derived)

Contents (official, AOTC25 p.5): 4 ramshackle walls, 1 oil pump, 3 ramshackle barricades, 3 scrap piles (plus connecting
walkway and pillars in the key, not used on the 6 maps). Traits (official, AOTC25 pp. 5–6): ramshackle wall upper level
Vantage + Ceiling, door Accessible + Heavy, lower-level wall gap and upper-floor gaps Blocking, rest Heavy; barricade Light;
scrap pile Light; oil pump upper level Vantage + Ceiling, horse head Exposed, small spigot Insignificant + Exposed, rest
Heavy; walkway Vantage + Ceiling; pillars Light + Vantage + Ceiling. Map key: walls A (×2), B (×2), oil pump C, barricades
D, E, F, scrap piles G, H, I. Geometry in §7.5. German names: unknown (AO 2025 DE companion not checked).

### 2.6 Other legacy sets

- **Gallowdark** (`gallowdark`, Killzone: Galgenschwärze): 606 × 703 mm, 6 × 7 grid (WP-KZ; TOP-ITD: 70.3 × 60.7 cm,
  9.7 × 9.7 cm squares, wall element height 6 cm). Box (TOP-ITD table): long walls 2, long with hatchways 2, long with
  pillars 2, long with hatchways and pillars 2, short walls 2, short with hatchways 2, short with hatchways and pillars 2,
  wall ends 2, half pillars 16, pillar caps 30; scatter: overhead pipes 2, broken pipes 2, dynamos 2, power panels 2, pipes 2,
  control panels 2, tanks 2, barricades 4, ammo crate stacks 4. WP-KZ instead lists "4 short walls with hatchway and pillars"
  (sources disagree). Traits (WP-KZ): wall Heavy + Wall; hatchway closed Heavy + Wall; open: access point Accessible +
  Insignificant + Exposed, hatch Heavy + Wall, gap beneath Blocking. Wall lengths in cells: **likely 2 / 1 as Tomb World
  (TOMBKZ: "resembles Gallowdark"), unverified**. TOP-ITD has a dimension graphic (image; values not readable as text).
- **Bheta-Decima**: 2 short, 4 medium, 2 long gantries, 1 thermometric condenser (WP-KZ, NECRO-BD); pillars: short gantry
  1 in the middle, medium 2 at the ends, long 1 middle + 2 ends (NECRO-BD); climbing a gantry counts 2", the condenser 4"
  (NECRO-BD). **Gantry lengths: unknown.** Official maps were in the free "Approved Ops 2023: Hazardous Areas" download
  (WC-BD); its WarCom URLs refuse scripted downloads (HTTP 403), so not checked.
- **Starter Set (2024)**: 3 sheets of printed MDF terrain (SS24); pieces and sizes unknown.

## 3. Official maps

### 3.1 What exists

| Map set | Killzone | Maps | Where | Format |
|---|---|---|---|---|
| AO 2026 card pack | Armageddon, Volkus, Tomb World | 6 each (WC-AO26) | paid card pack; Wahapedia: inline raster WebP (WP-AO26) | picture |
| AO 2026 Tournament Companion | Hivesprawl | 6 ("Mission Map 1–6") | free PDF | vector + art, extracted |
| AO 2025 Tournament Companion | Octarius | 6 | free PDF | vector + plates, extracted |
| Volkus Compound Mission Pack | Volkus + Compound Siege | 2 (Offence/Defence) | free PDF | vector, extracted |
| Typhon Mission Pack | Volkus + Tyranid Infestation | 6 Joint Ops + 6 Adversary ("Adversary Map 01–06") | free PDF | vector, extracted |
| Shadowhunt Mission Pack | Descent (Volkus + Tomb World) | 6 universal + 6 mission maps | free PDF | vector, not extracted |
| Missionspaket Gruftwelt | Tomb World | 6 ("Missionskarte 1–6") | free PDF | vector grid, extracted |
| Killzone: Gruftwelt | Tomb World | 1 example (rooms) | free PDF | vector |

AOTC recommends all 6 layouts per killzone for tournaments, allows TOs to build their own, and warns that "the maps …
may not directly correlate to an exact measurement of terrain" (AOTC-EN p.1). The app already models
`mapsPerKillzone: 6` and `fromMap: true`.

### 3.2 What a map defines

Universal map key (AOTC-EN p.9): player A drop zone + territory (orange), player A territory, player A killzone edge, the same
for B (blue), centreline, neutral killzone edge, centre of killzone, objective marker; thin white dashes = marker or piece
under Vantage terrain; thick white dashes = door. Pieces are named by key letter. Measured on Hivesprawl: maps 1–3 drop zones
on the long edges, **3"** deep (A bottom, B top); maps 4–6 on the short edges, **4"** deep (A right, B left); 3 objectives,
one on the centreline. Octarius: maps 1–3 short edges 4", maps 4–6 long edges 3". No coordinates appear as text.

### 3.3 Turning maps into data: what we tested

A ~250-line Node script (scratch: `local/tmp/research/pdfscan.mjs`, `extract.mjs`, `maps.mjs`, `maps2.mjs`, `tomb.mjs`,
`vecpieces*.mjs`, `volkusset*.mjs`) walks the PDF content streams (Flate + operators + transforms; the same building blocks as
`core/pdf-text.js`) and returns, in killzone inches: frame (30 × 22 mat image or drop-zone rectangles), drop zones (fill
colours), objective centres (orange circles), wall polylines and floor polygons (vector paths), placed images with centre /
size / rotation, key letters. Checks: frames 30.00 × 22.01"; objectives 1.57–1.59" (40 mm); drop zones 3.00" / 4.00";
the Volkus mat image carries a 1" grid of 30 × 22 squares; two independent frame methods agree within 0.02"; the same
piece has the same size in every map. Results (scratch, git-ignored): `hivesprawl-layouts.json` (6 maps in the §5 layout
format), `octarius-maps.json`, `typhon-maps.json`, `volkus-compound-maps.json`, `volkus-pieces-a.json`,
`volkus-pieces-b.json`, `tomb-maps-raw.json`.
Caveats: label-to-piece matching is by nearest letter (verify by eye); on Volkus/Octarius maps the small placed JPEGs are
shadow plates, not outlines; the "mirrored" flag of placed images is unreliable.

**AO 2026 card-pack maps (pictures only):** transcription by hand from the image: Volkus/Armageddon maps sit on the 1"-grid
mat, so ±0.25" and ±5° are realistic, and snapping to the known Volkus geometry helps. Tomb World maps are grid-based, so
transcription is **exact** (grid edge + code + face). About 10–20 min per map.

## 4. Legal / redistribution facts (for the lead)

- Rules text and faction data stay out of the repo (CLAUDE.md rule 2; D5: the GW DMCA of 2026-11-12 against BSData was about
  rules text copied for apps). Map images and the AO card pack are GW products; the Hivesprawl, Octarius, Volkus-compound,
  Typhon, Shadowhunt and Tomb World maps are free downloads; the AO 2026 Armageddon/Volkus/Tomb World maps are in a paid
  product.
- Sizes of pieces (wall lengths, footprints) are measurements, not GW text or images. Positions transcribed from an official
  map are a numeric copy of GW's layout; whether to ship those is the lead's call. Alternative that ships nothing GW-derived
  (D21 pattern): the user loads their own GW PDF, the app extracts the layouts on the device. Card-pack maps would be
  user-entered. No GW images may be copied into the repo (the scratch extractions stay in git-ignored `local/`).

## 5. Data format proposal

**Terrain sets:** the existing `mapgen.js` format already fits (shape `L | T | I | rect | custom`, `walls`, `footprint`,
`count`, `blocksLos`, `solid`; `normalizeConfig` keeps unknown fields). Proposed additions, all optional:

- `src: ["<sourceId>#<page>"]`, `confidence: "verified" | "uncertain" | "unverified"` on the set (rules-data convention).
- per piece `key` (map-key letter), `traits: ["heavy", …]`, `parts: [{ id, traits }]`, `doors: [[x1, y1, x2, y2]]`,
  `measure: { status: "official" | "map-derived" | "community" | "user" | "estimate", tol: 0.05 }`, `inside: "<pieceId>"`
  (piece is placed inside another, e.g. Volkus L/M/N in a stronghold, so the generator must not place it on its own).
- grid killzones: `board: { w: 27.68, h: 23.86 }`, `grid: { cols: 7, rows: 6, cell: 3.81, x0: 0.52, y0: 0.49 }` and wall
  pieces with `cells: 2 | 1`, placed only on grid edges (the generator has no grid mode yet).

**Fixed map layout** (new; one per official or user map):

```json
{
  "id": "hivesprawl-1", "killzone": "hivesprawl", "terrainSet": "hivesprawl", "n": 1,
  "name": { "de": "Missionskarte 1", "en": "Mission Map 1" },
  "src": ["gw-aotc-en#p10"], "origin": "official-pdf",
  "deploy": "long",
  "dropZones": [ { "player": "A", "rect": [0, 0, 30, 3] }, { "player": "B", "rect": [0, 19, 30, 3] } ],
  "objectives": [ { "x": 21.76, "y": 7.16 }, { "x": 14.96, "y": 10.91 }, { "x": 9.18, "y": 14.83 } ],
  "pieces": [ { "piece": "manufactorum-ruin-a", "key": "A", "x": 23.36, "y": 18.97, "rot": 90 } ],
  "gridWalls": [ { "piece": "A3", "edge": [2, 3, "h"], "face": "N" } ]
}
```

- `x, y` = piece anchor, `rot` = counter-clockwise degrees; `rect` = `[x, y, w, h]` from the bottom-left corner.
- Territories follow from `deploy`; objective kind from the territory test (player objective wholly in own territory,
  centre objective on the centreline). `gridWalls` only for grid killzones (`edge = [col, row, "h"|"v"]`, `face` = art side).
- `origin`: `official-pdf` (extracted on the device), `transcribed` (by hand from a card), `user`, `generated`.

## 6. Unknown / not found

- Heights of every piece (needed only for Vantage / seeing over walls, not for the 2D map).
- Armageddon footprints and board size; Bheta-Decima gantry/condenser sizes and German piece names; Starter Set 2024 MDF pieces.
- Gallowdark wall lengths in cells (likely 2 / 1) and its scatter sizes; the TOP-ITD dimension graphic was not readable.
- Hivesprawl and Octarius-scatter real outlines (only art / plate rectangles are in the PDFs); wall lines inside the ruins.
- What Volkus L/M/N are physically; Volkus traits from an official source (core book).
- How exactly drawn outlines match the plastic (AOTC disclaimer); line width 0.21" means ±0.1" on every outline.
- Whether the Kill Team app ships maps as data; any machine-readable community map dataset (none found).

## 7. Schematics available online

### 7.1 What exists (and what does not)

| Source | Killzone(s) | What it shows | Format | Licence |
|---|---|---|---|---|
| GW mission-map PDFs (AOTC, AOTC25, VOLK, TYPH, SHADOW, TOMBMP, TOMBKZ; hub WC-DL) | Hivesprawl, Octarius, Volkus, Tomb World, Descent | Top-down maps at true scale: wall lines, floor polygons, doors, drop zones, objectives; per-piece top-down art | **PDF vector** (extractable to numbers, §3.3) | GW copyright, free download |
| AO 2026 card pack, reproduced on WP-AO26 | Armageddon, Volkus, Tomb World | The 18 AO 2026 maps | raster WebP inline images | GW copyright; Wahapedia reproduction |
| WP-KZ | all | Rules text; piece diagrams as images | HTML + images | none stated |
| TOP-ITD | Gallowdark | Board 70.3 × 60.7 cm, 9.7 cm squares, element height 6 cm, box contents table, a wall-dimension graphic | text + image | none stated |
| GH-ITD | Gallowdark | Reviewer measured walls/columns and drew them in Illustrator (per search snippet) | images | none stated; page refused our fetcher |
| BC-GDM | Gallowdark | Forum thread asking/answering wall and column sizes | text | forum |
| BC-GD | Gallowdark | Map workbook to recreate maps | PowerPoint | none stated |
| CYRAC | Octarius, WTC, Chalnath, Nachmund, Moroch (older) | Community map packs | images (Google Drive) | none stated |
| NECRO-BD | Bheta-Decima | Rules re-layout incl. a gantry-footprint picture (`bd-rules-gantry_footprint.png`), no numbers | PNG | none stated |
| Steam Workshop (Tabletop Simulator), e.g. a "KT24 Base Table (Development)" | Volkus maps (comments report breakage) | 3D tables; meshes could be measured | TTS mod | provenance unclear (likely ripped assets): not recommended |
| MakerWorld Volkus storage organiser https://makerworld.com/models/1908491 | Volkus | Storage inserts, no footprints | STL | per site |
| Web map builders, GitHub SVG/JSON repos, footprint STLs | – | **None found** for Kill Team killzones | – | – |

Conclusion: the "plenty of resources" are mostly pictures. The only true-scale schematics with numbers behind them are GW's
own vector map PDFs, which we can measure exactly. Everything below comes from them unless marked otherwise.

### 7.2 Volkus — confidence `uncertain` (map-derived; traits Wahapedia-only)

Local frame per piece: origin = lower-left of the piece's bounding box as drawn on TYPH Adversary map 01 / VOLK map 2;
walls are line centrelines. Doors are listed separately (they are Heavy; the walls stay continuous). `solid: true` on the
stronghold building polygons and heavy rubble is our 2D approximation of "blocks sight" (heights unknown).

```json
{
  "id": "volkus", "name": { "de": "Killzone: Volkus", "en": "Killzone: Volkus" },
  "board": { "w": 30, "h": 22 }, "confidence": "uncertain",
  "src": ["typh-en#adversary-map-01", "volk-en#map-2"],
  "pieces": [
    { "id": "stronghold-a", "key": "A", "name": { "de": "Stützpunkt A", "en": "Stronghold A" }, "shape": "custom", "count": 1,
      "walls": [[0.11, 7.81, 0.11, 0], [0.11, 0, 5.9, 0], [5.9, 0, 5.9, 7.81]],
      "footprint": [[6.01, 7.91], [0, 7.91], [0, 5.43], [1.17, 5.43], [1.98, 4.54], [3.18, 4.54], [4.23, 3.52], [4.23, 2.94], [4.7, 2.43], [6.01, 2.43]],
      "doors": [[3.89, 7.81, 5.78, 7.81]], "blocksLos": true, "solid": true, "measure": { "status": "map-derived", "tol": 0.1 } },
    { "id": "stronghold-b", "key": "B", "name": { "de": "Stützpunkt B", "en": "Stronghold B" }, "shape": "custom", "count": 1,
      "walls": [[7.91, 0, 7.91, 7.89], [7.91, 7.89, 0.11, 7.89], [0.11, 7.89, 0.11, 0]],
      "footprint": [[2.73, 3.19], [2.73, 4.01], [3.79, 6.1], [3.79, 8], [0, 8], [0, 0], [3.79, 0], [3.79, 2]],
      "doors": [[0.11, 2.38, 0.11, 4.27]], "upper": [[0, 0], [2.35, 0], [2.35, 2.13], [0, 2.13]],
      "blocksLos": true, "solid": true, "measure": { "status": "map-derived", "tol": 0.1 } },
    { "id": "large-ruin-c", "key": "C", "name": { "de": "Große Ruine", "en": "Large ruin" }, "shape": "custom", "count": 1,
      "walls": [[6.48, 4.24, 0.11, 4.24], [0.11, 4.24, 0.11, 0]],
      "footprint": [[0, 4.35], [0, 0.75], [1.23, 0.75], [1.46, 1.03], [3.24, 0.42], [3.48, 0.8], [4.27, 0.21], [4.72, 0.21], [4.89, 0.77], [5.99, 0.39], [5.99, 1.58], [5.59, 2.11], [5.99, 2.86], [5.99, 4.35]],
      "doors": [[0.11, 2.1, 0.11, 4.0]], "blocksLos": true, "solid": false, "measure": { "status": "map-derived", "tol": 0.1 } },
    { "id": "large-ruin-d", "key": "D", "name": { "de": "Große Ruine", "en": "Large ruin" }, "shape": "custom", "count": 1,
      "walls": [[0, 3.75, 5.63, 3.75], [5.63, 3.75, 5.63, 0]],
      "footprint": [[3.11, 0.37], [3.47, 0.79], [4.32, 0.37], [5.74, 0.37], [5.74, 3.85], [0, 3.85], [0, 3.41], [0.68, 2.77], [0.92, 3.07], [1.34, 3.07], [1.84, 2.25], [1.84, 1.84], [2.39, 1.65], [2.04, 0.55], [2.2, 0.37]],
      "doors": [[3.09, 3.75, 4.99, 3.75]], "blocksLos": true, "solid": false, "measure": { "status": "map-derived", "tol": 0.1 } },
    { "id": "small-ruin-e", "key": "E", "name": { "de": "Kleine Ruine", "en": "Small ruin" }, "shape": "L", "params": { "a": 5.42, "b": 2.79 }, "count": 1, "blocksLos": true },
    { "id": "small-ruin-f", "key": "F", "name": { "de": "Kleine Ruine", "en": "Small ruin" }, "shape": "L", "params": { "a": 4.55, "b": 1.44 }, "count": 1, "blocksLos": true },
    { "id": "heavy-rubble-g", "key": "G", "name": { "de": "Schwere Trümmer", "en": "Heavy rubble" }, "shape": "rect", "params": { "w": 3.03, "d": 1.07 }, "count": 1, "solid": true },
    { "id": "heavy-rubble-h", "key": "H", "name": { "de": "Schwere Trümmer", "en": "Heavy rubble" }, "shape": "rect", "params": { "w": 2.74, "d": 0.97 }, "count": 1, "solid": true },
    { "id": "light-rubble-i", "key": "I", "name": { "de": "Leichte Trümmer", "en": "Light rubble" }, "shape": "rect", "params": { "w": 3.56, "d": 2.06 }, "count": 1, "solid": false },
    { "id": "light-rubble-j", "key": "J", "name": { "de": "Leichte Trümmer", "en": "Light rubble" }, "shape": "rect", "params": { "w": 2.43, "d": 0.73 }, "count": 1, "solid": false },
    { "id": "light-rubble-k", "key": "K", "name": { "de": "Leichte Trümmer", "en": "Light rubble" }, "shape": "rect", "params": { "w": 2.07, "d": 0.76 }, "count": 1, "solid": false },
    { "id": "stronghold-part-l", "key": "L", "inside": "stronghold-b", "shape": "rect", "params": { "w": 3.41, "d": 1.91 }, "count": 0 },
    { "id": "stronghold-part-m", "key": "M", "inside": "stronghold-a", "shape": "rect", "params": { "w": 2.47, "d": 1.6 }, "count": 0 },
    { "id": "stronghold-part-n", "key": "N", "inside": "stronghold-b", "shape": "rect", "params": { "w": 2.42, "d": 1.17 }, "count": 0 }
  ]
}
```

Notes: `rect` anchors at the centre (mapgen convention), `L` at the corner; the `custom` pieces anchor at their local
origin (lower-left). Light rubble K is drawn at 45° on its map (rectangle 2.07 × 0.76 recovered from the rotated outline).
L/M/N have `count: 0` because they sit in the stronghold courtyards (where exactly differs per map).

### 7.3 Hivesprawl — confidence `uncertain` (art rectangles only; traits official)

```json
{
  "id": "hivesprawl", "name": { "de": "Killzone: Makropolweite", "en": "Killzone: Hivesprawl" },
  "board": { "w": 30, "h": 22 }, "confidence": "uncertain", "src": ["gw-aotc-en#p10-12"],
  "note": { "de": "Maße = Umriss der Kartengrafik, keine Wandlinien.", "en": "Sizes = map art bounds, no wall lines." },
  "pieces": [
    { "id": "manufactorum-ruin-a", "key": "A", "shape": "rect", "params": { "w": 6.18, "d": 4.77 }, "count": 1, "solid": false },
    { "id": "manufactorum-ruin-b", "key": "B", "shape": "rect", "params": { "w": 4.84, "d": 4.38 }, "count": 1, "solid": false },
    { "id": "manufactorum-ruin-c", "key": "C", "shape": "rect", "params": { "w": 6.18, "d": 3.06 }, "count": 1, "solid": false },
    { "id": "manufactorum-ruin-d", "key": "D", "shape": "rect", "params": { "w": 6.35, "d": 3.17 }, "count": 1, "solid": false },
    { "id": "ruin-corner-e", "key": "E", "shape": "rect", "params": { "w": 2.88, "d": 1.79 }, "count": 1, "solid": false },
    { "id": "ruin-corner-f", "key": "F", "shape": "rect", "params": { "w": 2.82, "d": 1.8 }, "count": 1, "solid": false },
    { "id": "ruin-corner-g", "key": "G", "shape": "rect", "params": { "w": 3.01, "d": 1.67 }, "count": 1, "solid": false },
    { "id": "ruin-corner-h", "key": "H", "shape": "rect", "params": { "w": 1.8, "d": 1.6 }, "count": 1, "solid": false },
    { "id": "capacitor-cluster", "key": "I", "shape": "custom", "count": 1, "solid": true,
      "footprint": [[0, 0], [4.15, 0], [4.15, 1.7], [0, 1.7]], "note": "second part 2.63 × 1.37 beside it" },
    { "id": "generator-shrine", "key": "J", "shape": "rect", "params": { "w": 3.38, "d": 2.58 }, "count": 1, "solid": true },
    { "id": "galvanic-pylon", "key": "K", "shape": "rect", "params": { "w": 4.0, "d": 1.88 }, "count": 2, "solid": false, "note": "length 3.46–4.56 on the maps (cable)" },
    { "id": "shock-array", "key": "L", "shape": "rect", "params": { "w": 4.83, "d": 1.59 }, "count": 1, "solid": false, "blocksLos": false },
    { "id": "rockcrete-barricade", "key": "M", "shape": "rect", "params": { "w": 3.7, "d": 1.24 }, "count": 2, "solid": false }
  ]
}
```

The 6 fixed Hivesprawl layouts (positions, rotations, drop zones, objectives) are in
`local/tmp/research/hivesprawl-layouts.json` (scratch, not for the repo until the lead decides, §4).

### 7.4 Tomb World — confidence `uncertain` (map-derived grid; traits official)

```json
{
  "id": "tomb-world", "name": { "de": "Killzone: Gruftwelt", "en": "Killzone: Tomb World" },
  "board": { "w": 27.68, "h": 23.86 }, "grid": { "cols": 7, "rows": 6, "cell": 3.81, "x0": 0.52, "y0": 0.49 },
  "confidence": "uncertain", "src": ["gw-tombmp-de#missionskarten-1-6", "gw-tombkz-de#p1"],
  "pieces": [
    { "id": "long-wall", "key": "A1-A4", "shape": "I", "params": { "l": 7.62 }, "cells": 2, "count": 8, "blocksLos": true },
    { "id": "short-wall", "key": "B1-B4", "shape": "I", "params": { "l": 3.81 }, "cells": 1, "count": 8, "blocksLos": true },
    { "id": "teleport-pad", "key": "T", "shape": "rect", "params": { "w": 2.36, "d": 2.36 }, "count": 2, "solid": false, "blocksLos": false },
    { "id": "sarcophagus", "key": "C1", "shape": "rect", "params": { "w": 3.15, "d": 2.44 }, "count": 1, "solid": false },
    { "id": "debris-c2", "key": "C2", "shape": "rect", "params": { "w": 2.36, "d": 1.77 }, "count": 1, "solid": false },
    { "id": "debris-c3", "key": "C3", "shape": "rect", "params": { "w": 1.85, "d": 1.85 }, "count": 1, "solid": false },
    { "id": "debris-c4", "key": "C4", "shape": "rect", "params": { "w": 1.69, "d": 1.69 }, "count": 1, "solid": false },
    { "id": "debris-c5", "key": "C5", "shape": "rect", "params": { "w": 1.5, "d": 1.5 }, "count": 1, "solid": false }
  ]
}
```

Walls must sit on grid lines (x = 0.52 + 3.81·i, y = 0.49 + 3.81·j); free placement would not match the physical board.
Hatchway / breach variants (A1, A3, A4, B2, B3) add an access point in the middle of the wall (state open/closed).
Gallowdark can reuse this grid (community-confirmed 9.7 cm squares); its wall counts per TOP-ITD are 8 long and 6 short.

### 7.5 Octarius (legacy) — confidence `uncertain` (walls map-derived from AOTC25 map 1; scatter = plate rectangles)

```json
{
  "id": "octarius", "name": { "de": "Killzone: Octarius", "en": "Killzone: Octarius" },
  "board": { "w": 30, "h": 22 }, "confidence": "uncertain", "src": ["gw-aotc25-en#p9"],
  "pieces": [
    { "id": "ramshackle-wall-a", "key": "A", "shape": "custom", "count": 2, "blocksLos": true,
      "walls": [[0, 0.66, 0.77, 0.66], [0.77, 0.66, 0.95, 0.31], [0.95, 0.31, 1.31, 0], [1.31, 0, 1.81, 0], [1.81, 0, 2.27, 0.33], [2.27, 0.33, 2.58, 0.33], [2.58, 0.33, 3.66, 0.47], [3.66, 0.47, 3.66, 1.98], [3.66, 1.98, 3.04, 2.53], [3.04, 2.53, 3.04, 4.28], [3.04, 4.28, 3.46, 4.73], [3.46, 4.73, 3.46, 6.57]],
      "doors": [[3.04, 2.58, 3.04, 4.24]] },
    { "id": "ramshackle-wall-b", "key": "B", "shape": "custom", "count": 2, "blocksLos": true,
      "walls": [[0.23, 6.81, 0.23, 2.56], [0.23, 2.56, 0, 2.56], [0, 2.56, 0, 0], [0, 0, 1.27, 0], [1.27, 0, 1.81, 0.28], [1.81, 0.28, 3.15, 0.28]],
      "doors": [[0.23, 2.66, 0.23, 5.11]] },
    { "id": "oil-pump", "key": "C", "shape": "rect", "params": { "w": 6.14, "d": 4.46 }, "count": 1, "solid": true },
    { "id": "barricade-d", "key": "D", "shape": "I", "params": { "l": 6.8 }, "count": 1, "blocksLos": false },
    { "id": "barricade-e", "key": "E", "shape": "I", "params": { "l": 4.99 }, "count": 1, "blocksLos": false },
    { "id": "barricade-f", "key": "F", "shape": "I", "params": { "l": 5.81 }, "count": 1, "blocksLos": false },
    { "id": "scrap-pile-g", "key": "G", "shape": "rect", "params": { "w": 5.25, "d": 3.58 }, "count": 1, "solid": false },
    { "id": "scrap-pile-h", "key": "H", "shape": "rect", "params": { "w": 4.16, "d": 3.62 }, "count": 1, "solid": false },
    { "id": "scrap-pile-i", "key": "I", "shape": "rect", "params": { "w": 2.94, "d": 2.68 }, "count": 1, "solid": false }
  ]
}
```

### 7.6 Result per killzone

| Killzone | Data good enough to generate maps? |
|---|---|
| Volkus | **Yes** (walls + floors + rubble, map-derived ±0.1"; heights unknown) |
| Tomb World | **Yes, with a grid mode** (exact grid; scatter sizes approximate) |
| Hivesprawl | **Yes, coarse** (rectangles; ruins have no wall lines → LOS through ruins is a guess) |
| Octarius (legacy) | **Yes, coarse** (walls good, scatter rectangles) |
| Gallowdark (legacy) | Grid yes, wall lengths unverified, scatter unknown → only with user confirmation |
| Armageddon | **No** (no footprints anywhere) |
| Bheta-Decima (legacy) | **No** (gantry lengths unknown) |
