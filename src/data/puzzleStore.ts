import manifest from './puzzles/manifest.json';
import { familySlug, unpackPuzzles } from '../core/puzzleData';
import type { Puzzle, PuzzleFile } from '../core/puzzleData';
import { isUnder } from '../core/catalog';
import { solverColor } from '../core/puzzle';
import type { Color } from '../core/types';

const files = import.meta.glob<{ default: PuzzleFile }>('./puzzles/fam-*.json');
const cache = new Map<string, Promise<Puzzle[]>>();

export const puzzleFamilies: { family: string; slug: string; count: number }[] = manifest;

export function hasPuzzles(family: string): boolean {
  return puzzleFamilies.some((f) => f.family === family);
}

/** All puzzles of an opening family, loaded on demand (one small file per family). */
export function loadFamily(family: string): Promise<Puzzle[]> {
  const slug = familySlug(family);
  let p = cache.get(slug);
  if (!p) {
    const load = files[`./puzzles/fam-${slug}.json`];
    p = load ? load().then((m) => unpackPuzzles(m.default)) : Promise.resolve([]);
    cache.set(slug, p);
  }
  return p;
}

/** Puzzles from games that went through this opening (family, variant or sub-variant) and that the colour solves. */
export async function puzzlesFor(path: readonly string[], color: Color): Promise<Puzzle[]> {
  const all = await loadFamily(path[0]!);
  return all.filter((p) => isUnder(p.opening, path) && solverColor(p.fen) === color);
}
