import type { MoveNodeData, OpeningTree } from './types';

export interface MoveGroup {
  /** The position both moves are played from (board, side to move, castling and en passant). */
  key: string;
  /** The user's moves in that position, in study order. */
  nodes: MoveNodeData[];
}

const positionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

/** Positions where the user has more than one move, in the order they first appear. */
export function moveGroups(tree: OpeningTree): MoveGroup[] {
  const byKey = new Map<string, MoveNodeData[]>();
  for (const n of tree.nodes) {
    if (!n.isUserMove || n.parent === null) continue;
    const k = positionKey(n.fenBefore);
    byKey.set(k, [...(byKey.get(k) ?? []), n]);
  }
  return [...byKey.entries()]
    .filter(([, nodes]) => nodes.length > 1)
    .map(([key, nodes]) => ({ key, nodes }))
    .sort((a, b) => a.nodes[0]!.id - b.nodes[0]!.id);
}

/** Groups where the user has not yet answered which move is the main one. */
export function undecidedGroups(tree: OpeningTree): MoveGroup[] {
  return moveGroups(tree).filter((g) => g.nodes.some((n) => n.decided === false));
}
