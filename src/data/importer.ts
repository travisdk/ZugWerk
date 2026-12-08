import type { Catalog } from '../core/catalog';
import { matchChapter, suggestChapterColor } from '../core/matching';
import { buildTree, mergeTrees } from '../core/pgn';
import type { ParsedChapter } from '../core/pgn';
import { userMoves } from '../core/tree';
import type { CatalogOpening, Color } from '../core/types';
import { studyUrl } from '../core/lichess';
import type { Repos } from './repositories';

export interface ImportCandidate {
  chapter: ParsedChapter;
  color: Color;
  include: boolean;
  matched?: CatalogOpening;
  via: 'tags' | 'moves' | 'none';
}

/** Parse chapters into import candidates with a suggested colour and catalog match. */
export function prepareCandidates(catalog: Catalog, chapters: ParsedChapter[]): ImportCandidate[] {
  return chapters.map((chapter) => {
    const tree = chapter.supported ? buildTree(chapter.game, chapter.meta.orientation ?? 'white') : undefined;
    const m = matchChapter(catalog, chapter.meta, tree);
    const playable = !!tree && tree.nodes.length > 1;
    return {
      chapter,
      color: suggestChapterColor(chapter.meta, m.opening),
      include: playable,
      matched: m.opening,
      via: m.via,
    };
  });
}

/** The user chose the colour: every chapter is learned from that side, whatever the study's orientation. */
export function forceColor(cands: ImportCandidate[], color: Color): ImportCandidate[] {
  return cands.map((c) => ({ ...c, color }));
}

export interface ImportSource {
  kind: 'study' | 'chapter' | 'pgn';
  studyId?: string;
  studyTitle?: string;
  author?: string;
  /** Display name override (single chapters default to their catalog opening name). */
  name?: string;
}

/**
 * Create user openings from chosen chapters. Chapters of the same colour are merged into one
 * opening so a whole study becomes one card on the home screen (one per colour).
 */
export async function importCandidates(
  repos: Repos,
  candidates: ImportCandidate[],
  source: ImportSource,
  now: number,
): Promise<{ ids: number[]; created: number }> {
  const picked = candidates.filter((c) => c.include);
  const ids: number[] = [];
  let created = 0;
  const colors: Color[] = ['white', 'black'];
  const bothColors = colors.every((c) => picked.some((p) => p.color === c));

  for (const color of colors) {
    const group = picked.filter((p) => p.color === color);
    if (group.length === 0) continue;
    const trees = group.map((g) => buildTree(g.chapter.game, color)).filter((t): t is NonNullable<typeof t> => !!t);
    const merged = mergeTrees(trees);
    if (!merged || merged.nodes.length < 2) continue;

    const single = picked.length === 1 ? picked[0]! : undefined;
    const chapterId = single?.chapter.meta.chapterId ?? null;
    const studyId = source.studyId ?? single?.chapter.meta.studyId ?? null;
    const kind = single && source.kind !== 'pgn' ? 'chapter' : source.kind;

    // Same chapter or study again: reuse rather than duplicate.
    const existing = await repos.openings.findBySource(kind, studyId, chapterId, color);
    if (existing) {
      ids.push(existing.id);
      continue;
    }

    let name = source.name?.trim();
    if (!name) {
      if (single) name = single.matched?.name ?? single.chapter.meta.name;
      else name = source.studyTitle ?? group[0]!.chapter.meta.studyName ?? group[0]!.chapter.meta.name;
    }
    if (!single && bothColors) name += color === 'white' ? ' · White' : ' · Black';

    const author = source.author ?? group[0]!.chapter.meta.annotator ?? null;
    const id = await repos.openings.create(
      {
        name,
        color,
        catalogOpeningId: single?.matched?.id ?? null,
        sourceKind: kind,
        sourceStudyId: studyId,
        sourceChapterId: chapterId,
        sourceUrl: studyId ? studyUrl(studyId, chapterId ?? undefined) : null,
        author,
      },
      merged,
      now,
    );
    ids.push(id);
    created++;
  }
  return { ids, created };
}

/** Moves of a line that should become practice cards. */
export function userMoveIds(tree: Parameters<typeof userMoves>[0], lineNodes: number[]): number[] {
  const set = new Set(lineNodes);
  return userMoves(tree)
    .filter((n) => set.has(n.id))
    .map((n) => n.id);
}
