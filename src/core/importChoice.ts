/**
 * Where an import belongs: lines for the repertoire, or games for the game collection. A PGN with many games is a
 * collection, not lines to learn. Pure code; the screens ask these questions.
 */
import { pgnGames } from './libraryImport';

export type ImportKind = 'repertoire' | 'collection';

/** A PGN with more games than this looks like a collection of games, not lines for a repertoire. */
export const COLLECTION_GAME_LIMIT = 50;

/** True when a file with this many games looks like a game collection (more than the limit; the limit itself is still lines). */
export const looksLikeCollection = (games: number): boolean => games > COLLECTION_GAME_LIMIT;

/**
 * Count the games in a PGN given in parts, and stop as soon as the answer is clear: reading stops at the first game over
 * the limit, so a very large file is never read to the end just to be counted.
 */
export async function countGamesUpTo(source: AsyncIterable<string> | string, limit = COLLECTION_GAME_LIMIT): Promise<number> {
  let n = 0;
  for await (const _ of pgnGames(source)) {
    void _;
    if (++n > limit) return n;
  }
  return n;
}

/** Does this PGN look like a collection of games? Reads no more than it needs. */
export async function isCollection(source: AsyncIterable<string> | string, limit = COLLECTION_GAME_LIMIT): Promise<boolean> {
  return looksLikeCollection(await countGamesUpTo(source, limit));
}

export type GamesTab = 'mine' | 'starred' | 'collection';
export const GAMES_TABS: readonly GamesTab[] = ['mine', 'starred', 'collection'];
export const DEFAULT_GAMES_TAB: GamesTab = 'mine';

/** The remembered tab of the Games screen; anything unknown (an old or broken value) gives the first tab. */
export const parseGamesTab = (value: unknown): GamesTab => (GAMES_TABS.includes(value as GamesTab) ? (value as GamesTab) : DEFAULT_GAMES_TAB);

/** The tab to open: the one asked for, else the one the user chose last. */
export const tabToOpen = (asked: GamesTab | undefined, remembered: unknown): GamesTab => asked ?? parseGamesTab(remembered);
