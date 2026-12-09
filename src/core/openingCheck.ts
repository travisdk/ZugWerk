import type { OpeningTree } from './types';

export interface RepertoireEntry {
  id: number;
  name: string;
  tree: OpeningTree;
}

export interface PlayedMoveRef {
  uci: string;
  san: string;
}

export type OpeningCheck =
  /** Nothing in the repertoire for this colour starts like the game. */
  | { kind: 'none' }
  /** The game followed a line of the repertoire to its end (or the game ended inside it). */
  | { kind: 'followed'; openingId: number; name: string; plies: number }
  /** The user left the repertoire: these were the repertoire's moves. */
  | { kind: 'user'; openingId: number; name: string; ply: number; fenBefore: string; played: string; expected: { nodeId: number; san: string; uci: string }[] }
  /** The opponent played something the repertoire does not cover. */
  | { kind: 'opponent'; openingId: number; name: string; ply: number; nodeId: number; fenBefore: string; played: string };

/** How far a game follows one tree, and the node it stopped at. */
function follow(tree: OpeningTree, moves: readonly PlayedMoveRef[]): { depth: number; node: number } {
  let node = 0;
  let depth = 0;
  for (const m of moves) {
    const next = tree.nodes[node]!.children.find((c) => tree.nodes[c]!.uci === m.uci);
    if (next === undefined) break;
    node = next;
    depth++;
  }
  return { depth, node };
}

/**
 * Where did the game leave the user's repertoire, and who left it? Only repertoires for the colour the user played
 * count; the one the game followed furthest is used (`preferred` wins a tie, and counts even when the game left it at once).
 */
export function openingCheck(userColor: 'white' | 'black', moves: readonly PlayedMoveRef[], repertoire: readonly RepertoireEntry[], preferred?: number): OpeningCheck {
  let best: { entry: RepertoireEntry; depth: number; node: number } | undefined;
  for (const entry of repertoire) {
    if (entry.tree.color !== userColor) continue;
    const f = follow(entry.tree, moves);
    const better = !best || f.depth > best.depth || (f.depth === best.depth && entry.id === preferred);
    if (better) best = { entry, ...f };
  }
  if (!best || (best.depth === 0 && best.entry.id !== preferred)) return { kind: 'none' };
  const { entry, depth, node } = best;
  const at = entry.tree.nodes[node]!;
  const next = moves[depth];
  if (!next) return { kind: 'followed', openingId: entry.id, name: entry.name, plies: depth };
  if (at.children.length === 0) return { kind: 'followed', openingId: entry.id, name: entry.name, plies: depth }; // the line ended; the game went on
  const kids = at.children.map((c) => entry.tree.nodes[c]!);
  if (kids[0]!.isUserMove) {
    return {
      kind: 'user',
      openingId: entry.id,
      name: entry.name,
      ply: depth + 1,
      fenBefore: at.fen,
      played: next.san,
      expected: kids.map((k) => ({ nodeId: k.id, san: k.san, uci: k.uci })),
    };
  }
  return { kind: 'opponent', openingId: entry.id, name: entry.name, ply: depth + 1, nodeId: node, fenBefore: at.fen, played: next.san };
}

/** A random line of a repertoire (the moves as UCI), to start a game from it. Chooses randomly at every branch. */
export function randomLine(tree: OpeningTree, rng: () => number = Math.random): { ucis: string[]; sans: string[] } {
  const ucis: string[] = [];
  const sans: string[] = [];
  for (let n = tree.nodes[0]!; n.children.length; ) {
    const c = tree.nodes[n.children[Math.floor(rng() * n.children.length)]!]!;
    ucis.push(c.uci);
    sans.push(c.san);
    n = c;
  }
  return { ucis, sans };
}

/** The move the book line wants next, as long as the game so far is exactly the start of the line. */
export function bookMove(line: readonly string[], played: readonly string[]): string | undefined {
  if (played.length >= line.length) return undefined;
  return played.every((u, i) => u === line[i]) ? line[played.length] : undefined;
}
