import { Chess, normalizeMove } from 'chessops/chess';
import type { Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import type { Move } from 'chessops/types';
import type { Puzzle } from './puzzleData';
import type { Color } from './types';

export const TACTICS_START_LEVEL = 1200;
export const TACTICS_MIN_LEVEL = 600;
export const TACTICS_MAX_LEVEL = 2600;
export const TACTICS_PER_DAY_DEFAULT = 5;

/** The colour that solves the puzzle: the one NOT to move in the puzzle's FEN (the opponent moves first). */
export function solverColor(fen: string): Color {
  return fen.split(' ')[1] === 'w' ? 'black' : 'white';
}

function load(fen: string): Position {
  return Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
}

export interface PuzzleStep {
  uci: string;
  san: string;
  /** Position after the move. */
  fen: string;
}

export type PuzzleAnswer =
  /** The right move (or a mate); `reply` is the opponent's answer that the app plays next. */
  | { kind: 'correct'; played: PuzzleStep; reply?: PuzzleStep }
  /** The last move of the solution, or a checkmate: the puzzle is solved. */
  | { kind: 'solved'; played: PuzzleStep }
  | { kind: 'wrong' };

/**
 * One try at a Lichess puzzle. Moves[0] is the opponent's move, which the app plays by itself;
 * then the user and the app take turns playing the solution. Any move that checkmates is accepted.
 */
export class PuzzleRun {
  private pos: Position;
  private idx = 0;
  private mistakes = 0;
  private revealed = false;
  private done = false;

  constructor(readonly puzzle: Puzzle) {
    this.pos = load(puzzle.fen);
  }

  get fen(): string {
    return makeFen(this.pos.toSetup());
  }
  get finished(): boolean {
    return this.done;
  }
  /** True once any wrong move was tried or the solution was shown. */
  get failed(): boolean {
    return this.mistakes > 0 || this.revealed;
  }
  get color(): Color {
    return solverColor(this.puzzle.fen);
  }
  /** Moves the user still has to find, and how many they have found. */
  get total(): number {
    return Math.floor(this.puzzle.moves.length / 2);
  }
  get found(): number {
    return Math.floor(this.idx / 2);
  }

  /** Play a move (castling may come as king-two-squares or king-takes-rook); the step reports it the way the board shows it. */
  private apply(raw: Move): PuzzleStep {
    const move = normalizeMove(this.pos, raw);
    const san = makeSan(this.pos, move);
    let uci = makeUci(move);
    if ('from' in move) {
      const mover = this.pos.board.get(move.from);
      const target = this.pos.board.get(move.to);
      if (mover?.role === 'king' && target?.role === 'rook' && target.color === mover.color) {
        uci = makeUci({ from: move.from, to: (move.from & ~7) | (move.to > move.from ? 6 : 2) });
      }
    }
    this.pos.play(move);
    return { uci, san, fen: this.fen };
  }

  /** The opponent's first move; call once before the user starts. */
  start(): PuzzleStep {
    const move = parseUci(this.puzzle.moves[0]!);
    if (!move) throw new Error(`bad puzzle move in ${this.puzzle.id}`);
    this.idx = 1;
    return this.apply(move);
  }

  /** The move the user should play now (UCI), for hints and for showing the solution. */
  expected(): string | undefined {
    return this.done ? undefined : this.puzzle.moves[this.idx];
  }

  /** Showing the solution counts as a failure. */
  reveal(): string | undefined {
    this.revealed = true;
    return this.expected();
  }

  answer(uci: string): PuzzleAnswer {
    if (this.done) return { kind: 'wrong' };
    const expected = this.puzzle.moves[this.idx];
    const move = parseUci(uci);
    if (!expected || !move || !this.pos.isLegal(move)) {
      this.mistakes++;
      return { kind: 'wrong' };
    }
    // Castling may come as king-two-squares or king-takes-rook; a promotion to another piece than the
    // solution's still counts when the squares match (the board defaults to a queen).
    const expectedMove = parseUci(expected);
    const sameSquares = !!expectedMove && makeUci(normalizeMove(this.pos, move)).slice(0, 4) === makeUci(normalizeMove(this.pos, expectedMove)).slice(0, 4);
    const trial = this.pos.clone();
    trial.play(move);
    const mates = trial.isCheckmate();
    if (!sameSquares && !mates) {
      this.mistakes++;
      return { kind: 'wrong' };
    }
    const played = this.apply(sameSquares ? (parseUci(expected) ?? move) : move);
    if (mates || this.idx + 1 >= this.puzzle.moves.length) {
      this.done = true;
      this.idx = this.puzzle.moves.length;
      return { kind: 'solved', played };
    }
    const replyMove = parseUci(this.puzzle.moves[this.idx + 1]!);
    if (!replyMove) throw new Error(`bad puzzle move in ${this.puzzle.id}`);
    const reply = this.apply(replyMove);
    this.idx += 2;
    return { kind: 'correct', played, reply };
  }
}

/** Elo-style adjustment of the user's tactics level after a fresh puzzle. */
export function adjustLevel(level: number, puzzleRating: number, solved: boolean): number {
  const expected = 1 / (1 + 10 ** ((puzzleRating - level) / 400));
  const next = level + 40 * ((solved ? 1 : 0) - expected);
  return Math.max(TACTICS_MIN_LEVEL, Math.min(TACTICS_MAX_LEVEL, Math.round(next)));
}

/** The next puzzle: one of the few closest to the user's level, not seen before. */
export function pickPuzzle(pool: readonly Puzzle[], level: number, exclude: ReadonlySet<string>, rand: () => number = Math.random): Puzzle | undefined {
  const fresh = pool.filter((p) => !exclude.has(p.id));
  if (fresh.length === 0) return undefined;
  const near = [...fresh].sort((a, b) => Math.abs(a.rating - level) - Math.abs(b.rating - level) || a.id.localeCompare(b.id)).slice(0, 5);
  return near[Math.min(near.length - 1, Math.floor(rand() * near.length))];
}

/** How many tactics cards "Train now" may include today: due ones, but only a few a day. */
export function tacticsQuota(due: number, doneToday: number, perDay: number): number {
  return Math.max(0, Math.min(due, perDay - doneToday));
}
