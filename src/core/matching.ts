import type { Catalog } from './catalog';
import { recognize, suggestColor } from './catalog';
import type { SideSuggestion } from './colors';
import { searchCatalog } from './search';
import type { ChapterMeta, CatalogOpening, OpeningTree } from './types';
import { normalizeText } from './text';

export interface ChapterMatch {
  opening?: CatalogOpening;
  via: 'tags' | 'moves' | 'none';
}

/** Resolve the Opening/ECO tags of a chapter to a catalog opening. */
export function matchByTags(catalog: Catalog, meta: Pick<ChapterMeta, 'eco' | 'opening'>): CatalogOpening | undefined {
  const name = meta.opening?.trim();
  if (name) {
    const norm = normalizeText(name);
    const exact = catalog.openings.filter((o) => normalizeText(o.name) === norm);
    if (exact.length) {
      // several lines can share a name; prefer the one in the tagged ECO, then the shortest
      const byEco = meta.eco ? exact.filter((o) => o.eco === meta.eco) : [];
      const pool = byEco.length ? byEco : exact;
      return pool.reduce((a, b) => (b.moves.length < a.moves.length ? b : a));
    }
    // Free-text tag: accept a very close name only
    const hit = searchCatalog(catalog, name, 1)[0];
    if (hit && normalizeText(hit.group.title) === norm) return hit.group.opening;
  }
  return undefined;
}

/**
 * Match by moves: walk the main line of the tree and take the deepest catalog opening
 * whose final position occurs on the way.
 */
export function matchByMoves(catalog: Catalog, tree: OpeningTree, maxPly = 40): CatalogOpening | undefined {
  let best: CatalogOpening | undefined;
  let id = 0;
  // Follow the main line.
  for (let i = 0; i < maxPly; i++) {
    const child = tree.nodes[id]!.children[0];
    if (child === undefined) break;
    id = child;
    const o = recognize(catalog, tree.nodes[id]!.fen);
    if (o) best = o;
  }
  return best;
}

export function matchChapter(catalog: Catalog, meta: ChapterMeta, tree: OpeningTree | undefined): ChapterMatch {
  const byTags = matchByTags(catalog, meta);
  if (byTags) return { opening: byTags, via: 'tags' };
  if (tree) {
    const byMoves = matchByMoves(catalog, tree);
    if (byMoves) return { opening: byMoves, via: 'moves' };
  }
  return { via: 'none' };
}

/**
 * Which side to suggest when importing: the side a study is written for, else the side that usually plays the
 * recognised opening ("Englund Gambit is played by Black"). With nothing to go on there is no suggestion at all.
 */
export function suggestChapterSide(meta: ChapterMeta, opening?: CatalogOpening): SideSuggestion {
  if (meta.orientation) return { color: meta.orientation, why: { kind: 'orientation' } };
  if (opening) return { color: suggestColor(opening), why: { kind: 'opening', name: opening.family } };
  return { why: { kind: 'none' } };
}
