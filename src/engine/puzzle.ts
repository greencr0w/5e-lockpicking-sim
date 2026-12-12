import type { Puzzle, PuzzleKind, PuzzleMode } from './types';

/**
 * Arcane lock puzzles. Pure helpers: checking an answer, what a player may see
 * (never the answer, only the parts their hints have revealed), and making a
 * random puzzle for the editor.
 */

/**
 * Every puzzle kind. `arcane` puzzles are magic: they can't be forced, and the
 * check that earns hints is Arcana. Mechanical ones can be forced, and hints come
 * from listening and looking closely.
 */
export const PUZZLE_KINDS: { id: PuzzleKind; label: string; help: string; arcane: boolean; hintCheck: string }[] = [
  { id: 'runes', label: 'Rune sequence', help: 'Touch the glowing runes in the right order.', arcane: true, hintCheck: 'Intelligence (Arcana)' },
  { id: 'rings', label: 'Rotating rings', help: 'Turn the rings until their symbols line up.', arcane: true, hintCheck: 'Intelligence (Arcana)' },
  { id: 'riddle', label: 'Command word', help: 'Speak the answer to a riddle.', arcane: true, hintCheck: 'Intelligence (Arcana)' },
  { id: 'sigil', label: 'Sigil tracing', help: 'Trace the sigil without lifting the stylus. A wrong trace lashes back.', arcane: true, hintCheck: 'Intelligence (Arcana)' },
  { id: 'elements', label: 'Elemental keys', help: 'Set the right element in each socket.', arcane: true, hintCheck: 'Intelligence (Arcana)' },
  { id: 'dial', label: 'Combination dial', help: 'Turn the dial to each number in turn. Listening at the dial gives the numbers away.', arcane: false, hintCheck: 'Wisdom (Perception)' },
  { id: 'wards', label: 'Warded keyway', help: 'Cut a key blank so its bit slips past every ward. Peering into the keyway shows where the wards sit.', arcane: false, hintCheck: 'Intelligence (Investigation)' },
  { id: 'levers', label: 'Lever tumblers', help: 'Lift each lever to exactly its gate. Lift one too far and the detector trips.', arcane: false, hintCheck: "Dexterity with thieves' tools" },
  { id: 'tiles', label: 'Sliding tile seal', help: 'Slide the stone tiles until the seal is whole again. Study shows which tiles to slide first.', arcane: true, hintCheck: 'Intelligence (Arcana or Investigation)' },
];

export const isArcanePuzzle = (p: Puzzle) => PUZZLE_KINDS.find((k) => k.id === p.kind)?.arcane ?? true;

export const DIAL_NUMBERS = 40;
export const WARD_DEPTHS = 4;
export const LEVER_HEIGHTS = 5;

export const PUZZLE_MODES: { id: PuzzleMode; label: string; help: string }[] = [
  { id: 'and', label: 'Check and puzzle', help: 'The check and the puzzle are both needed.' },
  { id: 'or', label: 'Check or puzzle', help: 'Either one opens it.' },
  { id: 'hints', label: 'Puzzle; checks give hints', help: 'Only the puzzle opens it. Each successful study check reveals part of the answer.' },
  { id: 'edge', label: 'Check; puzzle gives an edge', help: 'The check opens it as usual. Solving the puzzle first gives advantage on that check. Wrong answers are not failures, but three lose the edge.' },
];

/** Wrong answers an edge puzzle allows before the edge is lost. */
export const EDGE_TRIES = 3;

/** The solved seal: tiles 1-8 in order, the gap last. */
export const TILES_SOLVED = [1, 2, 3, 4, 5, 6, 7, 8, 0];

/** Original riddles for command-word doors (the GM can write their own). */
export const RIDDLES: { clue: string; answer: string }[] = [
  { clue: 'The more of me you take, the more you leave behind. What am I?', answer: 'footsteps' },
  { clue: 'I have a mouth but never eat, a bed but never sleep, and I run but never walk.', answer: 'river' },
  { clue: 'I am kept in a cage of bone, I wag but have no tail, and one slip of me can lose a kingdom.', answer: 'tongue' },
  { clue: 'Light me and I weep; let me weep long enough and I die. What am I?', answer: 'candle' },
  { clue: 'Forged without fire, I hold every door; give me to a thief and I hold none. Speak me and pass.', answer: 'key' },
  { clue: 'The dead carry me, the living spend me, and the dragon sleeps on me.', answer: 'gold' },
  { clue: 'I follow you all day and vanish at noon; at night I am everywhere and nowhere.', answer: 'shadow' },
  { clue: 'The one who makes me sells me; the one who buys me never uses me; the one who uses me never knows. What am I?', answer: 'coffin' },
];

export const RUNE_COUNT = 12;
export const RING_SYMBOLS = 8;
export const SIGIL_POINTS = 9;
export const ELEMENTS = ['fire', 'water', 'earth', 'air', 'light', 'shadow', 'blood', 'salt'] as const;

/** What a player may know about a puzzle. */
export interface PuzzleView {
  kind: PuzzleKind;
  mode: PuzzleMode;
  clue: string;
  /** Runes to touch, rings, points in the sigil, or sockets. Letters for a riddle. */
  length: number;
  /** Per position: revealed by hints, or null. For a riddle, revealed letters (null for hidden ones, spaces shown). */
  revealed: (number | string | null)[];
  solved: boolean;
  checkPassed: boolean;
  hints: number;
  maxHints: number;
  tries: number;
  /** tiles: the scrambled seal to play on (not the answer). */
  board?: number[];
  /** Edge mode: too many wrong answers have lost the edge. */
  burned?: boolean;
}

export function normalizeWord(text: string): string {
  return text
    .toLowerCase()
    .replace(/^\s*(the|a|an)\s+/, '')
    .replace(/[^a-z0-9]/g, '');
}

function partsOf(p: Puzzle): (number | string)[] {
  if (p.kind === 'riddle') return [...(p.answer ?? '')];
  if (p.kind === 'elements') return p.sockets ?? [];
  return p.sequence ?? [];
}

/** How many hints a puzzle can give: never the whole answer. A tile seal shows at most its first 3 slides. */
export function maxHints(p: Puzzle): number {
  if (p.kind === 'tiles') return Math.max(0, Math.min(3, (p.sequence ?? []).length - 1));
  if (p.kind === 'riddle') return Math.floor(normalizeWord(p.answer ?? '').length / 2);
  return Math.max(0, partsOf(p).length - 1);
}

/** Letters a riddle reveals after `hints` hints: the first letter, then evenly spread. */
function riddleRevealed(answer: string, hints: number): (string | null)[] {
  const chars = [...answer];
  const letterIdx = chars.map((c, i) => (/[a-z0-9]/i.test(c) ? i : -1)).filter((i) => i >= 0);
  const show = new Set<number>();
  for (let k = 0; k < hints && k < letterIdx.length; k++) {
    show.add(letterIdx[Math.floor((k * letterIdx.length) / Math.max(1, hints))]!);
  }
  // Spread can collide; top up from the left.
  for (const i of letterIdx) {
    if (show.size >= Math.min(hints, letterIdx.length)) break;
    show.add(i);
  }
  return chars.map((c, i) => (/[a-z0-9]/i.test(c) ? (show.has(i) ? c.toUpperCase() : null) : c));
}

export function puzzleView(p: Puzzle, state: { puzzleSolved?: boolean; checkPassed?: boolean; hints?: number; puzzleTries?: number }): PuzzleView {
  const hints = Math.min(state.hints ?? 0, maxHints(p));
  const parts = partsOf(p);
  const solved = !!state.puzzleSolved;
  const revealed =
    p.kind === 'riddle'
      ? riddleRevealed(p.answer ?? '', solved ? 999 : hints)
      : parts.map((v, i) => (solved || i < hints ? v : null));
  return {
    kind: p.kind,
    mode: p.mode,
    clue: p.clue,
    length: parts.length,
    revealed,
    solved,
    checkPassed: !!state.checkPassed,
    hints,
    maxHints: maxHints(p),
    tries: state.puzzleTries ?? 0,
    ...(p.kind === 'tiles' ? { board: [...(p.tiles ?? [])] } : {}),
    ...(p.mode === 'edge' && (state.puzzleTries ?? 0) >= EDGE_TRIES ? { burned: true } : {}),
  };
}

// ---------------------------------------------------------------- sliding tile seal

export function tileNeighbours(i: number): number[] {
  const [x, y] = [i % 3, Math.floor(i / 3)];
  return [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].filter(([a, b]) => a! >= 0 && a! < 3 && b! >= 0 && b! < 3).map(([a, b]) => b! * 3 + a!);
}

/** Slides one tile (by its number) into the gap. Returns the new board, or null if it isn't next to the gap. */
export function slideTile(board: number[], tile: number): number[] | null {
  const at = board.indexOf(tile);
  const gap = board.indexOf(0);
  if (tile === 0 || at < 0 || !tileNeighbours(gap).includes(at)) return null;
  const next = [...board];
  next[gap] = tile;
  next[at] = 0;
  return next;
}

/** A scrambled seal made by random slides back from solved, with the slides that undo it. */
export function scrambleTiles(moves: number, rnd = Math.random): { tiles: number[]; solution: number[] } {
  let board = [...TILES_SOLVED];
  const made: number[] = [];
  let last = -1;
  while (made.length < moves) {
    const gap = board.indexOf(0);
    const options = tileNeighbours(gap).map((i) => board[i]!).filter((t) => t !== last);
    const t = options[Math.floor(rnd() * options.length)]!;
    board = slideTile(board, t)!;
    made.push(t);
    last = t;
  }
  if (board.every((v, i) => v === TILES_SOLVED[i])) return scrambleTiles(moves, rnd);
  return { tiles: board, solution: [...made].reverse() };
}

function isPermutation9(t: number[]): boolean {
  return t.length === 9 && [...t].sort().every((v, i) => v === i);
}

/** True if the answer solves the puzzle. Answers are numbers (runes, rings, sigil), element names, or a word. */
export function checkAnswer(p: Puzzle, answer: unknown): boolean {
  if (p.kind === 'tiles') {
    // The answer is the tiles slid, in order; replayed from the scramble, it must end with the seal whole.
    if (!Array.isArray(answer) || answer.length === 0 || answer.length > 300 || !isPermutation9(p.tiles ?? [])) return false;
    let board: number[] | null = [...p.tiles!];
    for (const t of answer) {
      if (typeof t !== 'number' || !board) return false;
      board = slideTile(board, t);
    }
    return !!board && board.every((v, i) => v === TILES_SOLVED[i]);
  }
  if (p.kind === 'riddle') return typeof answer === 'string' && normalizeWord(answer) !== '' && normalizeWord(answer) === normalizeWord(p.answer ?? '');
  if (!Array.isArray(answer)) return false;
  const want = partsOf(p);
  if (answer.length !== want.length || want.length === 0) return false;
  if (p.kind === 'elements') return want.every((w, i) => String(answer[i]).toLowerCase() === String(w).toLowerCase());
  return want.every((w, i) => Number(answer[i]) === w);
}

/** True if two sigil points are next to each other on the 3 x 3 grid (including diagonals). */
export function sigilAdjacent(a: number, b: number): boolean {
  if (a === b) return false;
  const [ax, ay, bx, by] = [a % 3, Math.floor(a / 3), b % 3, Math.floor(b / 3)];
  return Math.abs(ax - bx) <= 1 && Math.abs(ay - by) <= 1;
}

/** Problems with a puzzle as designed, for the editor and import. */
export function puzzleProblems(p: Puzzle): string[] {
  const out: string[] = [];
  const seq = p.sequence ?? [];
  switch (p.kind) {
    case 'runes':
      if (seq.length < 2 || seq.length > 8) out.push('A rune sequence needs 2 to 8 runes.');
      if (seq.some((n) => !Number.isInteger(n) || n < 0 || n >= RUNE_COUNT)) out.push('Runes are numbered 1 to 12.');
      if (new Set(seq).size !== seq.length) out.push('Each rune can be touched only once.');
      break;
    case 'rings':
      if (seq.length < 2 || seq.length > 4) out.push('Use 2 to 4 rings.');
      if (seq.some((n) => !Number.isInteger(n) || n < 0 || n >= RING_SYMBOLS)) out.push('Each ring has 8 symbols.');
      break;
    case 'sigil':
      if (seq.length < 3 || seq.length > SIGIL_POINTS) out.push('A sigil needs 3 to 9 points.');
      if (new Set(seq).size !== seq.length) out.push('A sigil visits each point once.');
      if (seq.some((n, i) => i > 0 && !sigilAdjacent(seq[i - 1]!, n))) out.push('Each stroke must go to a neighbouring point.');
      break;
    case 'riddle':
      if (!normalizeWord(p.answer ?? '')) out.push('The riddle needs an answer.');
      break;
    case 'dial':
      if (seq.length < 2 || seq.length > 5) out.push('A dial needs 2 to 5 numbers.');
      if (seq.some((n) => !Number.isInteger(n) || n < 0 || n >= DIAL_NUMBERS)) out.push('Dial numbers run 0 to 39.');
      if (seq.some((n, i) => i > 0 && seq[i - 1] === n)) out.push('Two numbers in a row cannot be the same.');
      break;
    case 'wards':
      if (seq.length < 3 || seq.length > 7) out.push('A key bit has 3 to 7 places.');
      if (seq.some((n) => !Number.isInteger(n) || n < 0 || n >= WARD_DEPTHS)) out.push('Notch depths run 0 (uncut) to 3.');
      if (seq.every((n) => n === 0)) out.push('At least one place needs a notch.');
      break;
    case 'levers':
      if (seq.length < 2 || seq.length > 7) out.push('Use 2 to 7 levers.');
      if (seq.some((n) => !Number.isInteger(n) || n < 1 || n > LEVER_HEIGHTS)) out.push('Lever heights run 1 to 5.');
      break;
    case 'tiles':
      if (!isPermutation9(p.tiles ?? [])) out.push('The seal needs tiles 1 to 8 and one gap.');
      else if (!checkAnswer(p, p.sequence)) out.push('The stored solution does not complete the seal. Press "New scramble".');
      break;
    case 'elements':
      if (!p.sockets?.length || p.sockets.length > 6) out.push('Use 1 to 6 sockets.');
      if ((p.sockets ?? []).some((e) => !(ELEMENTS as readonly string[]).includes(e))) out.push('Unknown element.');
      break;
  }
  return out;
}

/** A fresh random puzzle of a kind, for the editor. */
export function randomPuzzle(kind: PuzzleKind, mode: PuzzleMode = 'and', rnd = Math.random): Puzzle {
  const pick = (n: number) => Math.floor(rnd() * n);
  switch (kind) {
    case 'runes': {
      const pool = Array.from({ length: RUNE_COUNT }, (_, i) => i);
      const seq: number[] = [];
      for (let i = 0; i < 4; i++) seq.push(pool.splice(pick(pool.length), 1)[0]!);
      return { kind, mode, clue: 'Four runes glow faintly around the keyhole. Wake them in the order the makers spoke them.', sequence: seq };
    }
    case 'rings':
      return { kind, mode, clue: 'Three bronze rings turn around the lock. Align the sigils as the inscription reads.', sequence: [pick(8), pick(8), pick(8)] };
    case 'sigil': {
      const seq = [pick(9)];
      while (seq.length < 5) {
        const next = Array.from({ length: 9 }, (_, i) => i).filter((p) => !seq.includes(p) && sigilAdjacent(seq.at(-1)!, p));
        if (!next.length) break;
        seq.push(next[pick(next.length)]!);
      }
      return { kind, mode, clue: 'A sigil is etched into the plate, half worn away. Trace it whole in one stroke.', sequence: seq };
    }
    case 'elements': {
      const sockets = Array.from({ length: 3 }, () => ELEMENTS[pick(ELEMENTS.length)]!);
      return { kind, mode, clue: 'Three empty sockets, each ringed with a different mark.', sockets };
    }
    case 'dial': {
      const seq = [pick(40)];
      while (seq.length < 3) {
        const n = pick(40);
        if (n !== seq.at(-1)) seq.push(n);
      }
      return { kind, mode, clue: 'A brass dial, its numbers worn smooth by a thousand turns. Somewhere inside, a wheel pack waits to drop.', sequence: seq };
    }
    case 'wards': {
      const seq: number[] = Array.from({ length: 5 }, () => pick(4));
      if (!seq.some((n) => n !== 0)) seq[2] = 2;
      return { kind, mode, clue: 'An old warded keyway, deep and dark. Iron wards jut into it at odd places.', sequence: seq };
    }
    case 'levers':
      return { kind, mode, clue: 'Five levers stacked behind the keyhole, each with its own gate. A detector lever waits to catch any that rise too far.', sequence: Array.from({ length: 5 }, () => 1 + pick(5)) };
    case 'riddle': {
      const r = RIDDLES[pick(RIDDLES.length)]!;
      return { kind, mode, clue: r.clue, answer: r.answer };
    }
    case 'tiles': {
      const { tiles, solution } = scrambleTiles(14, rnd);
      return { kind, mode, clue: 'A stone seal, cut into tiles and slid out of true. Set the carving whole and the door will know you.', tiles, sequence: solution };
    }
  }
}

/** Reads a puzzle from untrusted JSON, or undefined if there isn't a usable one. */
export function readPuzzle(raw: unknown): Puzzle | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const kind = PUZZLE_KINDS.find((k) => k.id === r.kind)?.id;
  if (!kind) return undefined;
  const mode = PUZZLE_MODES.find((m) => m.id === r.mode)?.id ?? 'and';
  const p: Puzzle = { kind, mode, clue: typeof r.clue === 'string' ? r.clue.slice(0, 1000) : '' };
  if (Array.isArray(r.sequence)) p.sequence = r.sequence.slice(0, 12).map((n) => Math.trunc(Number(n)) || 0);
  if (typeof r.answer === 'string') p.answer = r.answer.slice(0, 80);
  if (Array.isArray(r.sockets)) p.sockets = r.sockets.slice(0, 6).map((e) => String(e).toLowerCase());
  if (Array.isArray(r.tiles)) p.tiles = r.tiles.slice(0, 9).map((n) => Math.trunc(Number(n)) || 0);
  if (kind === 'tiles' && Array.isArray(r.sequence)) p.sequence = r.sequence.slice(0, 300).map((n) => Math.trunc(Number(n)) || 0);
  return p;
}
