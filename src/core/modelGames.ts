/**
 * Model games for a line of the repertoire: the master games that followed the line the longest and went well for the
 * user's colour. Pure code: the explorer and the store are handed in, so both can be replaced in tests.
 */
import { isAuthRequired, isRateLimited } from './lichess';
import type { ExplorerQuery, ExplorerResult, MasterGameRef } from './lichess';
import { Cancelled, positionKey } from './explorer';
import { mastersQuery } from './masters';
import { fensAlong } from './tree';
import type { Color, OpeningTree } from './types';

/** How many model games are shown. */
export const MODEL_GAME_COUNT = 3;
/** A stored answer is asked for again when it is older than this (days). */
export const MODEL_GAMES_MAX_AGE_DAYS = 30;
const DAY_MS = 86_400_000;
const STANDARD_START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** A line: the positions along it (index i is the position after i half-moves) and the moves between them. */
export interface ModelLine {
  /** `fens[0]` is where the line starts; `fens.length === ucis.length + 1`. */
  fens: string[];
  ucis: string[];
}

export interface ModelGamesFound {
  state: 'found';
  /** Half-moves of the line that masters played (at least 1). */
  followedPlies: number;
  /** Half-moves in the whole line. */
  linePlies: number;
  /** Masters played the whole line. */
  whole: boolean;
  /** The last position masters reached on the line. */
  fen: string;
  /** Master games that reached it, and how they ended for the user's colour. */
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Up to three games, best first. */
  picks: MasterGameRef[];
}
/** No master has played even the first move of the line. */
export interface ModelGamesNone {
  state: 'none';
}
export type ModelGamesResult = ModelGamesFound | ModelGamesNone;
/** What a look-up gives: a result, or a calm reason why there is none right now. */
export type ModelGamesOutcome = ModelGamesResult | { state: 'login' } | { state: 'offline' } | { state: 'busy' };

/** The line made of the given tree nodes (a line from `buildLines`, so moves set aside are never in it). */
export function modelLineOf(tree: OpeningTree, nodes: number[]): ModelLine {
  return { fens: fensAlong(tree, nodes), ucis: nodes.map((id) => tree.nodes[id]!.uci) };
}

/** Stored results are keyed by the line's moves and the user's colour, so a changed line is a new look-up. */
export function modelGamesKey(line: ModelLine, color: Color): string {
  const start = line.fens[0] && positionKey(line.fens[0]) !== positionKey(STANDARD_START) ? `${positionKey(line.fens[0])}|` : '';
  return `${color}|${start}${line.ucis.join(' ')}`;
}

const averageRating = (g: MasterGameRef): number => {
  const r = [g.whiteRating, g.blackRating].filter((x): x is number => x !== undefined);
  return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0;
};

/**
 * Up to `count` games from the list: games the colour won first, then draws, then losses. Inside a group the highest
 * average rating comes first, then the newest year. The same game is never chosen twice.
 */
export function pickModelGames(games: readonly MasterGameRef[], color: Color, count = MODEL_GAME_COUNT): MasterGameRef[] {
  const group = (g: MasterGameRef) => (g.winner === color ? 0 : g.winner === null ? 1 : 2);
  const seen = new Set<string>();
  const unique = games.filter((g) => !seen.has(g.id) && !!seen.add(g.id));
  return unique
    .map((g, i) => ({ g, i }))
    .sort((a, b) => group(a.g) - group(b.g) || averageRating(b.g) - averageRating(a.g) || (b.g.year ?? 0) - (a.g.year ?? 0) || a.i - b.i)
    .slice(0, count)
    .map((x) => x.g);
}

export type ExplorerFn = (q: ExplorerQuery) => Promise<ExplorerResult>;

/**
 * Find the deepest position of the line that masters have played: start at the end of the line and go back one
 * half-move at a time until the explorer has a game. A position is asked about only once.
 */
export async function findModelGames(line: ModelLine, color: Color, explorer: ExplorerFn): Promise<ModelGamesOutcome> {
  const asked = new Map<string, ExplorerResult>();
  const ask = async (fen: string) => {
    const key = positionKey(fen);
    let r = asked.get(key);
    if (!r) asked.set(key, (r = await explorer(mastersQuery(fen))));
    return r;
  };
  try {
    for (let ply = line.ucis.length; ply >= 1; ply--) {
      const fen = line.fens[ply]!;
      const r = await ask(fen);
      if (r.total === 0 && r.topGames.length === 0) continue;
      const wins = color === 'white' ? r.white : r.black;
      const losses = color === 'white' ? r.black : r.white;
      return {
        state: 'found',
        followedPlies: ply,
        linePlies: line.ucis.length,
        whole: ply === line.ucis.length,
        fen,
        games: r.total,
        wins,
        draws: r.draws,
        losses,
        picks: pickModelGames(r.topGames, color),
      };
    }
    return { state: 'none' };
  } catch (e) {
    if (e instanceof Cancelled) throw e;
    if (isAuthRequired(e)) return { state: 'login' };
    if (isRateLimited(e)) return { state: 'busy' };
    return { state: 'offline' };
  }
}

export interface ModelGamesStore {
  get(key: string): Promise<{ result: ModelGamesResult; fetchedAt: number } | undefined>;
  put(key: string, color: Color, result: ModelGamesResult, now: number): Promise<void>;
}

export interface LoadModelGamesOptions {
  explorer: ExplorerFn;
  store: ModelGamesStore;
  now?: () => number;
  /** "Find new model games": ask again even when a fresh stored result exists. */
  force?: boolean;
}

/**
 * The model games of a line: from the store when there is a result younger than 30 days, otherwise from the explorer
 * (and then stored). A failed look-up (no login, no network, busy) is never stored.
 */
export async function loadModelGames(line: ModelLine, color: Color, o: LoadModelGamesOptions): Promise<ModelGamesOutcome & { fetchedAt?: number }> {
  const now = o.now ?? Date.now;
  const key = modelGamesKey(line, color);
  if (!o.force) {
    const hit = await o.store.get(key);
    if (hit && now() - hit.fetchedAt < MODEL_GAMES_MAX_AGE_DAYS * DAY_MS) return { ...hit.result, fetchedAt: hit.fetchedAt };
  }
  const outcome = await findModelGames(line, color, o.explorer);
  if (outcome.state !== 'found' && outcome.state !== 'none') return outcome;
  const at = now();
  await o.store.put(key, color, outcome, at);
  return { ...outcome, fetchedAt: at };
}
