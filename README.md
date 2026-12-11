# 5e Lockpicking Sim

An unofficial lockpicking mini game for **D&D 5e (2014 rules)**. The GM designs a lock as a tree of pins, wards, traps and mechanisms; players pick their way through it with thieves' tools while traps, alarms and patrols add pressure.

> Unofficial fan tool. Not affiliated with or endorsed by Wizards of the Coast. Rules are paraphrased from the 5e SRD 5.1 (CC BY 4.0) plus marked homebrew.

## Status: phase 1 of 4

Phase 1 is done: the app is renamed and runs on the `dnd5e-locks` ruleset (lock DCs 5 to 30, thieves' tools checks, SRD trap severity tables scaled by character level, Arcane Lock +10, lock-flavoured log text, and a demo lock). The node types, labels, icons and some panels are still the hacking simulator's and change in phase 2. See [docs/lockpicking-plan.md](docs/lockpicking-plan.md).

This repository started as a copy of [greencr0w/sfhs-public](https://github.com/greencr0w/sfhs-public) (the EG Hacking Sim alpha, stages 1 to 3), which is itself based on Liam Harland's Starfinder Hacking Simulator. The engine in `src/engine` is kept close to that repo so fixes can be ported; its tests still run against the Esper Genesis ruleset, kept as a test fixture in `test/fixtures/`. Build and deploy instructions are in [docs/HACKING-SIM-README.md](docs/HACKING-SIM-README.md).

## How 5e rules are used

| Lock | DC | Example |
| --- | --- | --- |
| Crude | 5 | Latch, rope tie |
| Simple | 10 | Cheap padlock |
| Average | 15 | Merchant strongbox |
| Good | 20 | Noble manor |
| Masterwork | 25 | Dwarven vault |
| Legendary | 30 | Artefact reliquary |

- Picking a pin: Dexterity check with thieves' tools. Wards and spool pins add +2. An active Arcane Lock adds +10 to everything else until it is suppressed.
- Raking (homebrew, can be turned off): beat any pin by 10 and the whole lock opens.
- Damage traps: Crude and Simple locks get Setback traps (save DC 11), Average and Good get Dangerous (DC 13), Masterwork and Legendary get Deadly (DC 17). Damage in d10 follows the SRD table for the character level set in the lock's settings.
- Poison needle: 1 piercing + 2d10 poison, DC 15 Constitution save or poisoned for 1 hour.
- Modifiers: Help, Xanathar's Sleight of Hand + tools option (advantage); improvised tools, darkness, Mage Hand at range, poisoned (disadvantage); rushing in combat (DC +5 or disadvantage).

## Lock character

- **Arcane Lock puzzles:** rune sequence, rotating rings, a command-word riddle, sigil tracing (a wrong trace lashes back) and elemental keys. Each is set to need the check and the puzzle, either one, or the puzzle only with Arcana checks earning hints. Players never receive the answer, only what their hints reveal. Knock and Dispel Magic still work.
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

## Running it

Docker image: `ghcr.io/greencr0w/5e-lockpicking-sim`. A ready-to-paste compose file for a test server (Komodo or plain `docker compose`) and the SWAG setup are in [deploy/README.md](deploy/README.md).

## Licence

CC BY-SA 4.0, inherited from the projects above. See [LICENSE](LICENSE).
