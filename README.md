# EG Hacking Sim (working title)

An unofficial hacking simulator for **Esper Genesis** (5e sci-fi), built in the spirit of the original **Starfinder Hacking Simulator** by Liam Harland. The GM builds a network of nodes; players hack their way through it on a green-screen terminal.

> The name is a working title. Unofficial fan tool, not affiliated with or endorsed by the publishers of Esper Genesis or Starfinder.

This repository is a fork of [liam027/sfhs-public](https://github.com/liam027/sfhs-public). The 2020 code sample that was here has been replaced by a new build; the original files are still in the git history and in the original repository.

## Status: stage 1 (playable slice)

What works now, on one device:

- **Network editor.** Add Entry, Directory, Data and Firewall nodes; drag them around (with grid snap); link a node to its parent by dragging from the parent's bottom dot to the child's top dot; set tier, custom DC, locked, visible at start, concealed, and file text. Deleting a node moves its children to Entry.
- **Running a session (GM view).** Sees everything. Hack for a player, open or lock a node, reveal or hide it, undo, and reset. The failure counter warns when it reaches the threshold.
- **Player view.** Open it in a second window (a TV or a player's laptop on the same browser). It shows only what has been discovered, and lets the hacker attempt checks.
- **Checks.** Intelligence (Computers) against the node's DC. The app rolls 1d20, or 2d20 with advantage or disadvantage, plus a bonus, or the player types their own total.
- **Saving.** Everything saves in the browser as you go. The last 10 versions of each network are kept. Export one network or the whole library to a file, and import it again. The app reminds you to export.
- **Look.** Black and phosphor green, amber for warnings, red for failures, a typing terminal log, optional scanlines; a "Reduce motion" switch turns off flicker and animation. States are shown by icon and line style as well as colour.

Coming next (see the build plan): root access and root by overkill, Security Daemon, Control, Threat nodes with CP, all countermeasures including Fake Shell, Purge Protocol and Trace, specials, skill nodes, situation modifiers (stage 2); accounts, room codes and live spectators (stage 3).

## Esper Genesis rules used

| Tier | Example | Node DC | Root DC |
| --- | --- | --- | --- |
| 0 | Public kiosk, basic terminal | 10 | 10 |
| 1 | Personal datapad | 12 | 17 |
| 2 | Standard ship door | 13 | 18 |
| 3 | Corporate workstation | 15 | 20 |
| 4 | Local security hub | 15 | 20 |
| 5 | Starship mainframe | 18 | 26 |
| 6 | Military facility | 18 | 26 |
| 7 | Planetary defence network | 21 | 31 |
| 8 | Megacorp server | 21 | 31 |
| 9 | Crucible-linked AI | 25 | 35 |
| 10 | Orbital station core | 25 | 35 |

A Firewall's DC is its tier DC + 2 (a per-network setting). A custom DC is used exactly as entered. Meeting the DC is a success.

## How the code is laid out

```
src/engine/      Game-neutral rules core: network graph, sessions, discovery, failure counter,
                 player view (what players may see), export/import with validation
src/rulesets/    One module per game system. esper-genesis/ ships first; Starfinder 1e is planned
src/app/         React app: library, editor, GM run screen, player view, icons, styles
server/          Small Node server for Docker (grows into the online-play server in stage 3)
test/            Engine tests, Esper Genesis tests, and a contract suite every ruleset must pass
deploy/          Self-hosting guide and SWAG proxy config
```

The core never mentions a game. A ruleset supplies tiers and DCs, the check model, skills and icons, settings, terminology and log wording. Each encounter records the ruleset id and version it was built with. To add a game system, add a module under `src/rulesets/`, list it in `src/rulesets/index.ts`, and the contract tests run against it automatically.

`playerView()` in `src/engine/visibility.ts` builds the player's copy of the game. Passwords, undiscovered nodes, hidden DCs, locked file text and GM-only log lines never appear in it; in online play the server will send players only this.

## Running it

Needs Node.js 22 or newer.

```sh
npm install
npm run dev        # development server at http://localhost:5173
npm test           # rules tests
npm run build      # production build into dist/
npm start          # serve dist/ on http://localhost:8080
```

### Docker

```sh
docker compose up -d --build
```

The compose file joins the app to SWAG's Docker network without publishing ports. See [deploy/README.md](deploy/README.md) for the full setup with SWAG and Cloudflare.

## Credits and licence

Licensed under **Creative Commons Attribution-ShareAlike 4.0** ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)); see [LICENSE](LICENSE).

- **Original simulator:** Starfinder Hacking Simulator by Liam Harland (liam027), [github.com/liam027/sfhs-public](https://github.com/liam027/sfhs-public). The original creator declared the project dead and released it under CC BY-SA 4.0 in a notice on its former Heroku page. This is a new build that adapts its design, node types and behaviour, and it has been changed. This version: [github.com/greencr0w/sfhs-public](https://github.com/greencr0w/sfhs-public).
- **Icons:** [game-icons.net](https://game-icons.net), CC BY 3.0 unless marked CC0; artists listed in [src/app/icons/CREDITS.txt](src/app/icons/CREDITS.txt). Recoloured, and the skill icons renamed for Esper Genesis.
- **Font:** VT323 by Peter Hull, SIL Open Font License 1.1.
- **Esper Genesis** and **Starfinder** belong to their publishers. Rules here are described in our own words and include homebrew. Starfinder is a trademark of Paizo Inc.; this app is not published, endorsed or approved by Paizo.
