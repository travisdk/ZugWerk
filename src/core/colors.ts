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
