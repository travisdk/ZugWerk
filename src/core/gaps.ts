import { turnOf } from './chessutil';
import { Cancelled, positionKey } from './explorer';
import type { ExplorerClient } from './explorer';
import { DEFAULT_SPEEDS } from './levels';
import { RepertoireBuilder, numberedMoves, playSanNode } from './repertoireBuilder';
import type { BuildParams } from './repertoireBuilder';
import type { MoveNodeData, OpeningTree } from './types';

/** A position that comes up in at least this share of the player's games counts as a gap if there is no answer. */
export const GAP_MIN_PROBABILITY = 0.02;
export const MIN_GAP_GAMES = 20;
export const MAX_GAPS = 30;

export interface Gap {
  /** Node after which the opponent plays the missing move (or the node that has no answer, when there is no opponent move to add). */
  parentId: number;
  /** The opponent's move that has to be added first; absent when the tree already has the position and only the answer is missing. */
  opponentMove?: { san: string; uci: string };
  /** Position in which the user needs an answer. */
  fen: string;
  /** Chance of reaching this position, 0..1. */
  probability: number;
  /** Moves from the start of the tree to the position, numbered ("1. e4 e5 ... 5...b5"). */
  line: string;
  /** Last move of the line, for "After ... 5...b5". */
  lastMove: string;
  /** User moves in the line so far. */
  depth: number;
}

export interface FindGapsOptions {
  ratings: number[];
  speeds?: string[];
  minProbability?: number;
  /** Positions (first four FEN fields) where the user ended a line on purpose: they are never gaps. */
  stops?: Set<string>;
  signal?: { aborted: boolean };
  onProgress?: (checked: number) => void;
}

/**
 * Positions that occur often at the player's level but where the repertoire has no answer.
 * Walks the tree; at every position with the opponent to move, asks Lichess which moves are played and how often.
 */
export async function findGaps(tree: OpeningTree, explorer: ExplorerClient, o: FindGapsOptions): Promise<Gap[]> {
  const min = o.minProbability ?? GAP_MIN_PROBABILITY;
  const have = new Set(tree.nodes.map((n) => positionKey(n.fen)));
  const gaps: Gap[] = [];
  const lineTo = (id: number, extra?: string) => {
    const sans: string[] = [];
    for (let cur: number | null = id; cur !== null && cur !== 0; cur = tree.nodes[cur]!.parent) sans.unshift(tree.nodes[cur]!.san);
    if (extra) sans.push(extra);
    const node = tree.nodes[id]!;
    const last = extra ? numberedMoves(node.fen, [extra]) : numberedMoves(node.fenBefore, [node.san]);
    return { text: numberedMoves(tree.startFen, sans), last };
  };
  const depthTo = (id: number) => {
    let n = 0;
    for (let cur: number | null = id; cur !== null; cur = tree.nodes[cur]!.parent) if (tree.nodes[cur]!.isUserMove) n++;
    return n;
  };
  let checked = 0;
  const queue: { id: number; prob: number }[] = [{ id: 0, prob: 1 }];
  while (queue.length > 0) {
    if (o.signal?.aborted) throw new Cancelled();
    queue.sort((a, b) => b.prob - a.prob);
    const { id, prob } = queue.shift()!;
    const node = tree.nodes[id]!;
    if (o.stops?.has(positionKey(node.fen))) continue;
    if (turnOf(node.fen) === tree.color) {
      if (node.children.length === 0) {
        if (id !== 0 && prob >= min) {
          const l = lineTo(id);
          gaps.push({ parentId: id, fen: node.fen, probability: prob, line: l.text, lastMove: l.last, depth: depthTo(id) });
        }
        continue;
      }
      for (const c of node.children) queue.push({ id: c, prob });
      continue;
    }
    const res = await explorer.query({ source: 'lichess', fen: node.fen, ratings: o.ratings, speeds: o.speeds ?? DEFAULT_SPEEDS });
    o.onProgress?.(++checked);
    if (res.total < MIN_GAP_GAMES) continue;
    for (const m of res.moves) {
      const p = prob * (m.total / res.total);
      if (p < min) continue;
      const child = node.children.map((i) => tree.nodes[i]!).find((n) => n.san === m.san);
      if (child) {
        queue.push({ id: child.id, prob: p });
        continue;
      }
      const mv = playSanNode(node.fen, m.san);
      if (!mv || have.has(positionKey(mv.fen))) continue; // another move order gets there: not a gap
      const l = lineTo(id, mv.san);
      gaps.push({ parentId: id, opponentMove: { san: mv.san, uci: mv.uci }, fen: mv.fen, probability: p, line: l.text, lastMove: l.last, depth: depthTo(id) });
    }
  }
  return gaps.sort((a, b) => b.probability - a.probability).slice(0, MAX_GAPS);
}

/** How many more moves of their own a gap is filled with, below the gap position. */
export const GAP_FILL_MOVES = 6;

/** The nodes to add to an existing tree so that a gap gets an answer (ids continue the tree's numbering). */
export async function fillGap(
  tree: OpeningTree,
  gap: Gap,
  builder: RepertoireBuilder,
  p: Pick<BuildParams, 'color' | 'coverage' | 'ratings' | 'speeds' | 'maxUserMoves'> & { base?: OpeningTree },
): Promise<MoveNodeData[]> {
  const parent = tree.nodes[gap.parentId]!;
  const added: MoveNodeData[] = [];
  let attachTo = parent.id;
  let ply = parent.ply;
  if (gap.opponentMove) {
    added.push({
      id: tree.nodes.length,
      parent: parent.id,
      ply: parent.ply + 1,
      san: gap.opponentMove.san,
      uci: gap.opponentMove.uci,
      fenBefore: parent.fen,
      fen: gap.fen,
      comment: '',
      shapes: [],
      isUserMove: false,
      children: [],
      source: 'lichess',
    });
    attachTo = added[0]!.id;
    ply = parent.ply + 1;
  }
  const branch = await builder.build({ ...p, startFen: gap.fen, startProbability: gap.probability, maxUserMoves: p.maxUserMoves ?? GAP_FILL_MOVES });
  if (branch.nodes.length <= 1) return []; // no answer could be found (too few games): leave the repertoire as it is
  added.push(...graftBranch(tree.nodes.length + added.length, attachTo, ply, branch));
  return added;
}

/**
 * The nodes of a built branch as nodes of an existing tree. The branch's root stands for a node that already
 * exists (`attachTo`, at `ply`): the root's children hang below it, and new ids start at `firstId`.
 */
export function graftBranch(firstId: number, attachTo: number, ply: number, branch: OpeningTree): MoveNodeData[] {
  const idOf = (b: number) => (b === 0 ? attachTo : firstId + b - 1);
  return branch.nodes.slice(1).map((b) => ({
    id: idOf(b.id),
    parent: idOf(b.parent!),
    ply: ply + b.ply,
    san: b.san,
    uci: b.uci,
    fenBefore: b.fenBefore,
    fen: b.fen,
    comment: b.comment,
    shapes: b.shapes,
    isUserMove: b.isUserMove,
    children: b.children.map(idOf),
    source: b.source,
  }));
}

/** The tree with the new nodes added (the same as it will look after saving them). */
export function applyAdded(tree: OpeningTree, added: MoveNodeData[]): OpeningTree {
  const nodes = tree.nodes.map((n) => ({ ...n, children: [...n.children] }));
  for (const n of added) nodes[n.id] = { ...n, children: [...n.children] };
  for (const n of added) {
    const parent = n.parent === null ? undefined : nodes[n.parent];
    if (parent && !parent.children.includes(n.id)) parent.children.push(n.id);
  }
  return { ...tree, nodes };
}

/** Fill several gaps one after the other; gaps that an earlier one already covered (transpositions) are skipped. */
export async function fillAll(
  tree: OpeningTree,
  gaps: Gap[],
  builder: RepertoireBuilder,
  p: Parameters<typeof fillGap>[3],
  onProgress?: (done: number, total: number) => void,
): Promise<{ added: MoveNodeData[]; tree: OpeningTree; filled: number }> {
  let cur = tree;
  const all: MoveNodeData[] = [];
  let filled = 0;
  for (const [i, g] of gaps.entries()) {
    onProgress?.(i, gaps.length);
    if (cur.nodes.some((n) => positionKey(n.fen) === positionKey(g.fen) && n.children.length > 0)) continue;
    const added = await fillGap(cur, g, builder, p);
    if (added.length === 0) continue;
    all.push(...added);
    cur = applyAdded(cur, added);
    filled++;
  }
  onProgress?.(gaps.length, gaps.length);
  return { added: all, tree: cur, filled };
}
