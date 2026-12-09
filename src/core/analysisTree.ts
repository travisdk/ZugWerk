import { makeFen, parseFen } from 'chessops/fen';
import { Chess } from 'chessops/chess';
import { ChildNode, Node, defaultGame, makePgn, parsePgn, startingPosition } from 'chessops/pgn';
import type { PgnNodeData } from 'chessops/pgn';
import { playBoardMove, START_FEN } from './chessutil';
import { buildTree } from './pgn';
import { playUci } from './engine';

/** A position the user has set up or played to, with the moves tried from it. The first child is the main line. */
export interface ANode {
  id: number;
  parent: number | null;
  san: string;
  uci: string;
  /** Position after the move. */
  fen: string;
  children: number[];
}

export interface AnalysisTree {
  startFen: string;
  nodes: ANode[];
  /** Headers kept from a PGN that was pasted (names, event) so that copying gives them back. */
  headers?: Record<string, string>;
}

export function newTree(startFen: string = START_FEN): AnalysisTree {
  return { startFen, nodes: [{ id: 0, parent: null, san: '', uci: '', fen: startFen, children: [] }] };
}

/** Check a FEN typed or pasted by the user: a standard position that can be played from. */
export function validateFen(text: string): { ok: true; fen: string } | { ok: false; reason: 'empty' | 'syntax' | 'illegal' } {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  if (!trimmed) return { ok: false, reason: 'empty' };
  // a position with only the first fields is fine: fill in the rest
  const parts = trimmed.split(' ');
  const full = parts.length < 6 ? [...parts, ...['w', '-', '-', '0', '1'].slice(parts.length - 1)].join(' ') : trimmed;
  const setup = parseFen(parts.length === 1 ? `${trimmed} w - - 0 1` : full);
  if (setup.isErr) return { ok: false, reason: 'syntax' };
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) return { ok: false, reason: 'illegal' };
  return { ok: true, fen: makeFen(pos.value.toSetup()) };
}

export function pathTo(tree: AnalysisTree, id: number): number[] {
  const out: number[] = [];
  for (let cur: number | null = id; cur !== null && cur !== 0; cur = tree.nodes[cur]!.parent) out.push(cur);
  return out.reverse();
}

/** The main line from a node to its end (the node itself first). */
export function mainLineFrom(tree: AnalysisTree, id: number): number[] {
  const out = [id];
  for (let cur = tree.nodes[id]!; cur.children.length; cur = tree.nodes[cur.children[0]!]!) out.push(cur.children[0]!);
  return out;
}

/** Play a move from a node. A move that is already there is reused, so clicking along a line makes no copies. */
export function addMove(tree: AnalysisTree, from: number, uci: string): { tree: AnalysisTree; id: number } | undefined {
  const parent = tree.nodes[from];
  if (!parent) return undefined;
  const same = parent.children.find((c) => tree.nodes[c]!.uci === uci);
  if (same !== undefined) return { tree, id: same };
  const played = playUci(parent.fen, uci);
  if (!played) return undefined;
  const id = tree.nodes.length;
  const nodes = tree.nodes.map((n) => (n.id === from ? { ...n, children: [...n.children, id] } : n));
  nodes.push({ id, parent: from, san: played.san, uci: played.uci, fen: played.fen, children: [] });
  return { tree: { ...tree, nodes }, id };
}

/** A move made on the board (squares), from a node. */
export function addBoardMove(tree: AnalysisTree, from: number, orig: string, dest: string): { tree: AnalysisTree; id: number } | undefined {
  const m = playBoardMove(tree.nodes[from]!.fen, orig, dest);
  return m ? addMove(tree, from, m.uci) : undefined;
}

/** Play several moves in a row (SAN or UCI) from a node; stops at the first one that is not legal. */
export function addLine(tree: AnalysisTree, from: number, ucis: string[]): { tree: AnalysisTree; id: number } {
  let cur = { tree, id: from };
  for (const u of ucis) {
    const next = addMove(cur.tree, cur.id, u);
    if (!next) break;
    cur = next;
  }
  return cur;
}

const subtree = (tree: AnalysisTree, id: number): number[] => [id, ...tree.nodes[id]!.children.flatMap((c) => subtree(tree, c))];

/** Remove a move and everything that followed it. Returns the node to stand on afterwards (the parent). */
export function deleteNode(tree: AnalysisTree, id: number): { tree: AnalysisTree; id: number } {
  const node = tree.nodes[id];
  if (!node || node.parent === null) return { tree, id: 0 };
  const drop = new Set(subtree(tree, id));
  // renumber so ids stay equal to indexes
  const map = new Map<number, number>();
  const kept = tree.nodes.filter((n) => !drop.has(n.id));
  kept.forEach((n, i) => map.set(n.id, i));
  const nodes = kept.map((n, i) => ({ ...n, id: i, parent: n.parent === null ? null : map.get(n.parent)!, children: n.children.filter((c) => !drop.has(c)).map((c) => map.get(c)!) }));
  return { tree: { ...tree, nodes }, id: map.get(node.parent)! };
}

/** Make the line through this move the main line: it becomes the first choice at every move up to here. */
export function promoteToMain(tree: AnalysisTree, id: number): AnalysisTree {
  const nodes = tree.nodes.map((n) => ({ ...n, children: [...n.children] }));
  for (let cur = id; nodes[cur]!.parent !== null; cur = nodes[cur]!.parent!) {
    const p = nodes[nodes[cur]!.parent!]!;
    p.children = [cur, ...p.children.filter((c) => c !== cur)];
  }
  return { ...tree, nodes };
}

/** Is this move the first choice all the way back to the start? */
export function isMainLine(tree: AnalysisTree, id: number): boolean {
  for (let cur = id; tree.nodes[cur]!.parent !== null; cur = tree.nodes[cur]!.parent!) {
    if (tree.nodes[tree.nodes[cur]!.parent!]!.children[0] !== cur) return false;
  }
  return true;
}

export const sansTo = (tree: AnalysisTree, id: number) => pathTo(tree, id).map((i) => tree.nodes[i]!.san);
export const ucisTo = (tree: AnalysisTree, id: number) => pathTo(tree, id).map((i) => tree.nodes[i]!.uci);
export const fensTo = (tree: AnalysisTree, id: number) => [tree.startFen, ...pathTo(tree, id).map((i) => tree.nodes[i]!.fen)];

// ---------------------------------------------------------------- PGN

/** A PGN of the analysis with all variations; a game that starts elsewhere than the usual position gets SetUp and FEN. */
export function treeToPgn(tree: AnalysisTree, headers: Record<string, string> = {}): string {
  const game = defaultGame<PgnNodeData>();
  game.headers = new Map(Object.entries({ Event: 'Analysis', ...tree.headers, ...headers }));
  if (tree.startFen !== START_FEN) {
    game.headers.set('SetUp', '1');
    game.headers.set('FEN', tree.startFen);
  }
  const build = (id: number, target: Node<PgnNodeData>) => {
    for (const c of tree.nodes[id]!.children) {
      const child = new ChildNode<PgnNodeData>({ san: tree.nodes[c]!.san } as PgnNodeData);
      target.children.push(child);
      build(c, child);
    }
  };
  build(0, game.moves);
  return makePgn(game).trim();
}

/** Read a PGN (variations included); the first game is used. Undefined when nothing can be read from it. */
export function treeFromPgn(text: string): AnalysisTree | undefined {
  const [game] = parsePgn(text);
  if (!game) return undefined;
  if (startingPosition(game.headers).isErr) return undefined;
  const built = buildTree(game, 'white');
  if (!built) return undefined;
  const headers: Record<string, string> = {};
  for (const [k, v] of game.headers) if (!['SetUp', 'FEN', 'Result'].includes(k) && v && !/^[?.]+$/.test(v)) headers[k] = v;
  const nodes = built.nodes.map((n) => ({ id: n.id, parent: n.parent, san: n.san, uci: n.uci, fen: n.fen, children: [...n.children] }));
  if (nodes.length === 1 && !game.headers.has('FEN')) return undefined; // no moves and no position: not a game
  return { startFen: built.startFen, nodes, headers };
}
