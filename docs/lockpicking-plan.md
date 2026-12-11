# Lockpicking game plan

From the feasibility review of 2026-12-10. The working doc is "5e lockpicking mini game: feasibility" in the project.

## What carries over

About 70% of the engine works unchanged: the gated node tree, DC checks with advantage and disadvantage, failure counts, traps that fire on a fail or a fail by 5, timers, GM reveal and hide, the GM and player views, and online play.

What has to change: `src/engine/types.ts` (fixed `NODE_TYPES`), `src/app/labels.ts`, `src/app/icons.tsx`, and the CP, connection and threat panels in `src/app/screens/Console.tsx` are all hacking-specific. Since this is now its own repo, they can be rewritten for locks directly instead of made pluggable.

## Node mapping

| Hacking node | Lock equivalent | 5e play |
| --- | --- | --- |
| Entry | Keyway / lock face | Start; shows lock quality |
| Directory | Pin stack / chamber | Opens on a successful check |
| Firewall | Ward or spool pin | +2 DC (setting) |
| Root | Bolt / shackle | Lock open; beat a DC by 10 to rake it open |
| Data | Contents / compartment | Hidden drawer, letters in a chest |
| Control | Linked mechanism | Door, portcullis, chest lid, cell |
| Security Daemon | Arcane Lock | +10 DC while active; Dispel Magic or Knock ends it |
| Skill check | Alternative approach | Athletics to force, Arcana for a glyph, Investigation for a hidden latch |
| Threat | Guardian | Animated lock, mimic, construct (optional) |
| Alarm | Alarm spell / bell | Audible or mental; drone variant = guards arrive |
| Feedback | Poison needle | Con save or poisoned (disadvantage on ability checks) |
| Shockgrid | Dart, blade, glyph | Save for damage by trap severity |
| Lockout | Jammed lock | Strength check or tools to clear |
| Purge Protocol | Self-destroying contents | Acid vial; one grab before papers are ruined |
| Fake Shell | False set / false gate | Investigation or Perception to notice |
| Trace | Patrol (separate from the lock) | Countdown from the start; can't be picked; distracted for +2 rounds, DC +1 each time |
| Reveal | Inspect | Investigation finds concealed pins or traps |
| Diagnose | Feel the pins | Players see every DC |
| Search | Detect Magic | Finds wards and glyphs (optional) |
| Connection Points | Picks remaining | Fail by 5+ breaks a pick (homebrew) |
| Connection type | none | Remove |

Gap: a real pin-tumbler opens when all pins are set. Chaining pins in a line works today; an "all children set" gate is an optional engine addition.

## 5e rules used

- Pick a lock / disarm a trap: Dexterity check with thieves' tools proficiency.
- Find a trap: Wisdom (Perception). Work out a trap: Intelligence (Investigation). Magic traps: Intelligence (Arcana).
- Force a lock: Strength (Athletics).

| Tier | Lock | DC |
| --- | --- | --- |
| 0 | Crude latch | 5 |
| 1 | Simple | 10 |
| 2 | Average | 15 |
| 3 | Good | 20 |
| 4 | Masterwork | 25 |
| 5 | Legendary | 30 |

| Severity | Save DC | Attack | Dmg 1-4 | 5-10 | 11-16 | 17-20 |
| --- | --- | --- | --- | --- | --- | --- |
| Setback | 10-11 | +3 to +5 | 1d10 | 2d10 | 4d10 | 10d10 |
| Dangerous | 12-15 | +6 to +8 | 2d10 | 4d10 | 10d10 | 18d10 |
| Deadly | 16-20 | +9 to +12 | 4d10 | 10d10 | 18d10 | 24d10 |

Poison needle (SRD): 1 piercing + 2d10 poison, DC 15 Con or poisoned 1 hour, DC 20 Investigation to spot, DC 15 thieves' tools to disarm.

Sources: [SRD 5.1 Traps](https://dnd-srd-sphinx.readthedocs.io/en/latest/traps.html), [SRD Poison Needle](https://dnd-srd-sphinx.readthedocs.io/en/latest/trap/poison-needle.html). Lock DC ladder and spell effects are from the 2014 PHB/SRD from memory; double-check before coding.

## New UI and assets

- Lock face view for players: pins unset, set, false-set or jammed, bolt at the end; graph map as a toggle.
- Picks counter in place of the CP bar.
- Trap result card: save, DC, damage, condition.
- Remove connection type, dive crash and threat combat (or keep threats as optional guardians).
- Presets: average door lock, trapped chest, arcane-locked vault.
- About 15 new icons (game-icons.net, CC BY 3.0): pin, spool pin, ward, padlock, door lock, chest, bolt, needle, dart, blade, glyph, bell, arcane lock, broken pick, jammed gear, hourglass, thieves' tools. New skill icons: Arcana, History, Nature, Religion, Animal Handling.

## Phases

1. Rename and rebrand; replace the Esper Genesis ruleset with `dnd5e-locks` (tiers, checks, phrases, trap tables, Arcane Lock). **Done.**
2. Replace node types, labels and icons with the lock set; remove hacking-only panels; update tests. **Done (2026-12-11):** lock labels and help everywhere, icons replaced, connection type and dive crash hidden, picks bar hidden until picks are lost, guardians at the table by default, Detect Magic action (finds Arcane Locks and parts marked magical), and an all-pins gate (`requires`) for the bolt. Engine ids are unchanged.
   - Next, agreed with Green: find-then-disarm traps, time per attempt, and other ways in (force, Knock, Dispel Magic); Reliable Talent.
3. Lock face player view and icons.
4. Optional: "all pins set" gate, pick breakage, trap result card.

## Open questions

- ~~Breakable picks, or plain 5e retries?~~ Decided 2026-12-10: a GM setting, off by default (plain 5e retries). When on, failing by 5 or more breaks a pick. Built in phase 4.
- Esper Genesis lock variant (Infiltration Tools) wanted too?

## Thematic review (2026-12-11)

How each mechanic reads at the table now, and what is left.

| Mechanic | Medieval meaning | Status |
| --- | --- | --- |
| Pin / ward / bolt | Set each pin with thieves' tools; wards add +2; the bolt can wait for every pin (`requires`) | Done |
| Each attempt | Picking is an action: every try (pick, search, force) moves round timers on 1 round (setting) | Done |
| Find, then disarm | "Search for traps" (Perception or Investigation vs the trap's DC) reveals hidden traps on a part; then disarm with thieves' tools | Done |
| Forcing | Strength (Athletics) vs the part's DC; loud: alarms ring, the patrol sets out | Done |
| Knock | Opens a part outright, ignoring unset pins; suppresses an Arcane Lock first; loud | Done |
| Dispel Magic / Detect Magic | Ends Arcane Locks and magical traps; Detect Magic finds them | Done |
| False set | A narrow success only feels set; Investigation to notice | Done (wording) |
| Poison needle, blades, acid, jam, patrol, bell | 5e traps with SRD numbers | Done (wording) |
| Guardians | Fought in normal 5e combat; app tracks HP | Done (default) |
| Picks | "Picks can break" setting (off by default): failing by 5+ snaps one; at zero that picker cannot pick | Done |
| Reliable Talent, passive Perception | Per lockpicker: d20 below 10 counts as 10 on rolled pick/search checks; passive Perception spots hidden traps on found parts | Done |
| Lock face view | Cut-away cylinder: pins set or unset on the shear line, spool pins for wards, bolt slides when open; default for players, GM can toggle; false sets marked for the GM only | Done |
