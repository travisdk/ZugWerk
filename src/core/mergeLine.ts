import { playUci } from './engine';
import type { MoveNodeData, OpeningTree } from './types';
import { turnOf } from './chessutil';

/**
 * Put a line (UCI moves from the tree's start position, or from `from`) into a repertoire tree: moves that are
 * already there are followed, the rest become new nodes. Returns only the new nodes (ids continue the tree's
 * numbering, parents exist already or come earlier in the list) and the node where the line ends.
 */
export function mergeLine(tree: OpeningTree, ucis: readonly string[], from = 0): { added: MoveNodeData[]; end: number } | undefined {
  const added: MoveNodeData[] = [];
  let cur = from;
  const base = tree.nodes.map((n) => ({ ...n, children: [...n.children] })); // the caller's tree is not changed
  const get = (id: number) => base[id] ?? added[id - base.length]!;
  for (const u of ucis) {
    const node = get(cur);
    const same = node.children.map(get).find((c) => c.uci === u);
    if (same) {
      cur = same.id;
      continue;
    }
    const p = playUci(node.fen, u);
    if (!p) return undefined;
    const id = tree.nodes.length + added.length;
    added.push({
      id,
      parent: cur,
      ply: node.ply + 1,
      san: p.san,
      uci: p.uci,
      fen: p.fen,
      fenBefore: node.fen,
      comment: '',
      shapes: [],
      isUserMove: turnOf(node.fen) === tree.color,
      children: [],
      source: 'user',
    });
    node.children.push(id);
    cur = id;
  }
  return { added, end: cur };
}
