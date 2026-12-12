# Lock puzzles

Any lock part (not traps, guardians or the way in) can carry a puzzle as well as its DC.
A puzzle is plain data on the node, so it saves, exports and syncs with everything else.

## Kinds

| Kind | Feel | Answer | Hint check | Forceable |
| --- | --- | --- | --- | --- |
| `runes` | Touch glowing runes in order | rune indexes 0-11 in order | Intelligence (Arcana) | no |
| `rings` | Turn bronze rings to line up symbols | symbol 0-7 per ring | Intelligence (Arcana) | no |
| `riddle` | Speak a command word | text, compared loosely | Intelligence (Arcana) | no |
| `sigil` | Trace a path on a 3x3 grid; wrong trace lashes back | grid points 0-8, each next to the last | Intelligence (Arcana) | no |
| `elements` | Set an element in each socket | element name per socket | Intelligence (Arcana) | no |
| `dial` | Spin a combination dial and stop at each number | 2-5 numbers 0-39, no repeats in a row | Wisdom (Perception) (listening for the wheels) | yes |
| `wards` | File notches in a key blank so it slips past the wards | depth 0-3 per place, 3-7 places | Intelligence (Investigation) (peering into the keyway) | yes |
| `levers` | Lift each lever tumbler to its gate | height 1-5 per lever, 2-7 levers | Dexterity with thieves' tools | yes |
| `tiles` | Slide the tiles of a stone seal until the carving is whole | the tiles slid, in order (replayed from `tiles`, must end solved) | Intelligence (Arcana or Investigation); each hint shows the next tile to slide | no |

The arcane kinds are magic: forcing the part is refused until the puzzle is solved
(unless the mode is `or`). The mechanical kinds behave like any other part: a crowbar
still works, loudly.

## Modes

- `and`: the check and the puzzle are both needed, in either order.
- `or`: either opens it.
- `hints`: the check no longer opens it; each success reveals one more part of the answer
  (never the last part; a riddle reveals up to half its letters). Only the puzzle opens it.

- `edge`: the check opens it as usual; solving the puzzle first gives advantage on that
  check (stored as `NodeState.edge`). Wrong answers are not failures, but after three
  (`EDGE_TRIES`) the edge is lost for that part.

Outside `edge` mode, a wrong answer counts as a failed attempt (failure thresholds, traps that fire on failure,
noise). A wrong sigil also deals backlash.

## Engine contract

All of this lives in `src/engine/puzzle.ts` (pure, no React, no ruleset) plus a small block
in `src/engine/session.ts`:

- `Puzzle` (`types.ts`): `{ kind, mode, clue, sequence?, answer?, sockets? }`. Lives on `NetNode.puzzle`.
- `NodeState`: `puzzleSolved`, `checkPassed`, `hints`, `puzzleTries`.
- `puzzleView(puzzle, nodeState)` gives the player-safe view (`revealed` per position, nulls for
  unknown). `visibility.buildView` only ever sends this; the full puzzle goes to the GM only.
- `checkAnswer(puzzle, answer)`, `maxHints`, `puzzleProblems` (editor validation),
  `randomPuzzle(kind, mode)`, `readPuzzle` (import), `isArcanePuzzle`.
- Session: `puzzleHack` runs first in the `hack` action and either records the check (`and`),
  adds a hint (`hints`) or returns null so the normal pick runs (`or`, or solved).
  `solvePuzzle` is a separate player action (in `HACKER_ACTIONS`).
- Log events: arcane kinds use `puzzle-check`, `puzzle-hint`, `puzzle-solved`, `puzzle-wrong`,
  `backlash`; mechanical kinds use `puzzle-check`, `dial-hint` / `wards-hint` / `levers-hint`,
  `mech-solved`, `mech-wrong`. Sound and atmosphere are keyed off these names only.

UI: `src/app/components/PuzzlePanel.tsx` (one small component per kind, all taking
`{ p: PuzzleView, canAct, tap, onSolve }`) and `PuzzleEditor.tsx`.

## Porting to Genesis Terminal (the hacking tool)

The hacking tool shares this engine's shape (same node graph, `NodeState`, `applyAction`,
`buildView`), so `puzzle.ts` and the session block can be copied almost unchanged. What
changes is the skin: kind labels, hint checks, wording, icons and sounds.

| Lock kind | Hacking analogue | Why it fits |
| --- | --- | --- |
| `wards` | Firewall rule set (packet filter): craft a packet whose fields pass every rule | Wards are a filter on the key's shape, exactly as a firewall is a filter on traffic |
| `levers` | Firewall tuning / IDS threshold: set each value exactly, too high trips the detector | The detector lever is an intrusion detection system |
| `dial` | Port knocking or a PIN: hit the right numbers in order | A sequence that has to be heard (scanned) out |
| `runes` | Handshake sequence: send packets in the right order | Ordered tokens |
| `rings` | Cipher wheels / key rotation: align each wheel | Classic rotor cipher |
| `riddle` | Password or passphrase, with clue text | Already how passwords work there |
| `sigil` | Pattern unlock on a device screen; a wrong trace trips a lockout | Same 3x3 grid |
| `elements` | Protocol or codec per channel | One choice per slot |

Suggested hint checks for Esper Genesis: Intelligence (Computers) for the "software" ones,
Wisdom (Perception) for port knocking (watching traffic), Intelligence (Mechanics) for
hardware locks. Arcane vs mechanical maps well to "encrypted" (can't be brute forced)
vs "physical" (can be forced or bypassed).

Things worth keeping when porting:

- Answers never reach the player view; only `puzzleView` does.
- Hints never reveal the last part.
- A wrong answer is a failed attempt, so existing failure-triggered countermeasures fire.
- `puzzleProblems` runs inside `validateGraph`, so a broken puzzle shows in the editor's problem list.

## Table extras (both tools)

Shared data layout, the same in Genesis Terminal: `Boost {advantage?, disadvantage?, bonus?, from}`
on `NodeState.edge` (the next pick of that part) and `Session.nextCheck` (the party's next check);
`NodeState.dcMod`; `Encounter.timingBar`, `planning {rolls, dc}`, `complications {every, cards?}`;
`Session.planning {active, rollsLeft, intel}` and `deck {pile, drawn}`. Intel uses: `reveal`,
`prep` (DC -2, at most -4), `hint`, `edge`. Lock sim only: `Encounter.tells` (listen for a part's
tell, `NodeState.listened`), `Session.curseKnown` / `curseSpotted` (study the lock, Insight DC 15)
and the `spiteful` curse. Cards live in `src/engine/complications.ts`.
