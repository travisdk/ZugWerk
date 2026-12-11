/**
 * Explanations for Learn: a short "why" under the board, and the idea of a line before it is played. The sources are
 * the comments of imported Studies and the Wikibooks text for a position. Nothing is made up: no source, no text.
 */
import type { MoveNodeData, OpeningTree } from './types';
import { lookupWiki } from './wikibooks';
import type { WikiIndex } from './wikibooks';

export interface Explanation {
  text: string;
  /** Where the text comes from: a Study comment, or Wikibooks (which is credited in the UI). */
  source: 'study' | 'wikibooks';
}

/** Why a move is played: the Study's comment on it, else the Wikibooks text for the position it leads to. */
export function whyForMove(node: Pick<MoveNodeData, 'comment' | 'fen'>, wiki: WikiIndex): Explanation | undefined {
  const comment = node.comment.trim();
  if (comment) return { text: comment, source: 'study' };
  const text = lookupWiki(wiki, node.fen)?.text.trim();
  return text ? { text, source: 'wikibooks' } : undefined;
}

/** The idea of a line: the first explanation among its moves, read in order. Undefined when none of them has one. */
export function introForLine(tree: OpeningTree, nodeIds: readonly number[], wiki: WikiIndex): Explanation | undefined {
  for (const id of nodeIds) {
    const e = whyForMove(tree.nodes[id]!, wiki);
    if (e) return e;
  }
  return undefined;
}
