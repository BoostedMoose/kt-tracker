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
| G7 | UI collection labels | "Initiative-Karten" (retailer listing only), "Einsatzarten" (opTypes, own wording), "Universalaktion" (action type) | As listed, flagged |
| G6 | GW inconsistencies | "Marker aufsammeln" vs "aufheben"; "Geheimeinsatz" vs "Geheimoperation"; "Durchbruch" vs "Bresche" | Majority form, per glossary recommendation |
