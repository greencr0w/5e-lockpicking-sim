import type { Puzzle, PuzzleKind, PuzzleMode } from './types';

/**
 * Arcane lock puzzles. Pure helpers: checking an answer, what a player may see
 * (never the answer, only the parts their hints have revealed), and making a
 * random puzzle for the editor.
 */

export const PUZZLE_KINDS: { id: PuzzleKind; label: string; help: string }[] = [
  { id: 'runes', label: 'Rune sequence', help: 'Touch the glowing runes in the right order.' },
  { id: 'rings', label: 'Rotating rings', help: 'Turn the rings until their symbols line up.' },
  { id: 'riddle', label: 'Command word', help: 'Speak the answer to a riddle.' },
  { id: 'sigil', label: 'Sigil tracing', help: 'Trace the sigil without lifting the stylus. A wrong trace lashes back.' },
  { id: 'elements', label: 'Elemental keys', help: 'Set the right element in each socket.' },
];

export const PUZZLE_MODES: { id: PuzzleMode; label: string; help: string }[] = [
  { id: 'and', label: 'Check and puzzle', help: 'The check and the puzzle are both needed.' },
  { id: 'or', label: 'Check or puzzle', help: 'Either one opens it.' },
  { id: 'hints', label: 'Puzzle; checks give hints', help: 'Only the puzzle opens it. Each successful Arcana check reveals part of the answer.' },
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

/** How many hints a puzzle can give: never the whole answer. */
export function maxHints(p: Puzzle): number {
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
  };
}

/** True if the answer solves the puzzle. Answers are numbers (runes, rings, sigil), element names, or a word. */
export function checkAnswer(p: Puzzle, answer: unknown): boolean {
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
    case 'riddle':
      return { kind, mode, clue: 'The more of me you take, the more you leave behind. What am I?', answer: 'footsteps' };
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
  return p;
}
