import type { MoveNodeData, OpeningTree } from './types';

/**
 * One chosen move per position for the user's colour.
 *
 * A position is identified by its first four FEN fields, so the same position reached by a different move order
 * counts as the same position. Of the user's moves in a position exactly one is chosen (`main` not false). The
 * others are set aside: they are kept in the tree, but they are not trained, and nothing hanging below them is.
 */

/** The first four FEN fields: board, side to move, castling and en passant. Move counters are left out. */
export const positionKey = (fen: string): string => fen.split(' ').slice(0, 4).join(' ');

/** The user's move that is set aside (not the chosen one in its position). */
export const isSetAside = (n: MoveNodeData): boolean => n.isUserMove && n.parent !== null && n.main === false;

/** One distinct move the user has in a position, and the tree nodes it sits on (it can be reached twice). */
export interface ChoiceOption {
  uci: string;
  san: string;
  nodeIds: number[];
  chosen: boolean;
}

/** A position where the user has more than one distinct move. */
export interface Conflict {
  key: string;
  /** FEN of the position, from the first of the user's moves found there. */
  fen: string;
  /** The distinct moves, in the order they first appear in the tree. */
  options: ChoiceOption[];
}

/** The user's own moves (not the root, not the opponent's) grouped by position, in tree order. */
function ownMovesByKey(tree: OpeningTree): Map<string, MoveNodeData[]> {
  const byKey = new Map<string, MoveNodeData[]>();
  for (const n of tree.nodes) {
    if (!n.isUserMove || n.parent === null) continue;
    const k = positionKey(n.fenBefore);
    const list = byKey.get(k);
    if (list) list.push(n);
    else byKey.set(k, [n]);
  }
  return byKey;
}

/**
 * The move chosen in each position: the first node (lowest id) that is not set aside, else the first node
 * of that position. Used to repair trees where a position has no chosen move or several of them.
 */
export function chosenMoves(tree: OpeningTree): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, nodes] of ownMovesByKey(tree)) {
    const first = nodes.find((n) => !isSetAside(n)) ?? nodes[0]!;
    out.set(key, first.uci);
  }
  return out;
}

/** Positions where the user has more than one distinct move, in the order they first appear in the tree. */
export function findConflicts(tree: OpeningTree): Conflict[] {
  const chosen = chosenMoves(tree);
  const out: Conflict[] = [];
  for (const [key, nodes] of ownMovesByKey(tree)) {
    const options = new Map<string, ChoiceOption>();
    for (const n of nodes) {
      let o = options.get(n.uci);
      if (!o) options.set(n.uci, (o = { uci: n.uci, san: n.san, nodeIds: [], chosen: false }));
      o.nodeIds.push(n.id);
    }
    if (options.size < 2) continue;
    for (const o of options.values()) o.chosen = o.uci === chosen.get(key);
    out.push({ key, fen: nodes[0]!.fenBefore, options: [...options.values()] });
  }
  return out;
}

/** Apply a choice per position. Returns the new tree and the nodes whose role changed (to be saved). */
export function applyChoices(tree: OpeningTree, chosen: Map<string, string>): { tree: OpeningTree; changes: { idx: number; main: boolean }[] } {
  const changes: { idx: number; main: boolean }[] = [];
  const nodes = tree.nodes.map((n) => {
    if (!n.isUserMove || n.parent === null) return n;
    const uci = chosen.get(positionKey(n.fenBefore));
    if (uci === undefined) return n;
    const main = n.uci === uci;
    if ((n.main !== false) === main) return n;
    changes.push({ idx: n.id, main });
    return { ...n, main };
  });
  return { tree: { ...tree, nodes }, changes };
}

/** Choose one move in a position; the others in that position are set aside (not deleted). */
export function chooseMove(tree: OpeningTree, key: string, uci: string): { tree: OpeningTree; changes: { idx: number; main: boolean }[] } {
  return applyChoices(tree, new Map([[key, uci]]));
}

/** Make a tree obey the rule: one chosen move per position. Changes are the nodes whose role was repaired. */
export function normalizeChoices(tree: OpeningTree): { tree: OpeningTree; changes: { idx: number; main: boolean }[] } {
  return applyChoices(tree, chosenMoves(tree));
}

/**
 * The nodes that are trained: the root's moves, and every node whose path from the root holds no move that is set
 * aside. Lines hanging below a set-aside move are not in the set.
 */
export function trainableNodeIds(tree: OpeningTree): Set<number> {
  const out = new Set<number>();
  if (tree.nodes.length === 0) return out;
  const stack = [0];
  out.add(0);
  while (stack.length > 0) {
    const id = stack.pop()!;
    for (const k of tree.nodes[id]!.children) {
      const child = tree.nodes[k]!;
      if (isSetAside(child)) continue;
      out.add(k);
      stack.push(k);
    }
  }
  return out;
}
