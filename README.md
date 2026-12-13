<h1 align="center">5e Lockpicking Sim</h1>

<p align="center"><em>Pins, wards, traps and a patrol on its way. A lockpicking mini game for D&amp;D 5e (2014 rules).</em></p>

<p align="center">
  <a href="https://github.com/greencr0w/5e-lockpicking-sim/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/greencr0w/5e-lockpicking-sim/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/greencr0w/5e-lockpicking-sim/pkgs/container/5e-lockpicking-sim"><img alt="Docker image" src="https://github.com/greencr0w/5e-lockpicking-sim/actions/workflows/docker-publish.yml/badge.svg"></a>
  <img alt="Platforms: amd64, arm64" src="https://img.shields.io/badge/docker-amd64%20%7C%20arm64-8a6a3a">
  <img alt="Rules: D&amp;D 5e 2014" src="https://img.shields.io/badge/rules-D%26D%205e%20(2014)-8b2e1f">
  <a href="LICENSE"><img alt="Licence: CC BY-SA 4.0" src="https://img.shields.io/badge/licence-CC%20BY--SA%204.0-b08d57"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#docker-image">Docker image</a> ·
  <a href="#how-5e-rules-are-used">Rules</a> ·
  <a href="deploy/README.md">Self-hosting</a>
</p>

![The GM's lock face: five pins in a brass lock plate, the warded keyway selected, the patrol counting down above and the chronicle on the right](docs/screenshots/lock-face.jpg)

The GM designs a lock as a tree of pins, wards, traps and mechanisms. The players pick their way through it with thieves' tools, at the table or from their own devices, while traps, alarms and a patrol add pressure. When the bolt draws back, they get whatever the GM hid behind it.

> Unofficial fan tool. Not affiliated with or endorsed by Wizards of the Coast. Rules are paraphrased from the 5e SRD 5.1 (CC BY 4.0) plus marked homebrew.

## Features

| | |
| --- | --- |
| 🔒 **Lock editor** | Build the lock as a map of pins, wards, bolts, traps, puzzles and loot. Drag to link, snap to grid, versions and export. |
| 🗝️ **Lock face** | Players see a brass lock plate with every pin, spring and the bolt. Pins sink home as they set. |
| 🎲 **Real 5e checks** | Dexterity with thieves' tools against DC 5 to 30. Dex, proficiency or expertise fill the bonus; Reliable Talent and passive Perception are built in. |
| ☠️ **Traps and patrols** | SRD trap damage by character level, poison needles, a noise meter, and a patrol that walks from the moment you arrive and can be distracted. |
| ✨ **Arcane and mechanical puzzles** | Rune sequences, rotating rings, sigils, combination dials, warded keyways and lever tumblers. Answers never reach the players. |
| 📜 **Sample locks and a tutorial** | A guided first lock with a coach, four sample locks, three demos and a How to play page. |
| 🃏 **Table extras** | Casing the place before the attempt, a complications deck, a timing bar, listening for tells, edge puzzles and a sliding-tile seal. |
| 🏆 **Goals and rewards** | Tick any part as a victory goal and attach loot, lore or intel. Players get a victory card when every goal is done. |
| 🌐 **Online play** | Rooms with a six-letter code; the server enforces who can do what and only ever sends players what they may see. The GM account can be preset from the server settings, and the GM can make player accounts. Signed-in GMs share locks in a shared template library. Installable as an app. |
| 🕯️ **Atmosphere** | Candlelight, draughts, dust, a patrol's lantern creeping in from the edge, embers on victory and Web Audio sounds made in the browser. All of it can be turned down or off. |

## Start here

- **Tutorial: The Practice Door.** A small, forgiving lock with a step-by-step coach on the run screen: your picker, a patrol, a pin, a note, a dial, a hidden trap, a ward and the bolt.
- **Sample locks:** *The Watchhouse Postern* (a frozen door, a patrol and a distraction), *The Clockmaker's Cabinet* (dial, warded keyway and lever tumblers), *The Reliquary of Saint Aldra* (Arcane Lock and five arcane puzzles) and *The Smuggler's Strongbox* (every kind of trap). Each makes a copy you can change.
- **Demos:** **Demo lock** (the Moneylender's Strongroom, a bit of everything), **Warded demo** (a wizard's coffer of wards and techno-arcana) and **Demo heist** (casing the place, complications, tells, the timing bar and edge puzzles).
- **How to play** in the top bar explains the whole game for GMs and players.

| Library | Tutorial coach |
| --- | --- |
| ![The Locks library with the tutorial and the sample locks, each with its feature tags](docs/screenshots/library.jpg) | ![The tutorial at step 7 of 9, "Deal with a ward", with Detect Magic having found the Alarm on the Practice Bolt](docs/screenshots/tutorial.jpg) |

## Table extras

All of these are GM options, off by default. Minigames give an edge (advantage or a bonus); the roll still decides.

- **Casing the place:** before anyone touches the lock, the party makes a few scouting checks to gather intel: learn a part, file a pick for one part (DC −2), buy a puzzle hint or an inside tip (advantage). Patrols, traps and the clock wait until the GM presses **Start the attempt**. Missing by 5 or more makes noise.
- **Complications deck:** a card every few rounds or by hand: guard change, candle gutters, wards shift, worn tumbler, a dog barks, a trap resets, steady hands and more.
- **Timing bar:** stop the pick in the sweet spot for advantage on one pick.
- **Tells:** listen at a part (Perception at the pick DC −5, once per part) with a click-rhythm minigame; **Study the lock** (Insight DC 15, spectators too) spots a curse before it springs, taking away its surprise.
- **Edge puzzles:** any puzzle can give advantage on the check instead of replacing it; three wrong answers lose the edge, but they are not failures.
- **Sliding-tile seal:** a new puzzle, slide the tiles back into the sigil. Plus a **spiteful** curse that relocks the last part opened when a pick fails by 5 or more.

| Casing the place | Sliding-tile seal |
| --- | --- |
| ![The Demo heist in planning: the scouting check panel, the complications deck and the chronicle showing intel gathered](docs/screenshots/extras-planning.jpg) | ![The Gilded Seal's sliding-tile puzzle as an edge puzzle, three moves in](docs/screenshots/puzzle-tiles.jpg) |

## Keys, smashing and leaving no trace

Try **Sample: The Steward's Office** to see these together.

- **Keys:** add keys under Lock settings and tick the parts each one fits. The party can start with a key or find it in a part (a strongbox, a false bottom) as that part opens. A key turns quietly and sets the pins in front of it. Players never see which parts a key fits until they try it. They can also press **wax into a keyway** and cut their own copy later (an hour's work, DC 15, or DC 20 for dwarven work).
- **Mixed parts:** a part can have its own maker's mark, condition and curse, so a rusted gate can stand in front of an oiled strongbox. A frozen part is thawed on its own.
- **Help and patience:** another character can take the Help action for advantage on the next pick. With no pressure, **Take your time** opens a part the picker could make on a 20. It takes 10 rounds by default, patrols keep walking, and traps that fire on a failure still go off once.
- **Traps that fire on opening:** a needle in the lid or a plate underfoot goes off when the part opens, however it was opened.
- **Hidden places:** concealed parts are found by searching the part they sit in (Investigation, DC 15 or your own).
- **Smashing:** give a part DMG object stats (AC, HP, an optional damage threshold). It's loud, and a fragile part ruins whatever is inside.
- **Several patrols and vials:** each patrol or acid vial keeps its own clock, and a vial can be set to ruin only certain contents.
- **Leave no trace:** goals such as *the watch never hears* and *no trap goes off* hold until they break, and *lock it again behind you* needs the party to relock a part, with a key or with picks.

- **Two ways in:** a part can sit behind more than one part (Shift-drag in the editor). Any one open way reaches it. A way in can be **secret** until Inspect, a search or a mechanism finds it, or a **one-way latch** that opens by hand from inside.
- **Gates and helpers:** a part can need *any two of three* seals rather than all of them, or **two pairs of hands** (someone Helps first). A **jamming plate** can jam just its own section.
- **Mechanisms and re-securing:** a lever or bell pull can open, disarm, reveal or lock other parts. With *re-secure on alarm*, the watch locks the last part the party opened. Command words that worked once are offered on other parts.

Try **Sample: The Vestry Reliquary** to see those.

| Two ways in, in the editor | Any two seals, two pairs of hands |
| --- | --- |
| ![The Vestry Reliquary in the editor: Cabinet Doors selected, with its Ways in list (the Vestry Bolt, and a secret way from the Crawlspace Hatch)](docs/screenshots/ways-in-editor.jpg) | ![The Vestry Reliquary run: the bolt lifted from the crawlspace side, two seals set, and the Reliquary Lid asking someone to hold it steady](docs/screenshots/ways-in-run.jpg) |

| Keys, smashing, two patrols | Locking up behind you |
| --- | --- |
| ![The Steward's Office run: the Night Watch with the Steward behind it, and the strongbox panel with Try a key, wax impression and Smash it](docs/screenshots/keys-smash.jpg) | ![The Door Bolt panel with Lock it again behind you: a key from the ring or a thieves' tools check](docs/screenshots/relock.jpg) |

## Screenshots

**The map (GM).** The whole lock at a glance: parts the players have felt glow, dim ones are still hidden. The chronicle on the right records every click, slip and footstep.

![The GM's map of the Moneylender's Strongroom demo lock, part-way through, with the warded keyway selected](docs/screenshots/map.jpg)

| Player window | Arcane puzzle |
| --- | --- |
| ![The player window: the lock face with the tension wrench and pick in the keyhole and only the parts the players have found](docs/screenshots/player.jpg) | ![An Arcane Lock with a rune-sequence puzzle: the clue and a ring of runes around the keyhole](docs/screenshots/arcane-puzzle.jpg) |
| **Victory** | **Lock editor** |
| ![The victory card: every goal done, with the lore, the loot and what was behind the lock](docs/screenshots/victory.jpg) | ![The lock editor with the demo lock and the lock settings panel](docs/screenshots/editor.jpg) |

## Quick start

### Docker

A ready-built image is published to the GitHub Container Registry for `amd64` and `arm64` on every change to `main` (see [Docker image](#docker-image)):

```sh
docker pull ghcr.io/greencr0w/5e-lockpicking-sim:latest
docker run -d --name lockpick -p 8081:8080 -v lockpick-data:/data \
  -e COOKIE_SECURE=false ghcr.io/greencr0w/5e-lockpicking-sim:latest
```

Open http://localhost:8081 and press **Demo lock** for a ready-made strongroom to try. Choose **Sign in** to set up online play: the first account becomes the admin, unless you preset the GM account with `GM_USERNAME` and `GM_PASSWORD` (see [deploy/README.md](deploy/README.md#gm-account-and-player-accounts)). (`COOKIE_SECURE=false` is only for plain http; leave it out behind an https proxy.)

### Komodo or docker compose

Paste [`deploy/komodo-stack.yml`](deploy/komodo-stack.yml) into a Komodo Stack (mode "UI Defined", Save, then Deploy), or run it with `docker compose up -d`:

```yaml
services:
  lockpick:
    image: ghcr.io/greencr0w/5e-lockpicking-sim:latest
    container_name: lockpick
    restart: unless-stopped
    ports:
      - "8081:8080"
    environment:
      COOKIE_SECURE: "false"   # plain http only; remove behind https
      # Optional preset GM account (Komodo: put these in the stack's Environment box).
      # Left empty, the first person to sign in becomes the admin.
      GM_USERNAME: ${GM_USERNAME:-}
      GM_PASSWORD: ${GM_PASSWORD:-}
      GM_PASSWORD_HASH: ${GM_PASSWORD_HASH:-}
    volumes:
      - lockpick-data:/data

volumes:
  lockpick-data:
```

It runs happily beside [Genesis Terminal](https://github.com/greencr0w/sfhs-public) (8080) and [5e Dungeon Puzzles](https://github.com/greencr0w/5e-dungeon-puzzles) (8082) on the same server. [deploy/README.md](deploy/README.md) covers SWAG on a subdomain (with `docker-compose.yml` and `.env.example`), image tags, backups and building from source.

### Docker image

| | |
| --- | --- |
| **Image** | [`ghcr.io/greencr0w/5e-lockpicking-sim`](https://github.com/greencr0w/5e-lockpicking-sim/pkgs/container/5e-lockpicking-sim) (public, no login needed) |
| **Pull** | `docker pull ghcr.io/greencr0w/5e-lockpicking-sim:latest` |
| **Platforms** | `linux/amd64`, `linux/arm64` |
| **Tags** | `latest` and `edge` (tip of `main`), `sha-<7 chars>` (an exact build), semver tags from `v*` git tags |
| **Port** | 8080 inside the container |
| **Data** | `/data` (SQLite database, nightly backups); mount a volume here |
| **Settings** | `COOKIE_SECURE`, `GM_USERNAME`, `GM_PASSWORD` or `GM_PASSWORD_HASH` (each also `*_FILE`), `TRUST_PROXY`, `PORT` |

### From source

Needs Node.js 22.5 or newer.

```sh
npm install && npm run build && npm start    # http://localhost:8080, data in ./data
npm test                                     # rules, server and cheat tests
```

## How 5e rules are used

| Lock | DC | Example |
| --- | --- | --- |
| Crude | 5 | Latch, rope tie |
| Simple | 10 | Cheap padlock |
| Average | 15 | Merchant strongbox |
| Good | 20 | Noble manor |
| Masterwork | 25 | Dwarven vault |
| Legendary | 30 | Artefact reliquary |

- Picking a pin: Dexterity check with thieves' tools. Wards and spool pins add +2. An active Arcane Lock adds +10 to picking and forcing the rest of the lock until it is suppressed.
- Raking (homebrew, can be turned off): beat any pin by 10 and the whole lock opens.
- Damage traps: Crude and Simple locks get Setback traps (save DC 11), Average and Good get Dangerous (DC 13), Masterwork and Legendary get Deadly (DC 17). Damage in d10 follows the SRD table for the character level set in the lock's settings.
- Poison needle: 1 piercing + 2d10 poison, DC 15 Constitution save or poisoned for 1 hour.
- Modifiers: Help, Xanathar's Sleight of Hand + tools option (advantage); improvised tools, darkness, Mage Hand at range, poisoned (disadvantage); rushing in combat (DC +5 or disadvantage).

## Lock character

- **Arcane Lock puzzles:** rune sequence, rotating rings, a command-word riddle, sigil tracing (a wrong trace lashes back) and elemental keys. Each is set to need the check and the puzzle, either one, or the puzzle only with Arcana checks earning hints. Players never receive the answer, only what their hints reveal. Knock and Dispel Magic still work.
- **Wards and arcane checks:** any part can carry a seal (Arcane Lock, or a barrier no pick can pass), a glyph that goes off when the part opens (Glyph of Warding, Alarm, Symbol) or an illusion hiding it. Find them with Investigation or Detect Magic, identify and unravel them with Arcana, speak the command word, suppress a seal with Knock or end it with Dispel Magic at the right level (a check against 10 + its level when the slot is too low). Techno-arcana too: arcane clockwork, a charged arcane capacitor and a runic engine, each of which tinker's tools can jam as well as Arcana. Try **Warded demo** in the library. See [docs/arcana.md](docs/arcana.md); the same wards work in Genesis Terminal as techno-arcana.
- **Mechanical puzzles** on any lock part: a combination dial (listen for the wheels with Perception), a warded keyway (cut a key blank to slip past the wards; Investigation reveals them) and lever tumblers (lift each to its gate; thieves' tools find them). Unlike arcane puzzles they can be forced. See [docs/puzzles.md](docs/puzzles.md), which also maps each puzzle to a hacking-tool equivalent.
- **Feeling the pins:** missing by 1 or 2 tells you it gave a little; missing by 10 feels like stone.
- **Maker's marks:** dwarven (hard to force), elven (quiet, felt from further off), gnomish (a hidden spring), guild (a thieves' cant hint about the traps).
- **Condition:** rusted, oiled, frozen or flooded (thaw or drain it first, 3 rounds).
- **Noise meter:** failures, snapped picks, forcing and Knock fill it; when full, every alarm rings, patrols set out and a patrol already on its way hurries 2 rounds.
- **Patrols** are separate from the lock: they walk their rounds from the moment the party arrives and can't be picked. Before anyone starts on the lock, the lockpicker can distract them. Once picking starts the lockpicker is busy, and the other characters or watchers (spectators) can slip away to distract them once more than 2 parts are open. Each distraction buys 2 rounds and makes them more suspicious (DC +1 next time); failing by 5 or more hurries them on a round. Both numbers are lock settings.
- **Arcane Lock** adds +10 to picking and forcing the lock only, not to traps, patrols or guardians.
- **Tools:** masterwork, dwarven, bent wire or a hairpin per lockpicker.
- **Curses:** a mimic lock that bites, or a soulbound one that whispers.
- **Behind the lock:** loot or a scene the players see once the bolt is drawn.

## Sound and atmosphere

Every sound is made in the browser with Web Audio, so there are no sound files to license: pins clicking home, the pick slipping, the bolt drawing back, a pick snapping, blades and needles, the alarm bell, the patrol's footsteps, acid hissing, Knock's shimmer and a quill scratching each line into the chronicle. Between actions the room breathes: draughts make the candle gutter, dust sifts from the beams, water drips and a bell tolls far off. **Effects** in the top bar holds Candlelight, the atmosphere level (off, subtle, intense), Reduce motion, volume and buttons to try each effect. Effects are short and dim, with no bright flashes; Reduce motion turns them all off, and the player window never plays ambient sounds so a second screen doesn't double them.

## Status

Beta. Wards and arcane checks, sample locks with a tutorial, table extras and preset accounts are in. All four phases of the [lockpicking plan](docs/lockpicking-plan.md) are built: the `dnd5e-locks` ruleset, lock parts and icons, the lock face view, and pick breakage (a GM setting, off by default).

This repository started as a copy of [greencr0w/sfhs-public](https://github.com/greencr0w/sfhs-public) (Genesis Terminal), which is itself based on Liam Harland's Starfinder Hacking Simulator. The engine in `src/engine` is kept close to that repo so fixes can be ported; its tests still run against the Esper Genesis ruleset, kept as a test fixture in `test/fixtures/`. More build notes are in [docs/HACKING-SIM-README.md](docs/HACKING-SIM-README.md).

## Licence

CC BY-SA 4.0, inherited from the projects above. See [LICENSE](LICENSE). Icons from [game-icons.net](https://game-icons.net) (CC BY 3.0); artists listed in [src/app/icons/CREDITS.txt](src/app/icons/CREDITS.txt).
