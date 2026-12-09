import type { AnalyseOptions, EngineLine } from './engine';
import { scoreValue } from './engine';

/**
 * How strong the opponent plays, in one table.
 *
 * Stockfish limits itself well from about 1320 Elo (UCI_LimitStrength + UCI_Elo, checked to exist in the
 * bundled lite build). Below that its own limiter does not reach, so those levels combine a shallow search, a
 * small cap on positions searched, the engine's Skill Level, and a controlled random pick among its best few
 * lines: the pick is limited to moves that are at most `windowCp` worse than the best, and favours the better
 * ones, so a weak level makes human-looking slips, not absurd moves.
 */
export interface LevelParams {
  elo: number;
  /** Which description the level gets in the setup screen. */
  group: 'beginner' | 'club' | 'strong' | 'master';
  /** Stockfish's own limiter (UCI_Elo); set from 1320 up. */
  limitElo?: number;
  /** Skill Level 0..20 for the levels below the limiter's range. */
  skill?: number;
  depth: number;
  /** Cap on positions searched, so a weak level is also cheap. */
  nodes?: number;
  /** How many best lines to look at (the pick is made among them). */
  multipv: number;
  /** Moves worse than the best by more than this (centipawns) are never picked. */
  windowCp?: number;
  /** Larger: more willing to pick a worse move inside the window. */
  temperatureCp?: number;
  /** Thinking time in the position, milliseconds [min, max], so a move is never instant at low levels. */
  thinkMs: [number, number];
}

export const LEVELS: readonly LevelParams[] = [
  { elo: 400, group: 'beginner', skill: 0, depth: 1, nodes: 200, multipv: 6, windowCp: 400, temperatureCp: 160, thinkMs: [900, 2200] },
  { elo: 600, group: 'beginner', skill: 2, depth: 2, nodes: 400, multipv: 5, windowCp: 320, temperatureCp: 120, thinkMs: [800, 2000] },
  { elo: 800, group: 'beginner', skill: 4, depth: 3, nodes: 800, multipv: 5, windowCp: 260, temperatureCp: 90, thinkMs: [700, 1800] },
  { elo: 1000, group: 'club', skill: 7, depth: 4, nodes: 1500, multipv: 4, windowCp: 200, temperatureCp: 65, thinkMs: [600, 1600] },
  { elo: 1200, group: 'club', skill: 10, depth: 6, nodes: 4000, multipv: 4, windowCp: 150, temperatureCp: 45, thinkMs: [600, 1500] },
  { elo: 1400, group: 'club', limitElo: 1400, depth: 8, nodes: 20000, multipv: 1, thinkMs: [500, 1300] },
  { elo: 1600, group: 'strong', limitElo: 1600, depth: 9, nodes: 40000, multipv: 1, thinkMs: [500, 1200] },
  { elo: 1800, group: 'strong', limitElo: 1800, depth: 10, nodes: 80000, multipv: 1, thinkMs: [400, 1100] },
  { elo: 2000, group: 'strong', limitElo: 2000, depth: 11, multipv: 1, thinkMs: [400, 1000] },
  { elo: 2200, group: 'master', limitElo: 2200, depth: 12, multipv: 1, thinkMs: [300, 900] },
  { elo: 2500, group: 'master', limitElo: 2500, depth: 13, multipv: 1, thinkMs: [300, 800] },
  { elo: 3000, group: 'master', depth: 14, multipv: 1, thinkMs: [300, 700] },
];

export const DEFAULT_LEVEL = 1000;

/** The table row for a level (the nearest one when the number is not in the table). */
export function levelParams(elo: number): LevelParams {
  return LEVELS.reduce((best, l) => (Math.abs(l.elo - elo) < Math.abs(best.elo - elo) ? l : best));
}

/** What to send to the engine to get this level's candidate moves in a position. */
export function searchOptions(level: LevelParams): AnalyseOptions {
  return {
    depth: level.depth,
    nodes: level.nodes,
    multipv: level.multipv,
    strength: level.limitElo !== undefined ? { limitElo: level.limitElo } : level.skill !== undefined ? { skill: level.skill } : undefined,
  };
}

/**
 * Pick the move to play from the engine's best lines. With no window (the stronger levels) it is simply the
 * best. Otherwise a weighted random choice among the lines inside the window, favouring the better ones.
 * `rng` returns a number in [0, 1).
 */
export function pickMove(lines: readonly EngineLine[], level: LevelParams, rng: () => number = Math.random): EngineLine | undefined {
  if (lines.length === 0) return undefined;
  const best = lines[0]!;
  if (level.windowCp === undefined || lines.length === 1) return best;
  const top = scoreValue(best.score);
  // a forced mate for the engine is always played: even a beginner sees a mate in one
  if (best.score.mate !== undefined && best.score.mate > 0 && best.score.mate <= 1) return best;
  const inside = lines.filter((l) => top - scoreValue(l.score) <= level.windowCp!);
  const temp = level.temperatureCp ?? 60;
  const weights = inside.map((l) => Math.exp(-(top - scoreValue(l.score)) / temp));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < inside.length; i++) {
    r -= weights[i]!;
    if (r < 0) return inside[i];
  }
  return inside.at(-1);
}

/** A natural pause before the move is shown: somewhere in the level's range, less when the clock is short. */
export function thinkDelay(level: LevelParams, rng: () => number = Math.random, clockMs?: number): number {
  const [lo, hi] = level.thinkMs;
  const d = lo + rng() * (hi - lo);
  return clockMs !== undefined ? Math.min(d, Math.max(100, clockMs / 25)) : d;
}

/** Lichess rating groups that match a level, for choosing "human" opening moves. */
export function ratingGroupsFor(elo: number): number[] {
  const groups = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];
  if (elo < 1000) return [0]; // Lichess's lowest group is everything under 1000
  const below = groups.filter((g) => g <= elo);
  const g = below.at(-1)!;
  const next = groups[groups.indexOf(g) + 1];
  return next !== undefined && elo >= g + 100 ? [g, next] : [g];
}
