# Arcane checks and wards

Any part of a lock can carry a **ward**: a seal, glyph or veil laid by a spell. The same
data layout is used by Genesis Terminal (`greencr0w/sfhs-public`), where wards are
techno-arcana laid by esper powers, so a ward saved in one tool reads in the other.
The engine code is in `src/engine/arcana.ts` (kept identical in both repos) plus the
ward actions in `src/engine/session.ts`.

## Kinds of ward

| Kind | What it does | 5e examples (SRD) | Genesis Terminal examples |
| --- | --- | --- | --- |
| Seal | Adds to the part's DC (`bonus`), makes the DC the caster's (`replaceDc`), or bars the part outright (`barrier`) while it holds | Arcane Lock (+10) | Magnetic Seal (+10), System Lock (DC = save DC) |
| Glyph | Goes off when the part opens: damage with a save, or every alarm rings | Glyph of Warding, Alarm, Symbol | Programmed Trigger, Sensor Trigger, Baneful Trigger |
| Veil | Hides the part: it isn't found when the part before it opens | Major Image | Illusory Design |

### Ready-made wards in the lock sim

Arcane Lock, Glyph of Warding, Alarm, Symbol (death), Major Image, Magic Mouth and Invisibility come from the SRD. Homebrew: a warding seal and an attuned lock (barriers), and three pieces of **techno-arcana**, gnomish or artificer work that is half spell, half machine:

- **Arcane clockwork** (seal, DC +5): an enchanted escapement that resets the pins.
- **Arcane capacitor** (glyph, 4d10 lightning): a charged coil that discharges into whoever opens the part.
- **Runic engine** (barrier seal, 6th level): runes and gears that hold the bolt.

Each has a *machine check* (`altCheck`, Intelligence with tinker's tools) that unravels it just as Arcana does, so a tinkerer can deal with it without magic. Any ward can be given a machine check in the editor.

## Ways past

| Action | Check | Effect |
| --- | --- | --- |
| Detect Magic | none | Every ward on a found part shows its aura and school; glyphs are located; veiled parts appear. |
| Study for wards (`wardCheck` find) | Intelligence (Investigation) vs caster DC | Locates a glyph or seal on the part and sees through a veil on any part just past it. A failure reads the same as "nothing there". |
| Identify (`wardCheck` identify) | Intelligence (Arcana) vs 10 + level | Players learn the ward's name, level and note, and whether it answers to a word. |
| Unravel by hand (`wardCheck` unravel) | Intelligence (Arcana) vs caster DC | Glyph or veil: gone. Seal: quiet for 10 rounds (homebrew). Botching a glyph by 5 or more sets it off. |
| Command word (`wardWord`) | none | The ward's word quiets it for 10 rounds (1 minute). Any other word is tried as the part's own password. |
| Knock | none | A seal on the part is suppressed for 100 rounds (10 minutes); the part stays shut. Loud. |
| Dispel Magic (`dispel`, `slot`) | spellcasting ability vs 10 + level, only if the ward's level is above the slot | Ends the ward. |

Drawing the bolt opens every pin and ward of the lock, but a part barred by a seal stays
shut and any glyph on an opened part goes off.

## Data

```ts
NetNode.ward?: {
  kind: 'seal' | 'glyph' | 'veil';
  power: string;      // preset id, or 'custom'
  name: string;       // what players learn on identifying it
  level: number;      // spell level or power rank, 1-9
  dc: number;         // caster's save DC
  bonus?: number; replaceDc?: boolean; barrier?: boolean;      // seals
  effect?: 'damage' | 'alarm' | 'none'; damage?: string;      // glyphs ("5d8")
  damageType?: string; save?: string;
  password?: string | null;   // GM only, never sent to players
  school?: string; note?: string;
  altCheck?: string;          // techno-arcana: another check that unravels it
}
NodeState.ward?: { sensed?, found?, identified?, suppressedUntil?: round, ended?, fired? }
```

Players' views carry `ViewNode.ward` only once they know a ward is there, and never the
password. Rulesets may override the wording, checks and presets with an optional
`arcana` block (`ArcanaRules` in `arcana.ts`).
