# Kill Team – Approved Ops 2026 ("Genehmigte Einsätze 2026") – App Spec / Research Notes

Research date: 2026-12-19. All card text below is **paraphrased**. The numbers come from the sources named for each item.

## 0. Sources & confidence legend

| Tag | Meaning |
|---|---|
| **[V-WP]** | Verified: Wahapedia transcription of the 2026 card pack, https://wahapedia.ru/kill-team3/the-rules/approved-ops-2026/ (fetched today; includes the Tournament Companion) |
| **[V-WC]** | Verified: official Warhammer Community article or PDF (URL given) |
| **[V-DE]** | Verified: official German GW PDF (URL given) |
| **[U]** | Uncertain / inferred / not found in an official source |

Key sources:
- WarCom, "Shake up your games with Kill Team Approved Ops 2026" (4 Dec 2026): https://www.warhammer-community.com/en-gb/articles/kgxjgcwa/shake-up-your-games-with-kill-team-approved-ops-2026/
- Wahapedia Approved Ops 2026: https://wahapedia.ru/kill-team3/the-rules/approved-ops-2026/
- Wahapedia Approved Ops 2025 (for the diff): https://wahapedia.ru/kill-team3/the-rules/approved-ops-2025/
- Tournament Companion 2026 (EN PDF, dated 09-12): https://assets.warhammer-community.com/eng_09-12_kill_team_approved_ops_2026_key_downloads_tournament_companion-vhztk7wb6x-msxmxtfjb5.pdf
- Turnierleitfaden 2026 (DE PDF): https://assets.warhammer-community.com/ger_09-12_kill_team_approved_ops_2026_key_downloads_tournament_companion-mpdd0mu1ja-rohpfu6vha.pdf
- Genehmigte Einsätze Update-Log (DE PDF, 02-12-2026): https://assets.warhammer-community.com/ger_02-12_kt_key_downloads_approved_ops_update_log-1gzhq18q4k-psvjn7ky0l.pdf
- Killzone: Armageddon terrain rules (DE PDF, 09-12-2026): https://assets.warhammer-community.com/ger_09-12_kill_team_mission_packs_killzone_armageddon-xeb7vvpcea-tev60wq1dk.pdf
- WarCom, "Approved Ops 2025 – snatch the initiative…" (4 Aug 2025): https://www.warhammer-community.com/en-gb/articles/mhstieyb/kill-team-approved-ops-2025-snatch-the-initiative-and-secure-new-objectives/
- WarCom, "The Kill Team Rules Update December 2026" (2 Dec 2026): https://www.warhammer-community.com/en-gb/articles/nvmk1oyg/the-kill-team-rules-update-december-2026/

### Edition / product status [V-WC] / [V-WP]
- The game is still **Kill Team 3rd edition** (the Sept 2024 core rules). There was **no new edition in 2025 or 2026**. The 2026 Tournament Companion still says "all kill teams with 3rd edition rules". The Core Book on Wahapedia has been updated in place (latest update Dec 2026).
- **Approved Ops 2026 card pack** (GW 102-07; German: "Kill Team: Kartenset Genehmigte Einsätze 2026"). Pre-orders opened Sat 5 Dec 2026, alongside the *Kill Team: Armageddon* box (Legion of the Damned vs Nobz Mob, plus the new Killzone: Armageddon). Release is **19 Dec 2026** (retailer listings; WarCom gives the pre-order date). Contents per retailer listings: 40 cards + 2 leaflets, i.e. 9 Crit Op cards, 12 Tac Op cards, Kill Op, Primary Op and Initiative cards, and map leaflets. [V-WC for the pre-order; retailers for the date and contents]
- The 2026 pack **replaces Approved Ops 2025** as the current competitive pack. 2025 still received an update in Nov/Dec 2026 (Dominate), so expect a transition period.

---

## 1. Mission sequence (Approved Ops 2026) [V-WP], identical to 2025 apart from the killzone list

The game has **5 stages**. App-friendly step list:

### 1. Set Up the Battle
1. **Each player selects a kill team.**
2. **Determine the killzone and set up terrain** (pick one of the 6 maps for that killzone; random or chosen). Make sure every terrain type is specified (Light/Heavy/Vantage/etc.).
3. **Determine one shared Crit Op** (random 1–9 or chosen; tournaments pick it per round) **and set up objective markers.**
   - All objective markers go on the killzone floor, except in Killzone: Bheta-Decima.
   - In 2026 the **map cards show the objective positions**. Each map has **3 objective markers**: one wholly within each player's territory (= *that player's objective marker*) and one on the centreline (= *centre objective marker*). [V-WP rules text; the 3-marker layout was checked visually on Wahapedia map images Armageddon 1 and Tomb World 1; the card text (Signal Pulse "control 3", Sequence Code "own + centre") implies 3]
4. **Roll-off.** The winner decides who has initiative. Re-roll ties, per the core Roll-off rule.
5. **The player with initiative picks a drop zone.** The opponent gets the other drop zone **and gains the Re-roll initiative card.**

### 2. Select Operatives
6. Each player **secretly selects operatives** (following their kill team's selection rules), then **both reveal at once**.
7. Each player **secretly selects up to 4 equipment options** (no option more than once per player), then **both reveal at once**.
8. **Each player starts with 2 CP.**
9. Each player **secretly selects 1 Tac Op** from one of their kill team's archetypes (Infiltration, Recon, Security, Seek & Destroy; the team's rules list its archetypes, usually 2).

### 3. Set Up Operatives
10. **Pre-battle equipment:** players alternate setting up equipment that is set up before the battle (ladders, barricades, mines, etc.), **one item at a time** (not one option at a time), **starting with the player with initiative**.
11. **Operatives:** players alternate setting up **one third of their kill team (rounded up)** per turn, **starting with the player with initiative**. Each operative must be **wholly within its own drop zone** and gets a **Conceal order**. With 3 batches each the alternation is A, B, A, B, A, B.
   - **There is no generic Scouting step** in this edition. Some kill-team rules and equipment have their own pre-battle or "Set Up Operatives" step effects (e.g. Infiltrate, markers); the app can offer a free-text "team-specific pre-battle rules" reminder. [V-WP core; reminder idea is a design suggestion]

### 4. Play the Battle (4 turning points)
Each turning point (TP) = **Strategy phase** (1 Initiative → 2 Ready → 3 Gambit) → **Firefight phase** (alternating activations, counteract). [V-WP core rules]

**Initiative (every TP, including TP1), Approved Ops override:**
- Both players roll a D6. **Ties are not re-rolled.**
- Any **kill-team rules** that affect the roll-off are used first, starting with the player who is currently losing the roll-off.
- Then, starting with the **loser** of the roll-off, players alternate **playing one initiative card or passing**, until both pass in a row.
  - **Re-roll card:** re-roll your own initiative dice. If used after you have modified your result, the new roll replaces all your modifications so far.
  - **+1/−1, +2/−2, +3/−3 cards:** change your own result up or down by that amount. The result may go above 6 or below 1. Example: a roll of 5 with +2/−2 becomes 3 or 7.
  - Cards are single-use (spent when played). [U: "single-use" is not in the transcribed text; inferred from the cards being "gained" and Wahapedia's generator letting you spend them]
- The **winner decides who has initiative.**
- **Tie:** the player who does **not currently** have initiative wins. In TP1, "currently" means the setup initiative holder.
- **Card gain:** except in TP4, the **loser of the roll-off** gains the initiative card numbered for this TP: TP1 → +1/−1, TP2 → +2/−2, TP3 → +3/−3. This goes to the roll-off loser, **not** to the player without initiative.
- Net card flow: the player without the setup initiative starts with the Re-roll card. Each TP's roll-off loser picks up a modifier card.

**Ready step (core):** each player gains 1 CP; **from TP2 on, the player without initiative gains 2 CP instead**. Ready all operatives (flip the order tokens to ready).

**Gambit step (core):** starting with the initiative player, players alternate using a STRATEGIC GAMBIT or passing until both pass in a row. Each gambit can be used at most once per TP.
- **TP1, required gambit:** each player **secretly selects a Primary Op** (Crit, Kill or Tac), e.g. a face-down card or a die under a cup.
- Several Tac Ops have their own gambits in TP2+ (see section 3).

**Firefight phase (core):** the initiative player activates first, then players alternate. When one side is all expended, the other side's remaining activations continue, and the expended side may **counteract** (an expended operative with an Engage order does one free 1AP action, excluding Guard, moving at most 2"; once per operative per TP).

**Scoring caps:** each player can score **at most 6 VP from each op** (Crit, Kill, Tac).

### 5. End the Battle
- The battle ends after **4 turning points**. If one player has no operatives left in the killzone, the other player plays out the remaining TPs.
- **Primary Op reveal:** both reveal at the same time. Each scores **bonus VP = half the VP scored from that op, rounded up** (max +3 because of the 6 VP cap).
- **Winner:** most VP. **A tie is a draw.** There is no in-game tiebreaker; the Tournament Companion explicitly discourages per-game tiebreakers.
- **Maximum possible score:** 6 + 6 + 6 + 3 = **21 VP**.

Lookup table: primary bonus by op VP: 0→0, 1→1, 2→1, 3→2, 4→2, 5→3, 6→3.

---

## 2. Crit Ops – Approved Ops 2026 (9 cards) [V-WP]; names confirmed by WarCom (Secure/Loot/Transmission kept, Signal Pulse, Sequence Code) and the DE companion (all 9 German names)

Shared rules for all crit ops:
- Mission actions are **1AP** unless stated otherwise.
- They **cannot be performed in TP1** unless stated otherwise.
- They **cannot be performed while within control range of an enemy operative**.
- "Control" and "contest" use the core objective rules.
- Max from any crit op is 6 VP (the cap).

Tournament groupings (Companion: pick one per round for variety): **{1 Secure, 2 Loot, 3 Transmission}**, **{4 Align Data-Spirits, 5 Sacred Ground, 7 Signal Pulse}**, **{6 Key Extraction, 8 Unlock Archeotech, 9 Sequence Code}**.

| # | EN name | DE name (official, DE Turnierleitfaden 2026) [V-DE] |
|---|---|---|
| 1 | Secure | Sichern |
| 2 | Loot | Plündern |
| 3 | Transmission | Übertragung |
| 4 | Align Data-Spirits | Datengeister ausrichten |
| 5 | Sacred Ground | Geweihter Boden |
| 6 | Key Extraction | Schlüssel entfernen |
| 7 | Signal Pulse | Signalimpuls |
| 8 | Unlock Archeotech | Archäotech erschließen |
| 9 | Sequence Code | Codesequenz |

### 1. Secure
- **Action: Secure (1AP).** One objective the active operative controls becomes *secured* by your team. It stays secured until the enemy secures it. Not in TP1; not within enemy control range.
- **VP, at the end of each TP after the first (TP2–4):** +1 if your team has secured ≥1 objective; +1 if your team has secured more objectives than the opponent.
- Max 2/TP × 3 = **6**.
- App state: per objective, `securedBy: none|A|B`.

### 2. Loot
- **Action: Loot (1AP).** One objective the active operative controls is looted. Not in TP1; not within enemy control range; not if that objective was already looted this TP (by anyone).
- **VP:** +1 each time a friendly operative performs Loot, **max 2 VP per TP**.
- TP2–4 → max **6**.
- App state: per objective, `lootedThisTP` (reset each TP).

### 3. Transmission
- **Action: Initiate Transmission (1AP).** One objective the active operative controls is *transmitting* until the start of the next TP. Not in TP1; not within enemy control range.
- **VP, at the end of each TP after the first:** +1 if friendly operatives control any transmitting objective; +1 if they control more transmitting objectives than the enemy does.
- Max **6**.
- App state: per objective, `transmitting` (cleared at the start of each TP).

### 4. Align Data-Spirits
- **Additional rule:** in the **Ready step of each TP after the first**, every objective controlled by friendly operatives becomes *aligned* to your team for that TP.
- **Action: Convert Data-Spirit (1AP).** Choose one of:
  - (a) one objective you control that is aligned to the opponent becomes **unaligned**; or
  - (b) one objective you control that is **unaligned** becomes aligned to you for that TP.
  - Not in TP1; not within enemy control range.
- **VP, at the end of each TP after the first:** +1 per objective aligned to your team, **max 2 VP per TP**.
- Max **6**.
- App state: per objective, `alignedTo: none|A|B` (recomputed in the Ready step, valid for the TP).

### 5. Sacred Ground
- **Additional rule:** at the **end of each TP after the first**, each objective your operatives control that isn't consecrated becomes *consecrated by you*.
- **Action: Desecrate (1AP).** One objective the active operative controls that is consecrated by the enemy is no longer consecrated. Not in TP1; **not if an enemy operative contests that marker**; not within enemy control range.
- **VP:**
  - At the end of each TP, after consecrating: +1 per objective you control that is consecrated by you.
  - +1 each time a friendly operative performs Desecrate (no per-TP cap).
- Op cap **6**.
- App state: per objective, `consecratedBy: none|A|B`.
- Order at end of TP: consecrate → score.

### 6. Key Extraction
- **Action: Extract Key (1AP).** If the active operative controls **your opponent's objective marker**, it is now carrying your **Key** mission marker. From then on, friendly operatives can use Pick Up Marker on your Key. Not in TP1; not within enemy control range; **only once per battle per player** (if a friendly operative already did it, you can't again).
- **Carrier restriction:** an operative carrying your Key cannot Dash, and cannot be removed and set up again more than 6" away.
- **VP:**
  - At the end of each TP after the first: +1 if you control more objectives than the enemy.
  - +1 when a friendly operative performs Extract Key.
  - At the end of the battle: if friendly operatives **contest** your Key marker (or, if you never extracted, the opponent's objective marker): +1; if they **control** it: +2 instead.
- Max: 3 + 1 + 2 = **6**.

### 7. Signal Pulse
- **Action: Direct Signal (1AP).** One objective the active operative controls is *activated* for this TP. Not in TP1; not within enemy control range; **only one Direct Signal per player per TP**; not on an already-activated objective.
- **VP:**
  - When a friendly operative performs Direct Signal: +1 if friendly operatives control **2** objectives; +2 instead if they control **3**.
  - At the end of each TP after the first: +1 if you control any activated objective.
- Theoretical 3 × (2 + 1) = 9, so it hits the **6 cap**.
- App state: per objective `activatedThisTP`; per player `directSignalUsedThisTP`.
- [U] Whether "activated" is per-player or shared: the text says "that objective marker is activated" and the condition says "if that objective marker is activated", so it reads as shared. Confirm on the physical card.

### 8. Unlock Archeotech
- **Setup rule:** each player's objective marker starts with **that player's Unlock token**.
- **Action: Input Code (1AP).** If the active operative controls **your own** objective marker, move your Unlock token from it to **either the centre objective or the opponent's objective**. Not in TP1; not within enemy control range.
- **VP:**
  - At the end of each TP after the first: +1 if you control more objectives than the enemy.
  - **First** Input Code by a friendly operative in the battle: +1 if the token went to the centre, **+2** if it went to the opponent's objective.
  - At the end of the battle: if friendly operatives control the objective holding your Unlock token: +2 if it's the centre, **+3** if it's the opponent's objective.
- Theoretical 3 + 2 + 3 = 8, so it hits the **6 cap**.
- App state: per player `unlockTokenLocation: own|centre|opponent`.
- [U] Input Code is not explicitly limited to once per battle in the transcription, but the token can only leave your own objective once.

### 9. Sequence Code
- **Additional rule:** in the **Ready step of each TP after the first** (TP2, TP3, TP4), starting with the player with initiative:
  - each player assigns one **Code number (1–6)** to **their own** objective marker;
  - then the **initiative player** assigns one to the **centre** objective;
  - a number already assigned **this TP** can't be reused.
- At the **end of each TP**, take the Code number from each objective friendly operatives control and add it to your **Code Sequence**, then remove all remaining Code numbers from the objectives.
- **VP (end of battle only):** remove duplicates from your Code Sequence, sort ascending, and score **VP = length of the longest run of consecutive numbers**. Example: {1, 6, 4, 5, 5} → {1, 4, 5, 6} → run 4-5-6 → 3 VP.
- Max **6** (full 1–6 run; 9 numbers are offered over the game).
- App UI: number picker per objective per TP, a sequence collector, and auto-computation of the longest straight.

---

## 3. Tac Ops – Approved Ops 2026 (12 cards, 3 per archetype) [V-WP]; names partly confirmed by WarCom (Flare Signal, Blood Rites)

General:
- Pick one secretly during Select Operatives, from one of your kill team's archetypes.
- Reveal it when the card's REVEAL condition happens (VP should only be recorded once it is revealed).
- Op cap 6 VP.
- "Ignored for the kill op" operatives (e.g. Expendable-type rules) are excluded where the card says so.
- Archetypes and German names [V-DE]: **Infiltration** = Infiltration; **Recon** = Aufklärung; **Security** = Sicherheit; **Seek & Destroy** = Suchen & Zerstören.
- German names of the 2026 Tac Ops: **not found in any official source** (no German card text online yet). The DE column below holds **unofficial suggestions [U]**, to be replaced once the German cards or App are available.

### RECON (Aufklärung)

**Scout Ahead** (DE suggestion [U]: "Vorauskundschaften")
- **Reveal:** the first time you use its gambit.
- **Gambit (every TP after the first):** pick 3 friendly operatives (not ones ignored for the kill op). The **opponent chooses 2 of them** to be your *scouts* this TP. If only 1–2 friendly operatives remain, they are the scouts automatically.
- **VP, end of each TP after the first:**
  - +1 if **both** scouts are wholly within the opponent's territory, not within enemy control range, and not within 6" of each other;
  - +1 per scout **within 4" of the opponent's drop zone**, not within enemy control range, and not within 6" of the other scout.
  - **Max 2 VP/TP.**
- Max **6**.

**Flare Signal** (DE [U]: "Leuchtsignal")
- **Reveal:** the first time you use its gambit.
- **Gambit (every TP after the first):** place **2** of your Flare Site markers. Each must be wholly within the opponent's territory, >2" from the centreline and from the neutral killzone edges, and >3" from your other Flare Site markers.
- **Action: Flare (1AP).** One of your Flare Site markers the active operative **contests** is *fired*. Not within enemy control range; each marker can be fired only once per battle. (This action is allowed in TP1, but there are no markers until TP2.)
- **VP:** +1 per marker fired; **max 2 VP/TP**.
- Max **6**.

**Scan Enemy Position** (DE [U]: "Feindstellung scannen")
- **Reveal:** the first time a friendly operative performs Scan Enemies.
- **Action: Scan Enemies (1AP).** Place one of your Scanner markers within the active operative's control range. It gains **Scan points = total unmodified APL of enemy operatives within 4"** of it. Not in TP1; not within enemy control range; not within 6" of another of your Scanner markers; **max 2 Scan Enemies actions per TP** (per player).
- **VP, end of each TP after the first:** you may remove any of your Scanner markers that friendly operatives control. If the removed markers total **≥6** Scan points: +1; if **≥8**: +2 instead.
- Max **6**.

### SEEK & DESTROY (Suchen & Zerstören)

**Targeted for Elimination** (DE [U]: "Zur Eliminierung markiert")
- **Reveal:** the first time you use its gambit.
- **Gambit (every TP after the first):** pick 3 enemy operatives (not ones ignored for the kill op). The **opponent chooses 2 of them** as your *targets* this TP (automatic if only 1–2 remain).
- **VP:** +1 whenever a friendly operative incapacitates one of this TP's targets.
- Effectively max 2/TP → **6**.

**Blood Rites** (DE [U]: "Blutriten")
- **Reveal:** the first time you use its gambit.
- **Gambit (TP2 only):** place your **3 Ceremony markers** anywhere in the killzone, not within 4" of each other.
- **Additional rule:** whenever an enemy operative that isn't ignored for the kill op is incapacitated, pick one of your **not-yet-blooded** Ceremony markers within 3" of it; it becomes *blooded*.
- **Action: Blood Ritual (1AP).** One of your blooded Ceremony markers the active operative **contests** also becomes *anointed*. Not within enemy control range.
- **VP (end of battle):** +1 per blooded marker; +1 more for each blooded marker that is also anointed.
- Max 3 × 2 = **6**.
- Note: Wahapedia's VP line says "Ritual mission markers", almost certainly a transcription error for Ceremony markers [U].

**Trophies** (DE [U]: "Trophäen")
- **Reveal:** the first time you place a Trophy marker.
- **Additional rule:** **up to 6 times per battle**, when an enemy operative that isn't ignored for the kill op is incapacitated, you may place one of your Trophy markers within its control range before it is removed.
- **Action: Claim Trophy (1AP).** Remove one of your Trophy markers the active operative controls. Not in TP1; not within enemy control range.
- **VP:** +1 per Claim Trophy; **max 2 VP/TP**.
- Max **6**.

### SECURITY (Sicherheit)

**Seekers** (DE [U]: "Sucher")
- **Reveal:** the first time you use its gambit.
- **Gambit (every TP after the first):** pick 3 friendly operatives (not ones ignored for the kill op). The opponent chooses 2 to be your *seekers* this TP (automatic if only 1–2 remain).
- **VP, end of each TP:** +1 per objective marker contested by ≥1 of your seekers that is **not within enemy control range**. Each seeker must be on a **different** objective to score 2.
- Max 2/TP → **6**.

**Secure Perimeter** (DE [U]: "Perimeter sichern")
- **Reveal:** as a STRATEGIC GAMBIT in **TP2** (there is no other effect).
- **VP, end of each TP after the first:**
  - +1 if **no enemy operatives are wholly within your territory**;
  - +1 if the **total APL of your operatives within 1" of the centreline** is greater than the enemy's.
- Max **6**.

**Ritual** (DE [U]: "Ritual")
- **Reveal:** the first time you use its gambit.
- **Gambit (TP2):** place your **Ritual Site** marker wholly within the **opponent's territory**, not within 5" of a neutral killzone edge.
- **Additional rule:** when determining control of your Ritual Site, **ignore your operatives that are within enemy control range**. The opponent determines control normally.
- **VP, end of each TP after the first:** +1 if you control your Ritual Site; +1 more if you control it **and no enemy operatives contest it**.
- Max **6**. Effectively scores TP2–4, since the marker is placed in TP2.

### INFILTRATION (Infiltration)

**Sabotage** (DE [U]: "Sabotage")
- **Reveal:** the first time a friendly operative performs Sabotage.
- **Action: Sabotage (1AP).** Place one of your Sabotage markers within the active operative's control range, **wholly within the opponent's territory and within 1" of Heavy terrain**. It can't be next to the same terrain feature as another of your Sabotage markers, or in the same room on close-quarters killzones such as Tomb World. Not in TP1; not within enemy control range; **max 2 per battle**.
- **Additional rule:** at the end of each TP, each of your Sabotage markers that **enemy operatives control** becomes *disabled* until friendly operatives control it again.
- **VP, end of each TP after the first (after checking disabled):** +1 per non-disabled Sabotage marker.
- Max 2/TP → **6**.

**Place Devices** (DE [U]: "Geräte platzieren")
- **Reveal:** the first time a friendly operative performs Place Device.
- **Action: Place Device (1AP).** Place one of your Device markers within the active operative's control range. Not in TP1; not within enemy control range; not if 2 of your Device markers are already in the killzone or being carried.
- **Additional rule:** **any** operative can use Pick Up Marker on your Device markers. Picking one up **destroys** it (remove it from the battle).
- **VP, end of each TP after the first:** +1 per Device marker in the killzone that is **within 4" of an enemy operative that contests an objective marker**. The same enemy operative can't count for both devices.
- Max **6**.

**Intercept Enemy Plans** (DE [U]: "Feindpläne abfangen")
- **Reveal:** the first time a friendly operative performs the action.
- **Action: Intercept Enemy Plans (1AP).** Pick one enemy operative that is a **valid target** for the active operative and **within 3"** of it. That enemy is *intercepted* until the end of the TP, and the active operative now **carries one of your Plan markers**. Not in TP1; not within enemy control range; not if already carrying a marker; **max 2 per TP**; not on an enemy already intercepted.
- **VP, end of each TP:** remove all your Plan markers (including carried ones); +1 for each that friendly operatives control at that moment. A carried marker counts as controlled by its carrier (core Pick Up Marker rule).
- Max 2/TP → **6**.

---

## 4. Kill Op [V-WP]
- You start with **no kill grade**. As enemy operatives are incapacitated, your kill grade rises, up to **5**.
- **+1 VP each time you reach a new kill grade** (5 VP max).
- **End of battle:** +1 VP if your kill grade is **higher than your opponent's**.
- Max **6**.
- Which row to use depends on the **starting number of enemy operatives**. Cells = cumulative enemy operatives incapacitated needed for each grade:

| Enemy starting ops | G1 | G2 | G3 | G4 | G5 |
|---|---|---|---|---|---|
| 5  | 1 | 2 | 3 | 4 | 5 |
| 6  | 1 | 2 | **3** | 5 | 6 |
| 7  | 1 | 3 | 4 | 6 | 7 |
| 8  | 2 | 3 | 5 | 6 | 8 |
| 9  | 2 | 4 | 5 | 7 | 9 |
| 10 | 2 | 4 | 6 | 8 | 10 |
| 11 | 2 | 4 | 7 | 9 | 11 |
| 12 | 2 | 5 | 7 | 10 | 12 |
| 13 | 3 | 5 | 8 | 10 | 13 |
| 14 | 3 | 6 | 8 | 11 | 14 |

- **Diff vs 2025:** the 6-operative row, grade 3, is **3** in the 2026 transcription and **4** in the 2025 transcription (both Wahapedia). Every other cell is identical. [U: could be a deliberate change or a transcription error; check the physical 2026 Kill Op card.]
- Operatives "ignored for the kill op" (Expendable-type rules on some teams' datacards) should not count toward the starting number or toward incapacitations. The app needs a per-operative "ignored for kill op" flag. [U: precise wording is on team rules; the concept is referenced on the 2026 tac op cards]
- The core rules define "incapacitated" (wounds reduced to 0). Being incapacitated is separate from being removed from the killzone.

---

## 5. Primary Op, total VP, end of battle, tiebreakers [V-WP]
- **Primary Op:** a required STRATEGIC GAMBIT in TP1. Each player secretly picks Crit, Kill or Tac. Reveal at the end of the battle → bonus = ceil(VP from that op / 2), computed on the capped 0–6 value.
- **Total** = Crit (≤6) + Kill (≤6) + Tac (≤6) + Primary bonus (≤3) = **≤21**.
- **Turning points: 4.** If one side has no operatives in the killzone, the remaining TPs are still played out (relevant for end-of-TP scoring).
- **Result:** more VP wins; equal VP is a **draw**. No in-game tiebreaker.
- **Tournament ranking tiebreakers (Companion 2026):**
  1. overall record (W/L/D);
  2. strength of schedule (opponents' win records);
  3. **total VP scored from Primary Op bonuses** across all games.
  - Pairing: record → win path → random.
  - Recommendation: 2 draws = 1 win + 1 loss.
  - Tournaments should have all tables play the same crit op per round (from the 3 groupings above).
- **Classified format** (DE: "Standardformat"): used if World Championship tickets are at stake. Seasons and teams per Companion 2026:
  - **Bheta-Decima season:** Chaos Cult, Inquisitorial Agents*, Blades of Khaine, Scout Squad, Nemesis Claw, Mandrakes, Brood Brothers, Hernkyn Yaegirs
  - **Volkus season:** Tempestus Aquilons, Vespid Stingwings, Plague Marines, Angels of Death, Ratlings, Wrecka Krew, Goremongers, Sanctifiers, Battleclade, Raveners
  - **Tomb World season:** Deathwatch, Canoptek Circle, Wolf Scouts, XV26 Stealth Battlesuits, Celestian Insidiants, Murderwing, Spectre Squad, Exodite Dragon Masters
  - **Armageddon season:** Nobz Mob, Legion of the Damned
  - The **Gallowdark season has rotated out** (it was still Classified in 2025: Imperial Navy Breachers, Farstalker Kinband, Kasrkin, Hierotek Circle, Exaction Squad, Hand of the Archon, Fellgor Ravagers, Hearthkyn Salvagers).
  - (*) Operatives from no-longer-Classified teams can still be used as "Requisitioned" operatives.

---

## 6. Killzones / maps

### In the Approved Ops 2026 pack [V-WC article + V-WP]
6 maps each (18 total) for **Armageddon, Volkus, Tomb World**. In addition, the **Tournament Companion 2026** adds 6 maps for **Hivesprawl**.

| Killzone | DE name | Status | Key rules (paraphrased) |
|---|---|---|---|
| **Armageddon** (new, Dec 2026) | Armageddon [V-DE] | in pack | See the Armageddon section below |
| **Volkus** | Volkus | in pack | See the Volkus section below |
| **Tomb World** | Gruftwelt [V-DE] | in pack | See the Tomb World section below |
| **Hivesprawl** | Makropolweite [V-DE] | Companion only | See the Hivesprawl section below |

**Armageddon**
- **Terrain:** 2 bunkers, 1 large ruin, 2 small ruins, 3 heavy wrecks, 3 light wrecks, 4 light debris. Some maps use fewer pieces.
- **Bunker garrisoning:**
  - Operatives can only enter a bunker via the "Garrisoning a Bunker" rule: end a Dash, Fall Back or Reposition touching the inside of the reinforced rampart or with the entrance in control range, then be placed under a free window.
  - Max 4 friendly operatives per bunker, and none if an enemy is in it.
  - Bases larger than 50mm round or 60×35mm oval can't enter.
  - Visibility is drawn from the assigned window. Distance is measured to the window alcove.
  - Shooting at a garrisoned operative: +1 retained cover save, or retain one cover save as a crit.
  - When retaliating through Heavy terrain, the garrisoned defender resolves first.
  - **Bunker Fight** (1AP universal action): fight between the bunker entrance and an operative inside.
- **Searchlight:** an operative touching the inside of the rampart can draw visibility from the searchlight; it can't be obscured and others can't be obscured for it.
- **Placement restriction:** no equipment terrain or set-up markers within 2" of a bunker entrance or window alcove.

**Volkus**
- **Terrain:** 2 strongholds (A, B), 2 large ruins, 2 small ruins, heavy and light rubble.
- **Condensed Stronghold:** Blast, Torrent and x" Devastating weapons gain Lethal 5+ against a target wholly within a stronghold and on the floor or a fire step.
- An operative wholly in a stronghold retaliating against one outside it resolves first.
- Fire steps are Vantage/Insignificant/Exposed. Only one friendly operative may be on the top level of Stronghold B.
- **Dec 2026 update:** a gap in the stronghold now blocks shooting to the other floor [V-WC Dec 2026 article].

**Tomb World**
- Close-quarters killzone. **Wall terrain** blocks movement, visibility and measurement (measure around it).
- **Hatchways:**
  - start closed;
  - **Operate Hatch (1AP)**: can be done during a Dash or Reposition; not within enemy control range; you can't close a hatch whose access point is in enemy control range;
  - an open access point is Accessible/Insignificant/Exposed.
- **Breach points:**
  - start closed;
  - **Breach (2AP)**: costs 1AP less for operatives with "breach marker", "grenadier" or "mine" on their datacard or with a Piercing 2 / Piercing Crits 2 weapon (not Blast/Torrent);
  - on a D6 roll of 4+, each operative on the other side within control range of the access point takes damage = half the roll (rounded up) and −1 APL;
  - a breach point can't be closed again.
- **Teleport pads:** from TP2, Charge, Fall Back or Reposition from a pad can teleport the operative to the other pad (swapping with any occupant); once per activation.
- Sarcophagus and debris terrain.

**Hivesprawl**
- **Terrain:** 4 manufactorum ruins, 4 ruin corners, 2 galvanic pylons (the Companion's piece list says "relays"), 2 rockcrete barricades, 1 capacitor cluster, 1 shock array, 1 generator shrine. Uses the Combat Patrol terrain set or half of the Battlefields: Armageddon set.
- **New terrain types:**
  - **Electrified:** climbing it inflicts D3+1 damage.
  - **Obscuring:** if it is wholly intervening, the target is obscured.
- Shock array = Electrified + Obscuring, neither Light nor Heavy, gives no cover.
- Generator shrine = Heavy + Electrified.
- Pylon wires are Ceiling.

### Not in the 2026 pack (still valid killzones with their own rules) [V-WP 2025 page]
- **Gallowdark** (DE: Galgenschwärze [V-DE]): close quarters, wall terrain where only corners and ends intervene for cover, hatchways (Operate Hatch 1AP). Last mapped in AO 2025.
- **Bheta-Decima** (DE: Bheta-Decima): gantries (Accessible + Vantage). Hazardous areas: bases can't touch them; a target on the floor isn't valid across 4" of hazardous area; gantry footprints block floor↔vantage targeting. Equipment may be set up on Vantage. Objectives may be off the floor. The 2026 rules text still carries the Bheta-Decima objective exception.
- **Octarius** (Tournament Companion 2025): ramshackle walls, oil pump, barricades, scrap piles.
- **Non-specific killzone maps** (generic terrain, AO 2025).
- For the app: offer Armageddon / Volkus / Tomb World / Hivesprawl as 2026 options, with "legacy" Gallowdark / Bheta-Decima / Octarius optional.

---

## 7. Changes over time

### Approved Ops 2024 (launch of 3rd ed., Sept 2024) [U, mostly memory plus DE update log names]
- Same 3-op structure (Crit, Kill, Tac; 6 VP cap each) with a Primary Op bonus.
- The core-rule initiative tie rule applied: no initiative cards.
- 9 crit ops including Secure, Loot, Transmission; per the DE update log there was also a crit op "Energiespitze" (EN name likely "Power Surge" or similar [U]).
- 12 tac ops. DE log names: "Signalgeber platzieren" (Plant Beacon), "Tötung bestätigen" (Confirm Kill), "Missionsziele erstürmen" (Storm Objectives), "Implantieren" (Implant), plus "Champion" per WarCom 2025.

### Approved Ops 2025 (WarCom article 4 Aug 2025; released about 20 Sep 2025, around Kill Team: Tomb World) [V-WC, V-WP]
- **New:** the initiative-card system (Re-roll card for the player who didn't choose the drop zone; +1/+2/+3 cards for roll-off losers), and player objectives assigned to sides in map generation.
- **Crit ops:** 1 Secure, 2 Loot, 3 Transmission, 4 Orb, 5 Stake Claim, 6 Energy Cells, 7 Download, 8 Data, 9 Reboot.
  - DE: Sichern, Plündern, Übertragung, Kugel, Anspruch erheben, Energiezellen, ?, ?, Neustart.
- **Tac ops:**
  - Infiltration: Plant Devices, Steal Intelligence (DE Informationen stehlen), Track Enemy.
  - Recon: Flank (Flanke), Retrieval (Bergung), Scout Enemy Movement.
  - Security: Plant Banner, Martyrs (Märtyrer), Envoy (Gesandter).
  - Seek & Destroy: Rout (Vernichten), Sweep & Clear (Absuchen & Räumen), Dominate (Beherrschen; replaced Champion).
- **Maps:** Volkus, Bheta-Decima, Tomb World (6 each), plus Gallowdark and non-specific maps; Octarius in the Companion.
- **Errata in Nov/Dec 2026 (Update Log 02-12-2026):** Dominate's 2-token threshold went from Wounds 12+ to **13+**; Bheta-Decima map 5 was flipped. Earlier errata covered Stake Claim, Energy Cells, Flank, Retrieval, Martyrs, Envoy and Sweep & Clear (wording).

### Approved Ops 2026 (pre-order 5 Dec 2026, release 19 Dec 2026) [V-WC, V-WP]
- **Same mission sequence, initiative cards, Primary Op, 6 VP caps, 4 TPs and kill op** as 2025, except a possible kill-table cell change (6 enemy operatives, grade 3: 4 → 3 [U]).
- **Crit ops:** kept Secure, Loot, Transmission. **6 new:** Align Data-Spirits, Sacred Ground, Key Extraction, Signal Pulse, Unlock Archeotech, Sequence Code. Orb, Stake Claim, Energy Cells, Download, Data and Reboot were dropped.
- **Tac ops: all 12 new** (listed above). Several use the new "gambit: pick 3, opponent chooses 2" pattern (Scout Ahead, Targeted for Elimination, Seekers).
- **Maps:**
  - new **Killzone Armageddon** (bunkers);
  - new Volkus and Tomb World layouts;
  - **Gallowdark, Bheta-Decima, Octarius and non-specific maps dropped** from the pack;
  - **Hivesprawl** added via the Companion (new Electrified and Obscuring terrain).
- **Classified rotation:** Gallowdark season out; Armageddon season (Nobz Mob, Legion of the Damned) in.
- There is **no "Balance Dataslate" or "Rules Commentary"** in this edition. Changes come as **Update Logs** (Core Rules, Approved Ops, Universal Equipment, team rules) on the WarCom Kill Team downloads page and in Kill Team: The App, roughly quarterly. The latest was 2 Dec 2026. Online rules take precedence over printed ones.

---

## 8. German glossary (for the app's DE localisation)

| EN | DE | Conf. |
|---|---|---|
| Approved Ops | Genehmigte Einsätze | [V-DE] |
| Tournament Companion | Turnierleitfaden | [V-DE] |
| Crit Op | Kritischer Einsatz | [V-DE] |
| Tac Op | Geheimeinsatz | [V-DE] (Update Log). WarCom DE prose also uses "taktische Einsätze" [U] |
| Kill Op | Tötungseinsatz | [V-DE] |
| Primary Op | Primäreinsatz | [V-DE] |
| Mission action | Missionsspezifische Aktion | [V-DE] |
| Victory points (VP) | Siegespunkte (SP) | [V-DE] |
| Command points (CP) | Befehlspunkte (BP) | [V-DE] (Kurzregeln) |
| Action point (AP) | AP (Aktionspunkte) | [V-DE] |
| Turning point | Wendepunkt | [V-DE] |
| Strategy phase / Firefight phase | Strategiephase / Gefechtsphase | [V-DE] |
| Ready step / Gambit step | Schritt „Bereit“ / Schritt „Manöver“ | [V-DE] |
| Strategic gambit | Strategisches Manöver | [V-DE] |
| Initiative cards | Initiative-Karten | [U] (retailer listing) |
| Conceal / Engage order | Defensivbefehl / Offensivbefehl | [V-DE] |
| Counteract | Gegenmaßnahme | [V-DE] |
| Objective marker | Missionszielmarker | [V-DE] |
| Mission marker | Missionsmarker | [V-DE] |
| Drop zone / territory / centreline | Landezone / Territorium / Mittellinie | [V-DE] |
| Killzone edge / neutral edge | Killzone-Kante / neutrale Killzone-Kante | [V-DE] |
| Control / contest | kontrollieren / beanspruchen | [V-DE] |
| Incapacitated | kampfunfähig | [V-DE] |
| Operative | Kämpfer | [V-DE] |
| Archetypes: Infiltration / Recon / Security / Seek & Destroy | Infiltration / Aufklärung / Sicherheit / Suchen & Zerstören | [V-DE] |
| Classified (format) | Standard(format) | [V-DE] |
| Pick Up Marker | Marker aufheben / aufsammeln (both appear) | [V-DE] |
| Crit ops 2026 | Sichern, Plündern, Übertragung, Datengeister ausrichten, Geweihter Boden, Schlüssel entfernen, Signalimpuls, Archäotech erschließen, Codesequenz | [V-DE] |
| Killzones | Armageddon, Volkus, Gruftwelt (Tomb World), Makropolweite (Hivesprawl), Galgenschwärze (Gallowdark), Bheta-Decima | [V-DE] |
| Tac ops 2026 | **not found**; see the suggestions in section 3 | [U] |

---

## 9. App data-model hints (derived)
- **Game:** `killzone`, `mapNo(1–6)`, `critOpId(1–9)`, `players[A,B]{team, archetypes[], tacOpId, primaryOp(hidden), cp, initiativeCards{reroll,+1,+2,+3}, vp{crit,kill,tac}}`, `setupInitiative`, `tp(1–4)`, `tpInitiative[]`.
- **Objectives** (3: `A`, `centre`, `B`), each with per-crit-op state: secured, looted, transmitting, aligned, consecrated, activated, unlockToken, codeNumber.
- **Kill op:** `enemyStartingCount` (excluding ignored operatives) → grade thresholds table; `incapacitatedCount`; derived grade; at the end, a "higher grade" bonus.
- **Prompts per TP:**
  - **Start:** initiative roll-off with the card window, then the card award.
  - **Ready:** CP (+1, or +2 for the non-initiative player from TP2), Align Data-Spirits alignment, Sequence Code number assignment.
  - **Gambit:** Primary Op in TP1; tac op gambits in TP2+ (scouts/targets/seekers selection, Flare markers, Blood Rites / Ritual placement in TP2, Secure Perimeter reveal in TP2).
  - **End:** crit op scoring, tac op scoring, Sacred Ground consecrate-then-score, Sabotage disabling, Plan removal, Sequence collection.
  - **End of battle:** Key Extraction, Unlock Archeotech, Sequence Code, Blood Rites, kill-grade comparison, Primary reveal → bonus.
- Enforce per-TP caps (Loot 2, Align 2, Scout Ahead 2, Flare 2, Trophies 2) and the per-op 6 VP cap.
