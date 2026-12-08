/**
 * Learn mode as a small state machine: the opponent's moves are played by the app, the user plays their own.
 * A line is gone through in rounds: the first with an arrow showing the move, the last from memory. A move is
 * only "learned" once a round without the arrow has been played right through by the user. Nothing here touches
 * the repetition schedule: Learn is a walk-through, not a test.
 */

/** Pause before the app plays the opponent's move, so the user can follow along (milliseconds). */
export const LEARN_AUTO_MS = 700;
/** Pause at the end of a round before the next one starts. */
export const LEARN_ROUND_PAUSE_MS = 1300;
export const LEARN_PASSES_DEFAULT = 2;

export interface FlowMove {
  san: string;
  isUser: boolean;
}

export type Pending = 'opponent' | 'user' | 'end';

export interface FlowState {
  /** Moves of the line played so far. */
  step: number;
  /** Where a round starts: earlier moves are a shared beginning that was already gone through. */
  from: number;
  /** Which round, from 1. */
  pass: number;
  /** How many rounds a line takes (1 or 2). */
  passes: number;
  status: 'playing' | 'roundEnd' | 'done';
  /** How a finished round ended: on to the next, the same again (it needed help), or the line is learned. */
  outcome?: 'next' | 'repeat' | 'learned';
  /** The arrow was brought up for the pending move because the user missed it. */
  hinted: boolean;
  /** No help was needed in this round (no miss, no "Show move"). */
  clean: boolean;
}

export const normalisePasses = (n: unknown): 1 | 2 => (n === 1 ? 1 : 2);

export function startLine(moves: readonly FlowMove[], opts: { from?: number; passes?: number } = {}): FlowState {
  const from = Math.max(0, Math.min(opts.from ?? 0, moves.length));
  return settle(moves, { step: from, from, pass: 1, passes: normalisePasses(opts.passes ?? LEARN_PASSES_DEFAULT), status: 'playing', hinted: false, clean: true });
}

export function pending(moves: readonly FlowMove[], s: FlowState): Pending {
  if (s.step >= moves.length) return 'end';
  return moves[s.step]!.isUser ? 'user' : 'opponent';
}

/** Is the arrow showing the move the user has to play? Always in the first round, later only after a miss. */
export const arrowVisible = (s: FlowState): boolean => s.pass === 1 || s.hinted;

/** A round that reaches the end of the line is over: say how it went. */
function settle(moves: readonly FlowMove[], s: FlowState): FlowState {
  if (s.status !== 'playing' || s.step < moves.length) return s;
  if (s.pass < s.passes) return { ...s, status: 'roundEnd', outcome: 'next' };
  if (s.clean) return { ...s, status: 'done', outcome: 'learned' };
  return { ...s, status: 'roundEnd', outcome: 'repeat' };
}

/** The app plays the opponent's move. */
export function autoStep(moves: readonly FlowMove[], s: FlowState): FlowState {
  if (s.status !== 'playing' || pending(moves, s) !== 'opponent') return s;
  return settle(moves, { ...s, step: s.step + 1 });
}

export type Attempt = { state: FlowState; result: 'correct' | 'wrong' | 'ignored' };

/** The user played a move (as SAN). A wrong move changes nothing, except that after the first round it brings the arrow up. */
export function attempt(moves: readonly FlowMove[], s: FlowState, san: string): Attempt {
  if (s.status !== 'playing' || pending(moves, s) !== 'user') return { state: s, result: 'ignored' };
  if (moves[s.step]!.san === san) return { state: settle(moves, { ...s, step: s.step + 1, hinted: false }), result: 'correct' };
  return { state: s.pass === 1 ? s : { ...s, hinted: true, clean: false }, result: 'wrong' };
}

/** "Show move": the app plays the user's move. The round then no longer counts as played from memory. */
export function show(moves: readonly FlowMove[], s: FlowState): FlowState {
  if (s.status !== 'playing' || pending(moves, s) !== 'user') return s;
  return settle(moves, { ...s, step: s.step + 1, hinted: false, clean: false });
}

/** Back: take the user's last move back (and what the opponent played in between) to see the position again. */
export function back(moves: readonly FlowMove[], s: FlowState): FlowState {
  if (s.status === 'done') return s;
  let i = Math.min(s.step, moves.length) - 1;
  while (i >= s.from && !moves[i]!.isUser) i--;
  const step = i >= s.from ? i : s.from;
  if (step === s.step && s.status === 'playing') return s;
  return { ...s, status: 'playing', outcome: undefined, step, hinted: false };
}

/** After a pause at the end of a round: start the next round (or the same one again). */
export function nextRound(moves: readonly FlowMove[], s: FlowState): FlowState {
  if (s.status !== 'roundEnd') return s;
  return settle(moves, { ...s, status: 'playing', outcome: undefined, step: s.from, pass: s.outcome === 'next' ? s.pass + 1 : s.pass, hinted: false, clean: true });
}

/** Moves that are marked as learned when the line is done: the user's own. */
export const isLearned = (s: FlowState) => s.status === 'done' && s.outcome === 'learned';
