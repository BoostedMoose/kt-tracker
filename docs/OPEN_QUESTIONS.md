# Open questions

Rules points that are not yet `verified`. Each entry: topic, question, what sources say, what the app currently does.
Remove an entry when the entity is set to `verified`, and mention it in PROGRESS.
**Ways to resolve:** official German app/core book (the user owns it, so could check), physical AO 2026 cards, later GW update logs.

## Core rules (`docs/research/core-rules.md`)
| # | Topic | Question | Sources so far | Current app behaviour |
|---|---|---|---|---|
| C1 | AO initiative cards | Is a card discarded after one use? | Wording implies it; not stated | Treat as single-use; badge "unbestätigt" |
| C2 | Hit/Save cap | Is there a general "can't improve beyond 2+" limit? | Not in current core text (2021-edition rule). Only specific caps, e.g. Portable Barricade | No general cap; apply specific caps only |
| C3 | Melee assists | Is the +1 Hit per assisting operative capped? | Core text states no cap | No cap |
| C4 | CP bank | Is there a maximum number of CP you can hold? | None found | No cap |
| C5 | Brutal at range | Does Brutal apply to shooting? | Wording doesn't restrict it to melee; in practice it only appears on melee weapons | Literal reading: `appliesTo: [fight, shoot]` (blocking with crits only), with a note in the pack |
| C6 | Team composition | Do teams always have 4 strategy ploys + 4 firefight ploys + 4 equipment? | Pattern, not a core rule | Don't assume; data-driven |
| C7 | Obscured vs crit rules | With all crits retained as normals, do Punishing, Rending, Stun, Devastating and Piercing Crits ever trigger? Can Severe be used? | Literal reading of Obscured | None of them trigger; Severe not offered. The discard may be any success, including an Accurate die |
| C8 | Retain interactions | Can Rending target an Accurate die or the die Punishing kept? Can Severe target an Accurate die? | "A die is retained once" vs "changes a retained die" | Rending: no. Severe: yes |
| C9 | Stacking | Piercing x + Piercing Crits y on one weapon; the same rule twice with different x | Not addressed | No stacking: the best x applies; 2+ Accurate instances (incl. Vantage) = Accurate 2 |
| C10 | Saturate + Protective | Does Protective still improve the save when Saturate removes the cover save? | Saturate removes the cover *save*, not "in cover" | Protective still applies |
| C11 | Devastating ends sequence | When Devastating takes the target to 0 in shooting/fighting, is the rest unresolved? | Incapacitated operatives are removed | Yes: in a fight, both sides' Devastating applies, then the fight ends |
| C12 | Fight re-roll order | Must re-rolls in a fight alternate in official order (initiative first)? | Core sequencing rule | Engine accepts any order; UI guides the official order |
| C13 | Hot in a fight | Does Hot apply after a fight that ended early? | Not addressed | Every fighter still in play that used a Hot weapon rolls |
| C14 | Cover save | Is a cover save optional? | Wording "can" | Optional; with improved cover, the defender chooses crit or second normal |

## Approved Ops 2026 (`docs/research/approved-ops-2026.md`)
| # | Topic | Question | Sources so far | Current app behaviour |
|---|---|---|---|---|
| A1 | Card text source | The full 2026 card text comes only from Wahapedia's transcription | GW publishes only the tournament companion + update logs | All AO 2026 op entities `uncertain` until checked against the physical cards |
| A2 | Kill Op table | 6 enemy operatives, grade 3: 3 kills (2026 transcription) or 4? | Official GW table (Volkus Compound mission pack, DE/EN) and Wahapedia AO 2025 say **4**; only the 2026 transcription says 3 | Use 3 (2026), flagged via `uncertainCells`, 4 kept in `history`. Check the physical Kill Op card |
| A3 | Blood Rites | Scoring mentions "Ritual" markers. Probably a transcription error for its Ceremony markers | Wahapedia only | Use Ceremony markers, flagged |
| A4 | Signal Pulse | Is an "activated" objective shared between players or tracked per player? | Inferred | Per player, flagged |
| A5 | Tac Op German names | Official German names of the 12 Tac Ops for 2026 aren't online | none | Unofficial German names with "unbestätigt" badge |
| A6 | Other German names | Initiative cards, 2026 mission actions and mission markers | none official found | Own wording, flagged |
| A7 | Initiative tie: card gain | On a tie, who counts as roll-off loser for gaining the card? | Inferred | The player currently holding initiative (= tie loser) |
| A8 | Flare / Blood Ritual in TP1 | Cards don't say "not in TP1" | Markers only appear from TP2 | `tpMin` 1 in data; effectively TP2+ |
| A9 | Seekers / Intercept Enemy Plans | "End of each TP" scoring, but nothing can score in TP1 | Card text | Modelled from TP2 |
| A10 | Tac op VP before reveal | Do tac op VP count only once revealed? | Not stated | Not modelled as a rule |
| K1 | Volkus killzone rules | Condensed Stronghold, fire steps etc. are only in the core book | Wahapedia only | `uncertain` |

## German terminology (`docs/research/german-terms.md`)
| # | Term | Question | Current choice |
|---|---|---|---|
| G1 | APG | Full form never printed | "Aktionspunktgrenze (APG)" |
| G2 | AP | Full form never printed | "Aktionspunkte (AP)" |
| G3 | Firefight phase steps | Step names | "Befehl festlegen", "Aktionen ausführen", "Eingesetzt" (inferred) |
| G4 | Shoot/Fight sub-steps | Headings never appear | Worded from the Lite rules |
| G5 | Category names | "Universal actions", "Team rules" | "Allgemeine Aktionen", "Teamregeln" (guess) |
| G6 | GW inconsistencies | "Marker aufsammeln" vs "aufheben"; "Geheimeinsatz" vs "Geheimoperation"; "Durchbruch" vs "Bresche" | Majority form, per glossary recommendation |
| G7 | UI collection labels | "Initiative-Karten" (retailer listing only), "Einsatzarten" (opTypes, own wording), "Universalaktion" (action type) | As listed, flagged |
| G8 | "composition" (team selection rules) | Not in the glossary | "Zusammenstellung" / "Auswahlregeln des Teams" (own wording) |

## Kill team data: roster editor and KTDash import
| # | Question | Evidence | Current handling |
|---|---|---|---|
| R1 | Heavy (x only) | DATA_FORMAT names only Dash and Reposition | Picker offers those two; other move actions unconfirmed |
| R2 | Stat input limits | Not a rule; editor sanity checks only | RW/TW 2–6, APG/LP ≥ 1, SW ≥ 0 |
| R3 | KTDash weapon type `E` (granted by equipment) | KTDash data model | Kept as ranged weapon with `fromEquipment` and a warning; combat treats it as ranged |
| R4 | Same team id in two packs | Import behaviour | Later import replaces the earlier team ("replaced") |
| K2 | `Torrent 0"` on some KTDash weapons | 5 teams; core parser requires x > 0 | Imported as team-rule token `*torrent:0` (shown, not applied). Decide whether Torrent 0" is real Torrent |
| K3 | KTDash ploy CP | KTDash has no CP field | Every imported ploy gets `cp: 1`; user can edit |
| K4 | KTDash team rules without text | 14 entries undefined in the seed | Listed in `diagnostics.undefinedTeamRules`; UI shows "no text" |

## Combat assistant (agent H)
| # | Question | Evidence | Current handling |
|---|---|---|---|
| C15 | Devastating x with distance: splash per crit? | Rule: each retained crit inflicts x; the splash sentence follows it | Splash = x × retained crits to each chosen operative (players choose who is visible and in range) |
| C16 | Blast secondaries: vantage (Accurate) and Protective | Rule only says cover and Obscured are inherited | Per-target player choice, not inherited |
| C18 | Ammo resupply re-roll with Blast/Torrent | Per sequence or once per action unclear | Not carried over; players re-tick it per sequence |
| C19 | Can the shooter be its own Blast secondary target? | Not verified | Shooter is never offered as a secondary |
| C17 | Weapon rules from imported packs in combat | `known` only has core rules | Imported/custom rules show as chips, not resolved |

## Game flow (2026-12-19, second pass)
| # | Question | Evidence | Current handling |
|---|---|---|---|
| F1 | Lite Rules with a mission pack | Lite text: "normally played with a mission from a mission pack" | Lite mode runs without a mission pack (no predefined scoring); combining Lite with Approved Ops is not offered |
| F2 | Lite Rules and datacard actions | Lite lists six actions; kill team rules are still used | Lite hides all other core/mission actions but keeps an operative's own datacard actions |
| F3 | Marker-specific action limits (`perMarkerPerBattle`) | The app does not track single markers | Asked as a condition ("marker already fired?"), not counted |
| F4 | Tac op reveal "first marker placed" | The app cannot see marker placement | Player reveals by hand (score sheet → Geheimeinsatz → Offenbaren) |
| G9 | Glossary terms marked uncertain | 11 of 204 entries | Aktionspunktgrenze, Aktionspunkte, Befehl festlegen, Aktionen ausführen, Waffe(n) wählen, Verteidigungswürfel abhandeln/werfen, Universalaktion, Teamregeln, Ausgewogenes Spiel |

## Rules-interaction audit (2026-12-19)
| # | Question | Evidence | Current handling |
|---|---|---|---|
| A1 | Hot with an effective Hit of 7+ (6+ and injured) | Literal text: damage if the roll is less than the Hit stat | A roll of 6 inflicts 12 damage; no source addresses it |
| A2 | Fight: "blocking" when the opponent only has crits left and the die is a normal | Research covers only "no unresolved successes" | The die may be spent as a block without a target (discarded) |
| A3 | Heavy and Range | Parsed into the weapon profile | Shown as rule chips; not enforced or asked (the app does not track movement or distance) |
| A4 | Limited | `operative/use-weapon` exists | Not booked automatically; hint in the assistant only |
| A5 | Guard end conditions "moves or is set up" and "enemy ends an action within its control range without interrupt" | The app cannot see positions | Manual ("Wachsamkeit beenden" on the operative / in the guard offer) |
| A6 | May a Conceal operative with a Silent weapon Guard? | Guard is treated as Shoot; Silent allows Shoot on Conceal; sources do not combine them | Barred |
| A7 | "With multiple re-rolls, one at a time": several dice of one source, or several sources? | core-rules.md §3 | Read as both: Relentless/Ceaseless die by die (D17) |


## Map generator (2026-12-19)
- M1: Volkus small ruin E: legs swapped against `docs/research/killzone-terrain.md` §7.2 (the shipped version matches
  the maps; the research doc needs the fix). Stronghold walls differ per map, so layouts carry their own walls.
- M2: Doors, Tomb World hatchways and breach points count as closed for sight; widths unknown. For paths, hatchways
  and breach points cost +6" / +12" (our estimate, D25).
- M3: Hivesprawl ruins are whole art rectangles (no wall lines in the source); Octarius oil pump treated as walk-in.
- M4: Octarius piece names are our own (German AO 2025 companion not checked).
- M5: Tomb World random maps: drop zones and markers are free settings. The AO 2026 maps show drop zones from the board
  edge to the first grid line (short edges on maps 1-3, long edges on 4-6) and 3 markers; access points and the Necron
  side of those maps are not modelled.
- M6: Typhon layouts leave out the Tyranid infestation pieces (placeholders only); Hivesprawl source pages assumed.
- M7: Heights known only for MDF (user), Volkus strongholds/large ruins and Hivesprawl ruins (community); missing for
  Octarius, Armageddon, scatter and the Volkus courtyard walls. Sight starts at the base centre, no head height.
- M8: AO 2026 maps come from Wahapedia's pictures; fidelity to the printed GW cards unknown. Strongholds are drawn
  closed on four sides there; stronghold A's door is drawn about 0.4" from the set's position.
- M9: Volkus AO 2026 map 6: one marker lies in stronghold B's walled courtyard (door on the board edge): reachable only
  by climbing; wall height unknown.
- M10: Tomb World AO 2026 map 2 has two short walls off the grid edges (cell middle to cell middle).

## Rules sources and diagrams (2026-12-19)
- R1: `core/concepts:intervening`: start point of targeting lines (any point of the attacker's base, 1 mm, every
  facing part of the target's base) is only in Wahapedia's core book transcription; needs a check in the printed book.
- R2: Hot with Blast/Torrent: if a Hit modifier applies to one sequence only, which Hit does the single D6 use? The
  engine uses the last sequence's.
- R3: Accurate: the German Lite Rules omit the "several instances → Accurate 2" sentence; app follows English Lite.
- R4: C8 is settled by the update log FAQ (a die is retained once; Severe may change a retained die).
- R5: Diagrams still missing: Blocking terrain, shots from below onto Vantage, Guard, hatchways, smoke, initiative cards.
