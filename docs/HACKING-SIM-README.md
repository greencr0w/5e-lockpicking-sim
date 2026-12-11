# EG Hacking Sim (working title)

An unofficial hacking simulator for **Esper Genesis** (5e sci-fi), built in the spirit of the original **Starfinder Hacking Simulator** by Liam Harland. The GM builds a network of nodes; players hack their way through it on a green-screen terminal.

> The name is a working title. Unofficial fan tool, not affiliated with or endorsed by the publishers of Esper Genesis or Starfinder.

This repository is a fork of [liam027/sfhs-public](https://github.com/liam027/sfhs-public). The 2020 code sample that was here has been replaced by a new build; the original files are still in the git history and in the original repository.

## Status: alpha (stages 1 to 3: table mode and online play)

Table mode runs on one device (with an optional second window for players). Online play runs through the included server. Press **Demo network** in the library for a ready-made network that uses every node type.

- **Network editor.** All node types: Entry, Directory, Firewall, Root; Data, Control (door, camera, turret, robot, ship, generic), Security Daemon, Skill/tool checks; countermeasures (Alarm, Feedback, Shockgrid, Lockout, Purge Protocol, Trace, Fake Shell, Threat); specials (Reveal, Diagnose, Search). Drag to link parents, grid snap, passwords, concealed and members-only nodes, what each countermeasure guards and when it fires.
- **Hacking.** Rolls 1d20 or 2d20 with advantage or disadvantage, or the player types their total. Situation modifiers (credentials, physical port, both proficiencies, Master Hacker, rushing, poor relay, Feedback) change the DC or the roll; advantage and disadvantage cancel out.
- **Root access** from the Root node or by beating any tier 1+ node's DC by its root threshold (switchable). With root, modules and countermeasures open without checks and countermeasures stop firing.
- **Countermeasures.** Silent alarms only the GM sees; sirens and drones. Feedback (disadvantage until cleansed). Shockgrid (saves and rolled damage). Lockout (bypass by hand). Purge Protocol (warning, one copy attempt, then every data file erased; GM can restore). Trace (counts down in rounds or real seconds; fight it, disconnect, or face the final effect). Fake Shell (a narrow success drops the hacker into a decoy; spotting it is DC +3).
- **Threats.** Hostile attack programs with integrity and damage by tier. Attack, evade, process (heal CP) and help. Persona CP per hacker; 0 CP means a dive crash, which depends on the connection type (basic, shallow, deep). Optional deep-dive damage, and a "run threats at the table" switch.
- **GM run screen.** Sees everything, including decoys and real file text. Next round, open or lock, reveal or hide, fire or switch off countermeasures, make threats hostile, lift lockouts, pause/stop timers, restore data, grant root, manage hackers (Int, proficiency, CP, reconnect), undo and reset.
- **Player view.** Built only from the filtered player view: no passwords, hidden nodes, decoy status or GM-only log lines.
- **Saving.** Autosave, last 10 versions, export/import with validation, backup reminder.
- **Online play.** Accounts by invite link (the first person to sign in becomes the admin; the admin can make password reset links). Signed-in GMs' networks sync to the server, newest edit wins, with the last 10 versions kept. On the run screen, **Play online** opens a room with a six-letter code. Players choose **Join** and enter the code; they start as spectators and the GM makes them hackers from the room panel. Everyone sees changes live. The server checks every action against the person's role, so spectators can't act and hackers can't use GM controls. **Secret rolls**: the server rolls for hackers (their typed totals are ignored) and players see only ACCESS GRANTED or DENIED in the log. The server only ever sends players the filtered player view.

Coming next: templates, tutorial, sound and offline install (stage 4).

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

A Firewall's DC is its tier DC + 2 and a Root node's is the root DC. While a Security Daemon is active every other DC is +2. A custom DC replaces the tier DC (the Security Daemon bonus still applies). Meeting the DC is a success. Every number is a per-network setting in the editor; the homebrew rules follow the build plan.

## How the code is laid out

```
src/engine/      Game-neutral rules core: network graph, sessions, discovery, failure counter,
                 player view (what players may see), export/import with validation
src/rulesets/    One module per game system. esper-genesis/ ships first; Starfinder 1e is planned
src/app/         React app: library, editor, GM run screen, player view, icons, styles
server/src/      Online-play server: accounts (scrypt, cookie sessions), invites, network sync with
                 versions, rooms over WebSockets, SQLite storage (node:sqlite), nightly backups
test/            Engine tests, Esper Genesis tests, and a contract suite every ruleset must pass
deploy/          Self-hosting guide and SWAG proxy config
```

The core never mentions a game. A ruleset supplies tiers and DCs, the check model, skills and icons, settings, terminology and log wording. Each encounter records the ruleset id and version it was built with. To add a game system, add a module under `src/rulesets/`, list it in `src/rulesets/index.ts`, and the contract tests run against it automatically.

`playerView()` in `src/engine/visibility.ts` builds the player's copy of the game. Passwords, undiscovered nodes, hidden DCs, locked file text and GM-only log lines never appear in it; in online play the server sends players only this. Every change to a session is an action (`src/engine/actions.ts`); table mode and the server run the same reducer, and the server checks the person's role first.

## Running it

Needs Node.js 22 or newer.

```sh
npm install
npm run dev        # development server at http://localhost:5173
npm test           # rules tests
npm run build      # production build into dist/ and server/dist/
npm start          # app and online-play server on http://localhost:8080 (data in ./data)
```

For online play while developing, run `npm run dev:server` in one terminal and `npm run dev` in another; the dev server passes `/api` and `/ws` through to port 8080.

Server settings (environment variables): `PORT` (8080), `DATA_DIR` (`./data`, `/data` in Docker), `COOKIE_SECURE` (on when `NODE_ENV=production`; set `false` only for plain-http testing on a LAN), `TRUST_PROXY` (on in production; reads the client address from `CF-Connecting-IP` or `X-Forwarded-For` for login rate limits).

### Docker

A prebuilt image is published to `ghcr.io/greencr0w/5e-lockpicking-sim` on every push to `main`. See [deploy/README.md](../deploy/README.md) for a plain-http test server (Komodo), the SWAG setup, and building from source.

## Credits and licence

Licensed under **Creative Commons Attribution-ShareAlike 4.0** ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)); see [LICENSE](LICENSE).

- **Original simulator:** Starfinder Hacking Simulator by Liam Harland (liam027), [github.com/liam027/sfhs-public](https://github.com/liam027/sfhs-public). The original creator declared the project dead and released it under CC BY-SA 4.0 in a notice on its former Heroku page. This is a new build that adapts its design, node types and behaviour, and it has been changed. This version: [github.com/greencr0w/sfhs-public](https://github.com/greencr0w/sfhs-public).
- **Icons:** [game-icons.net](https://game-icons.net), CC BY 3.0 unless marked CC0; artists listed in [src/app/icons/CREDITS.txt](src/app/icons/CREDITS.txt). Recoloured, and the skill icons renamed for Esper Genesis.
- **Font:** VT323 by Peter Hull, SIL Open Font License 1.1.
- **Esper Genesis** and **Starfinder** belong to their publishers. Rules here are described in our own words and include homebrew. Starfinder is a trademark of Paizo Inc.; this app is not published, endorsed or approved by Paizo.
