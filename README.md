# KT Tracker

A mobile-first companion app for **Warhammer Kill Team** with the Approved Ops 2026 mission pack. It walks two
players through a whole game: setup, turning points, activations, shooting and fighting, scoring. It tracks CP, VP,
wounds, orders and tokens, and shows the rule that applies at each step.

- Runs in any modern browser, works offline, installable on a phone as a PWA
- English and German (switch in the settings)
- Guided, compact and Lite modes; newcomer help with rule diagrams
- Map generator with killzone layouts and fairness metrics
- No build step, no dependencies, no account, no tracking: everything stays on your device

| Game table | Combat assistant | Map generator | Rule diagrams | Home |
|---|---|---|---|---|
| <img src="docs/screenshots/game.png" width="170" alt="Firefight phase: both kill teams, the current step and what happens now"> | <img src="docs/screenshots/combat.png" width="170" alt="Combat assistant: step 1 of a shooting attack, weapon selection"> | <img src="docs/screenshots/map.png" width="170" alt="Map generator: random fair map with fire lanes overlay"> | <img src="docs/screenshots/diagram.png" width="170" alt="Rule diagram explaining cover in three steps"> | <img src="docs/screenshots/home.png" width="170" alt="Home screen with new game, map generator, rules, teams and settings"> |

The operatives and weapons in the screenshots are invented test data.

> **Unofficial fan project.** Not affiliated with or endorsed by Games Workshop. The app contains its own
> paraphrases of the game flow, no rulebook text, no datacards and no official artwork. You need the official
> rules to play. Kill teams are not included: enter your own in the roster editor or import them.

## Install

You need [Node.js](https://nodejs.org) 20 or newer (only for the small local web server and the tests).

```sh
git clone git@github.com:BoostedMoose/kt-tracker.git
cd kt-tracker
node tools/serve.mjs
```

Open `http://localhost:8080`. The server also prints a LAN address: open that on a phone in the same Wi-Fi and use
"Add to Home Screen" to install the app.

Other port: `node tools/serve.mjs --port 9000`. On Windows you can use `.\kt.ps1 serve` instead.
`PORT` and `HOST` in the environment work too, and the `Procfile` names the start command for tools that read one.

`app/` is a plain static site, so any static web server or host works too.

## Use

1. **Teams**: create your kill team in the roster editor, or import one (file or KTDash).
2. **New game**: pick the mode, the mission and both teams, then follow the setup steps.
3. **Play**: the app shows whose turn it is and what they can do. Tap an operative to activate it, pick actions,
   and let the combat assistant resolve shooting and fighting. Every step has a rule button with the full text.
4. **Undo** is available everywhere. The game is saved on the device automatically.

Extras: the map generator (before a game), the rules browser and glossary, and the settings (language, compact
view, newcomer help, optional rule modules, import and export of your data).

## Develop

```sh
node tools/validate.mjs     # data, translations and sources
node --test tests/          # unit tests
```

On Windows `.\kt.ps1 check` runs both. The layout of the project is described in [CLAUDE.md](CLAUDE.md), the data
format in [docs/DATA_FORMAT.md](docs/DATA_FORMAT.md).
