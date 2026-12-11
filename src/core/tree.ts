import type { MoveNodeData, OpeningTree } from './types';

export function pathTo(tree: OpeningTree, id: number): number[] {
  const path: number[] = [];
  for (let cur: number | null = id; cur !== null; cur = tree.nodes[cur]!.parent) {
    if (cur !== 0) path.push(cur);
  }
  return path.reverse();
}

export function leaves(tree: OpeningTree): number[] {
  const out: number[] = [];
  const walk = (id: number) => {
    const n = tree.nodes[id]!;
    if (n.children.length === 0) {
      if (id !== 0) out.push(id);
      return;
    }
    n.children.forEach(walk);
  };
  walk(0);
  return out;
}

export function userMoves(tree: OpeningTree): MoveNodeData[] {
  return tree.nodes.filter((n) => n.isUserMove);
}

export interface Line {
  /** Node ids from the first move to the leaf. */
  nodes: number[];
  /** Index in `nodes` where this line first differs from the previous line. */
  newFrom: number;
}

/** All root-to-leaf lines in depth-first order, with the point where each one diverges. */
/**
 * The lines of a tree, one per leaf. With `trainable` given, a line is left out when one of its moves is not in the
 * set (a move set aside, and everything below it). `newFrom` is counted against the lines before it that were kept.
 */
export function buildLines(tree: OpeningTree, trainable?: ReadonlySet<number>): Line[] {
  const lines: Line[] = [];
  let prev: number[] = [];
  for (const leaf of leaves(tree)) {
    const nodes = pathTo(tree, leaf);
    if (trainable && !nodes.every((id) => trainable.has(id))) continue;
    let i = 0;
    while (i < nodes.length && i < prev.length && nodes[i] === prev[i]) i++;
    lines.push({ nodes, newFrom: Math.min(i, nodes.length - 1) });
    prev = nodes;
  }
  return lines;
}

/** FENs along a path, starting with the tree's start position. */
export function fensAlong(tree: OpeningTree, ids: number[]): string[] {
  return [tree.startFen, ...ids.map((i) => tree.nodes[i]!.fen)];
}
