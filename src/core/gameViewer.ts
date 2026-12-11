/**
 * Replaying a game: a PGN read into a tree of positions (with variations and comments) and a cursor that moves
 * through it. The board only shows what this model says; it never changes a game.
 */
import { parsePgn, startingPosition } from 'chessops/pgn';
import type { ChildNode, PgnNodeData } from 'chessops/pgn';
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import type { Color } from './types';

export interface ViewNode {
  id: number;
  /** -1 for the start of the game. */
  parent: number;
  /** The moves that can follow; the first one is the main line. */
  children: number[];
  /** '' for the start of the game. */
  san: string;
  uci: string;
  /** Position after the move. */
  fen: string;
  /** Who made the move; undefined at the start. */
  by?: Color;
  /** Comments on the move, with clock and evaluation tags removed. */
  comment: string;
  /** Half-moves from the start (0 at the start). */
  ply: number;
}

export interface ViewGame {
  headers: Record<string, string>;
  startFen: string;
  /** Node 0 is the start of the game. */
  nodes: ViewNode[];
}

/** Read the first game of a PGN text. Undefined when it has no playable moves setup (other variants, a broken start). */
export function parseViewGame(pgn: string): ViewGame | undefined {
  const game = parsePgn(pgn)[0];
  if (!game) return undefined;
  const start = startingPosition(game.headers);
  if (start.isErr) return undefined;
  const pos0 = start.unwrap();
  const startFen = makeFen(pos0.toSetup());
  const nodes: ViewNode[] = [{ id: 0, parent: -1, children: [], san: '', uci: '', fen: startFen, comment: '', ply: 0 }];

  // a move the model cannot read ends that branch (the rest of the game is kept as far as it can be followed)
  const add = (children: ChildNode<PgnNodeData>[], parent: number, pos: Position) => {
    for (const child of children) {
      const move = parseSan(pos, child.data.san);
      if (!move) continue;
      const by = pos.turn;
      const san = makeSan(pos, move);
      const uci = makeUci(move);
      const after = pos.clone();
      after.play(move);
      const id = nodes.length;
      nodes.push({ id, parent, children: [], san, uci, fen: makeFen(after.toSetup()), by, comment: cleanComment(child.data.comments), ply: nodes[parent]!.ply + 1 });
      nodes[parent]!.children.push(id);
      add(child.children, id, after);
    }
  };
  add(game.moves.children, 0, pos0);

  const headers = Object.fromEntries(game.headers.entries());
  return { headers, startFen, nodes };
}

/** Comments without the [%clk] and [%eval] tags that many programs put in them. */
export function cleanComment(comments: readonly string[] | undefined): string {
  return (comments ?? [])
    .map((c) => c.replace(/\[%[^\]]*\]/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
}

/** Ids from the start of the game (excluded) to `id`, in order. */
export function pathTo(g: ViewGame, id: number): number[] {
  const out: number[] = [];
  for (let n = id; n > 0; n = g.nodes[n]!.parent) out.unshift(n);
  return out;
}

/** The main line: following the first move at every step. */
export function mainLine(g: ViewGame): number[] {
  const out: number[] = [];
  for (let n = g.nodes[0]!; n.children.length; ) {
    const next = g.nodes[n.children[0]!]!;
    out.push(next.id);
    n = next;
  }
  return out;
}

/** The node at a ply of the main line (0 is the start). Past the end it is the last node. */
export function nodeAtPly(g: ViewGame, ply: number): number {
  const line = mainLine(g);
  if (ply <= 0) return 0;
  return line[Math.min(ply, line.length) - 1] ?? 0;
}

/** The first move that follows the position, if any (the main line). */
export function nextOf(g: ViewGame, id: number): number {
  return g.nodes[id]!.children[0] ?? id;
}

/** The position before the last move (the start of the game stays the start). */
export function prevOf(g: ViewGame, id: number): number {
  const p = g.nodes[id]!.parent;
  return p < 0 ? 0 : p;
}

/** The other moves that could have been played from the parent of `id` (its variations). */
export function siblingsOf(g: ViewGame, id: number): number[] {
  const p = g.nodes[id]!.parent;
  if (p < 0) return [];
  return g.nodes[p]!.children.filter((c) => c !== id);
}

/** The UCI moves from the start to `id`: what an analysis starts from. */
export const ucisTo = (g: ViewGame, id: number) => pathTo(g, id).map((n) => g.nodes[n]!.uci);

/** The number of moves on the main line of a PGN (0 when it cannot be read). */
export function countPgnMoves(pgn: string): number {
  const g = parseViewGame(pgn);
  return g ? mainLine(g).length : 0;
}
