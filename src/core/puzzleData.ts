import { normalizeText } from './text';

/** One puzzle as stored in src/data/puzzles/fam-*.json (compact tuple). */
export type PuzzleTuple = [
  id: string,
  /** Position before the opponent's first move. */
  fen: string,
  /** Space-separated UCI moves: the opponent's move first, then the solution. */
  moves: string,
  rating: number,
  /** Game URL without "https://lichess.org/". */
  game: string,
  /** Index into the file's `groups`. */
  group: number,
];

export interface PuzzleFile {
  family: string;
  /** Opening paths (family, variant, sub-variant) the puzzles belong to. */
  groups: string[][];
  puzzles: PuzzleTuple[];
}

export interface Puzzle {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  gameUrl: string;
  /** Opening path this puzzle's game went through. */
  opening: string[];
}

export function familySlug(family: string): string {
  return normalizeText(family).replace(/ /g, '-');
}

export function unpackPuzzles(file: PuzzleFile): Puzzle[] {
  return file.puzzles.map(([id, fen, moves, rating, game, group]) => ({
    id,
    fen,
    moves: moves.split(' '),
    rating,
    gameUrl: `https://lichess.org/${game}`,
    opening: file.groups[group] ?? [file.family],
  }));
}

export const PUZZLE_LICHESS_URL = (id: string) => `https://lichess.org/training/${id}`;
