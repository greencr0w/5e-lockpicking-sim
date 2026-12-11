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

## Sound and atmosphere

Every sound is made in the browser with Web Audio, so there are no sound files to license: pins clicking home, the pick slipping, the bolt drawing back, a pick snapping, blades and needles, the alarm bell, the patrol's footsteps, acid hissing, Knock's shimmer and a quill scratching each line into the chronicle. Between actions the room breathes: draughts make the candle gutter, dust sifts from the beams, water drips and a bell tolls far off. **Effects** in the top bar holds Candlelight, the atmosphere level (off, subtle, intense), Reduce motion, volume and buttons to try each effect. Effects are short and dim, with no bright flashes; Reduce motion turns them all off, and the player window never plays ambient sounds so a second screen doesn't double them.

## Licence

CC BY-SA 4.0, inherited from the projects above. See [LICENSE](LICENSE).
