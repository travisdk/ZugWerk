import type { Color } from './types';

/** How well a study chapter fits the colour the user wants to play. */
export type ChapterFit = 'match' | 'neutral' | 'other';

export function chapterFit(orientation: Color | null | undefined, wanted: Color): ChapterFit {
  if (!orientation) return 'neutral';
  return orientation === wanted ? 'match' : 'other';
}

const RANK: Record<ChapterFit, number> = { match: 0, neutral: 1, other: 2 };

/** Chapters for the chosen colour first, then ones that do not say, then the other colour; otherwise the order is kept. */
export function orderChaptersByColor<T extends { orientation: Color | null }>(chapters: readonly T[], wanted: Color): T[] {
  return chapters
    .map((c, i) => ({ c, i, r: RANK[chapterFit(c.orientation, wanted)] }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.c);
}

export const otherColor = (c: Color): Color => (c === 'white' ? 'black' : 'white');
export const isColor = (v: unknown): v is Color => v === 'white' || v === 'black';

export type SideWhy = { kind: 'orientation' } | { kind: 'opening'; name: string } | { kind: 'none' };
export interface SideSuggestion {
  /** The side the app suggests; absent when there is nothing to base a suggestion on. */
  color?: Color;
  why: SideWhy;
}

/** "You are learning to meet this opening as white": when the chosen side is not the one that usually plays it. */
export const meetsOpening = (suggested: Color | undefined, chosen: Color): boolean => suggested !== undefined && suggested !== chosen;

/** The side to show a board from: the saved side, or the other one while the board is flipped (nothing is saved). */
export const viewOrientation = (saved: Color, flipped: boolean): Color => (flipped ? otherColor(saved) : saved);
