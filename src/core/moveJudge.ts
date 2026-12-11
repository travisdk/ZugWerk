import type { Engine } from './engine';
import { isSetAsideMove, sameMove } from './drill';
import { explainMove } from './whyBad';
import type { OpeningTree } from './types';

/**
 * How a move the user plays in a question is judged:
 * - `chosen`: the move asked for (right; graded).
 * - `set-aside`: another of the user's moves in this position that is set aside (gentle; the engine is not asked).
 * - `fine`: not the chosen move, but the engine says it costs next to nothing (gentle).
 * - `miss`: anything else (a hard miss, graded in FSRS). An engine that cannot judge also gives a miss.
 */
export type MoveVerdict = 'chosen' | 'set-aside' | 'fine' | 'miss';

/** Only `miss` is a hard miss; `set-aside` and `fine` are answered gently and nothing is graded. */
export const isGentle = (v: MoveVerdict): boolean => v === 'set-aside' || v === 'fine';

export async function judgeMove(engine: Engine, tree: OpeningTree, nodeId: number, played: { san: string; uci: string }): Promise<MoveVerdict> {
  const node = tree.nodes[nodeId]!;
  if (sameMove(played.san, node.san)) return 'chosen';
  if (isSetAsideMove(tree, nodeId, played.san)) return 'set-aside';
  const why = await explainMove(engine, node.fenBefore, played.uci, node.uci).catch(() => undefined);
  return why?.verdict === 'fine' ? 'fine' : 'miss';
}
