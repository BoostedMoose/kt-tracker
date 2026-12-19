# Weapon rules audit (2026-12-19)

Scope: every core weapon rule in `app/data/packs/core.json` (`weaponRules`), its texts in `app/data/i18n/{de,en}/core.json`
(incl. glossary `wr-*`), the resolvers (`app/src/engine/weapon-rules.js`, `combat-*.js`) and the combat UI strings that
restate a rule (`app/data/i18n/{de,en}/ui-combat.json`). Paraphrases only; no rule text is copied here.

## Sources (authority order) and currency

| Tag | Source | Accessed |
|---|---|---|
| LITE-EN | Kill Team Lite Rules, Jul 2025, page "Weapon rules" (official GW): https://assets.warhammer-community.com/eng_jul25_kt_lite_rules-jmjv4hdamy-qlsqxdf83p.pdf (local text: `local/sources/gw/eng_jul25_kt_lite_rules-*.txt`) | 2026-12-19 |
| LITE-DE | Kurzregeln für Kill Team, Jul 2025, Seite „Waffenregeln“ (official GW): https://assets.warhammer-community.com/ger_jul25_kt_lite_rules-otmg2ifdo7-ojft7onsx0.pdf | 2026-12-19 |
| LOG-EN / LOG-DE | Core Rules Update Log Nov '26 (errata + rules commentary, cumulative "previous erratas/commentaries"), posted 2 Dec 2026: https://assets.warhammer-community.com/eng_02-12_kt_key_downloads_core_rules_update_log-jkflhrcqzs-zcnt2bj4j3.pdf, German: https://assets.warhammer-community.com/ger_02-12_kt_key_downloads_core_rules_update_log-sjqq4ujfqj-co61ukv6w2.pdf | 2026-12-19 |
| UEQ | Universal Equipment Nov '26 (frag/krak grenade profiles, smoke vs Piercing): https://assets.warhammer-community.com/eng_02-12_kt_key_downloads_universal_equipment-nyrjml8iwn-h7nplz9nod.pdf | 2026-12-19 |
| WP | Wahapedia appendix "Weapon rules" (core book text with errata): https://wahapedia.ru/kill-team3/the-rules/appendix/ | 2026-12-19 |
| WC-DEC26 | Warhammer Community, "The Kill Team rules update December 2026" (2 Dec 2026): https://www.warhammer-community.com/en-gb/articles/nvmk1oyg/the-kill-team-rules-update-december-2026/ | 2026-12-19 |
| TEAM-DE | German team rules PDFs in `local/sources/gw/` (Inquisitorial Agents, Angels of Death, Kommandos …) for German names in use ("Heiß", "Schwer (nur Sprinten)", "Schwer (nur Positionswechsel)", "Krit. durchdringend 1", "Zielsucher leicht") | 2026-12-19 |

**Currency.** The latest update is the Nov '26 log / Dec 2026 WarCom article. WC-DEC26 changes no core weapon rule (it only
gives or removes rules on team weapons/ploys). The Nov '26 log's cumulative errata touch three weapon rules: **Heavy**
(activation *or counteraction*), **Torrent** (secondaries not within control range of friendly operatives), **Severe**
(Devastating and Piercing Crits still apply, Punishing and Rending don't). Both Lite PDFs (Jul 2025) already contain these
wordings. The full core rules list (WP) has the same 24 rules as the Lite list (Piercing Crits and Seek Light are
variants inside Piercing / Seek). No rule is missing from the pack.

**Commentary (FAQ) items that concern weapon rules** (LOG "previous rules commentaries"):
- Dice retained without rolling (cover save, Accurate) cannot be re-rolled and have no numerical result.
- Retaining a fail as a success or a success as a crit does not change the numerical result.
- A die can only be retained once (Accurate 1 die cannot then be made a crit by Rending); rules that *change* a retained
  die (Severe) may still change it.
- Hot: changes to the weapon's Hit stat while shooting (example: a team rule improving Hit) affect the Hot D6.
- Devastating damage is not "damage inflicted by an attack dice": damage-reduction/ignore rules for attack dice don't affect it.
- Blast: secondaries are in cover/obscured exactly as the primary (both ways); they inherit an improved cover save from
  Vantage; they are not "selected", so "cannot be selected as a valid target" rules don't protect them.
- Seek Light + Vantage: the shooter may rely on Seek Light alone, so the target gets no Vantage improved cover save.
- APL reduced during the operative's own activation with "until the end of its next activation" lasts this and the next activation (Stun).

## Hot: wording check (user query)

- LITE-EN and LITE-DE say the same: after the operative uses the weapon, roll one D6; if the result is **lower than the
  weapon's Hit stat**, the **operative that used it** suffers damage equal to **twice the result**; several uses in one
  action (e.g. Blast) still mean **one D6**. WP (core book) is identical in substance. LOG-EN/LOG-DE commentary: Hit
  changes while shooting affect that D6. No erratum to Hot exists (LOG lists all previous errata).
- Our old texts were correct on numbers and condition, but the short said "der Kämpfer erleidet …" without saying
  *which* operative; on a tooltip that can be read as the target. Fixed: texts and shorts now say "der eigene Kämpfer" /
  "the user", the full text gives a 4+ example (1/2/3 → 2/4/6 damage) and the FAQ on modified Hit.
- Engine (`combat-hot.js`, `combat-shoot.js`, `combat-fight.js`): damage = 2 × roll if roll < effective Hit (incl.
  injured and other modifiers), applied to the user; once per action (only the last Blast/Torrent sequence asks).
  Correct. Tests: `tests/engine/combat-weapon-rules-audit.test.mjs` plus existing ones in `combat-interactions` §10.

## Audit table

Verdict columns: **Data** = pack fields + `src`; **Text** = our DE/EN paraphrase before this audit; **Engine** = resolver behaviour.
DE names: all seen in LITE-DE (and `docs/research/german-terms.md` §7), so all `verified`.

| id | EN | DE | Param | Text (before → action) | Engine | Confidence |
|---|---|---|---|---|---|---|
| accurate | Accurate x | Akkurat x | number | imprecise: said several instances "count as" Accurate 2 (it is an option; the DE Lite omits that sentence, EN Lite and WP have it) → rewritten; FAQ points added | correct (max(x, 2); player chooses 0..x dice; no re-roll; no value) | verified (LITE-EN, WP, LOG) |
| balanced | Balanced | Ausgewogen | – | correct | correct | verified |
| blast | Blast x | Explosiv x | distance | short misleading ("hits everything within x") → fixed (visible to primary, separate shots, friendly too); FAQ points added | correct (inherits cover/obscured/improved cover; secondaries chosen by players) | verified (LITE, WP, LOG) |
| brutal | Brutal | Brutal | – | correct; app's literal shooting interpretation now stated | correct per OPEN_QUESTIONS C5 | verified (rule); C5 stays open |
| ceaseless | Ceaseless | Unablässig | – | glossary short imprecise ("all dice") → "any dice showing the same result" | correct | verified |
| devastating | Devastating x / 1" Devastating x | Verheerend x / Verheerend x (1 Zoll) | number (+distance) | EN example had the distance in the wrong place → "1\" Devastating x"; splash "visible to" kept; FAQ (not attack-dice damage) added | correct; splash reported for manual application | verified |
| heavy | Heavy / Heavy (x only) | Schwer / Schwer (nur x) | move action | imprecise: "cannot move *after* using it" → "in an activation or counteraction in which it used it" (errata); short now names counteraction | not enforced (no movement tracking), chip only | verified (LITE, LOG errata) |
| hot | Hot | Heiß | – | numbers correct; short ambiguous about who takes the damage → fixed; example + FAQ added | correct | verified (LITE, WP, LOG) |
| lethal | Lethal x+ | Tödlich x+ | threshold | correct; added "a result below Hit stays a fail" | correct (only successes become crits) | verified |
| limited | Limited x | Beschränkt x | number | correct (per operative) | not booked automatically (UI hint; `operative/use-weapon` exists) | verified |
| piercing | Piercing x | Durchdringend x | number | correct | correct | verified |
| piercing-crits | Piercing Crits x | Krit. durchdringend x | number | correct | correct (Piercing + Piercing Crits: larger applies, C9) | verified |
| punishing | Punishing | Peinigend | – | correct | correct | verified |
| range | Range x | Reichweite x | distance | correct | not enforced (no distances), chip only | verified |
| relentless | Relentless | Unerbittlich | – | correct | correct | verified |
| rending | Rending | Rüstungsbrechend | – | correct; FAQ (die retained once) added | correct (rolled normals only, not Accurate/Punishing die) | verified (LITE, LOG) |
| saturate | Saturate | Hagel | – | short "no cover save" ok-ish → "cannot retain a cover save" | correct | verified |
| seek | Seek | Zielsucher | – | imprecise: omitted "with a Conceal order" (LITE wording; WP core says "operatives", same effect) → fixed | target selection is the players' call (chip); cover save kept | verified (note on wording) |
| seek-light | Seek Light | Zielsucher leicht | – | ok; Vantage FAQ added | players untick the improved cover save when they rely on Seek Light | verified (LITE, LOG) |
| severe | Severe | Heftig | – | correct; FAQ (may change an Accurate die) added | correct | verified (LITE, LOG errata + FAQ) |
| shock | Shock | Schock | – | correct | correct (first crit strike per sequence; normals before crits) | verified |
| silent | Silent | Schalldämpfer | – | correct | enforced in `game.js` (Shoot on Conceal) | verified |
| stun | Stun | Betäuben | – | correct; FAQ (during own activation) added | flag in result; APL −1 booked by the game layer | verified (LITE, LOG) |
| torrent | Torrent x | Schwall x | distance | correct (errata wording); short now says "within x of the primary" | correct (own context per secondary) | verified (LITE, LOG errata) |

Killzone-granted weapon rules (approved-ops-2026 pack, not changed here): Tomb World "Klaustrophobische Enge" (Blast,
Torrent, x" Devastating gain Lethal 5+) matches the official German Tomb World killzone PDF; Volkus "Condensed
Stronghold" matches LOG errata (target wholly within a stronghold and on the floor or a fire step).

Universal equipment grenades (core pack): frag 4/4+/2/4 Range 6", Blast 2", Saturate; krak 4/4+/4/5 Range 6",
Piercing 1, Saturate. Match UEQ Nov '26. Smoke: Piercing (Crits) 2 → 1 unless within 2", matches UEQ and the engine.

## Still open (for OPEN_QUESTIONS)

- **Hot with Blast/Torrent and per-target Hit changes:** if a Hit modifier applies to one sequence only (e.g. a team
  rule tied to the primary target), which Hit stat does the single Hot D6 use? The engine uses the last sequence's Hit.
- **Accurate DE wording:** the German Lite rules omit the "several instances → Accurate 2" sentence; EN Lite and WP have it.
  The app follows EN/WP. Check the German core book or app.
- **Brutal at range (C5)** and **Piercing + Piercing Crits stacking (C9)** remain interpretations.
- **"Heavy (Reposition only)" German name:** seen once in German team rules as "Schwer (nur Positionswechsel)"; Lite only
  shows "(nur Sprinten)". The UI composes "(nur <action name>)", which matches both.
