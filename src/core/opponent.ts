import type { ExplorerMove } from './lichess';

/** Below this many games in a position, the opponent is on its own and the engine takes over. */
export const HUMAN_MIN_POSITION_GAMES = 30;
/** A move played in less than this share of the games is not chosen (rare oddities). */
export const HUMAN_MIN_MOVE_SHARE = 0.03;
/** The opponent accepts a draw offer only from this move on (plies), and only when the position is level. */
export const DRAW_MIN_PLY = 60;
export const DRAW_MAX_CP = 25;
/** How many plies deep "human opening" moves are used at most. */
export const HUMAN_MAX_PLY = 24;

/**
 * A move chosen as players around the level choose it: by how often it is played, with chance. Undefined when
 * there is too little data (then the engine plays).
 */
export function humanOpeningMove(moves: readonly ExplorerMove[], rng: () => number = Math.random): ExplorerMove | undefined {
  const total = moves.reduce((a, m) => a + m.total, 0);
  if (total < HUMAN_MIN_POSITION_GAMES) return undefined;
  const usable = moves.filter((m) => m.total / total >= HUMAN_MIN_MOVE_SHARE);
  if (usable.length === 0) return undefined;
  const sum = usable.reduce((a, m) => a + m.total, 0);
  let r = rng() * sum;
  for (const m of usable) {
    r -= m.total;
    if (r < 0) return m;
  }
  return usable.at(-1);
}

/** Does the opponent accept a draw offer? `engineCp` is its own evaluation (for itself), `ply` the number of moves played. */
export function acceptsDraw(engineCp: number | undefined, ply: number, mate?: number): boolean {
  if (mate !== undefined || engineCp === undefined) return false;
  return ply >= DRAW_MIN_PLY && Math.abs(engineCp) <= DRAW_MAX_CP;
}
