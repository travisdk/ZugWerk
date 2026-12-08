import { turnOf } from './chessutil';
import { Cancelled, positionKey } from './explorer';
import type { ExplorerClient } from './explorer';
import { MIN_GAP_GAMES, GAP_MIN_PROBABILITY, graftBranch } from './gaps';
import { DEFAULT_SPEEDS } from './levels';
import { MAX_USER_MOVES, RepertoireBuilder, numberedMoves } from './repertoireBuilder';
import type { BuildParams, BuiltTree } from './repertoireBuilder';
import type { Color, MoveNodeData, OpeningTree } from './types';

/**
 * "Your line stops here, but the game goes on": when a line of the user's ends in a position that real games
 * at the user's level reach often and go on from, the app offers to build on. These are the thresholds.
 */

/** The chance of reaching the end of a line (from the opponent's move frequencies) must be at least this. */
export const SUGGEST_MIN_PROBABILITY = GAP_MIN_PROBABILITY;
/** At least this many real games at the user's level must have been played from the end position. */
export const SUGGEST_MIN_GAMES = 50;
/** The most typical continuations that are named. */
export const SUGGEST_MAX_MOVES = 3;
/** A repertoire that covers less than this share of the user's games "can be extended". */
export const LOW_COVERAGE = 0.5;
/** Lines shorter than this (plies) are worth a hint even before the user is signed in. */
export const SHORT_LINE_PLIES = 8;
/** A stored coverage figure is worked out again after this many days. */
export const COVERAGE_STALE_DAYS = 7;
/** Building on a line adds at most this many of the user's own moves below the end position. */
export const EXTEND_USER_MOVES = 8;
/** Branches rarer than this are not followed when the coverage is worked out. */
const COVERAGE_MIN_PROBABILITY = 0.001;

export interface ReachOptions {
  ratings: number[];
  speeds?: string[];
  signal?: { aborted: boolean };
}

const speedsOf = (o: ReachOptions) => o.speeds ?? DEFAULT_SPEEDS;

/** Moves from the start of the tree to a node (node ids, first move first). */
export function pathIds(tree: OpeningTree, id: number): number[] {
  const out: number[] = [];
  for (let cur: number | null = id; cur !== null && cur !== 0; cur = tree.nodes[cur]!.parent) out.unshift(cur);
  return out;
}

/** "1. d4 e5" for a node. */
export function lineText(tree: OpeningTree, id: number): string {
  return numberedMoves(tree.startFen, pathIds(tree, id).map((i) => tree.nodes[i]!.san));
}

/** User moves from the start to a node. */
export function userDepth(tree: OpeningTree, id: number): number {
  return pathIds(tree, id).filter((i) => tree.nodes[i]!.isUserMove).length;
}

/**
 * Chance of reaching a node: the product of how often the opponent plays each of its moves on the way
 * (the user's own moves count as 100 %). Undefined when the explorer knows too little about a position on the way.
 */
export async function reachProbability(tree: OpeningTree, id: number, explorer: ExplorerClient, o: ReachOptions): Promise<number | undefined> {
  let p = 1;
  for (const cid of pathIds(tree, id)) {
    const child = tree.nodes[cid]!;
    if (child.isUserMove) continue;
    const res = await explorer.query({ source: 'lichess', fen: child.fenBefore, ratings: o.ratings, speeds: speedsOf(o) });
    if (res.total < MIN_GAP_GAMES) return undefined;
    const m = res.moves.find((x) => x.san === child.san);
    p *= m ? m.total / res.total : 0;
  }
  return p;
}

export interface Continuation {
  san: string;
  /** Share of the games from this position, 0..1. */
  share: number;
}

export interface Suggestion {
  nodeId: number;
  /** Position key of the end position. */
  key: string;
  /** Chance of reaching the end position. */
  probability: number;
  /** Whose turn it is in the end position: the user's (an answer is missing) or the opponent's. */
  turn: 'user' | 'opponent';
  /** Games played from the end position at the user's level. */
  games: number;
  /** The most typical continuations, most common first. */
  moves: Continuation[];
}

export interface SuggestOptions extends ReachOptions {
  stops?: Set<string>;
  minProbability?: number;
  minGames?: number;
}

/**
 * Is it worth offering to build on from the end of a line? Only when the line really ends there (no moves below),
 * the user has not ended it on purpose, real games reach it often enough and are played on from it.
 */
export async function suggestExtension(tree: OpeningTree, nodeId: number, explorer: ExplorerClient, o: SuggestOptions): Promise<Suggestion | undefined> {
  const node = tree.nodes[nodeId];
  if (!node || node.children.length > 0) return undefined;
  const key = positionKey(node.fen);
  if (o.stops?.has(key)) return undefined;
  const probability = await reachProbability(tree, nodeId, explorer, o);
  if (probability === undefined || probability < (o.minProbability ?? SUGGEST_MIN_PROBABILITY)) return undefined;
  const res = await explorer.query({ source: 'lichess', fen: node.fen, ratings: o.ratings, speeds: speedsOf(o) });
  if (res.total < (o.minGames ?? SUGGEST_MIN_GAMES) || res.moves.length === 0) return undefined;
  const moves = res.moves.slice(0, SUGGEST_MAX_MOVES).map((m) => ({ san: m.san, share: m.total / res.total }));
  return { nodeId, key, probability, turn: turnOf(node.fen) === tree.color ? 'user' : 'opponent', games: res.total, moves };
}

export interface Coverage {
  /** Share of the user's games, 0..1, that stay inside the repertoire or end where the user ended on purpose. */
  coverage: number;
  /** The end of a line that loses the most games, when there is one to build on from. */
  best?: { nodeId: number; probability: number };
}

export interface CoverageOptions extends ReachOptions {
  stops?: Set<string>;
  onProgress?: (checked: number) => void;
}

/**
 * How much of the user's games the repertoire has an answer to, seen from the start of the opening:
 * the chance mass that gets through to a position where the repertoire has a move or the user stopped on purpose.
 * Mass is lost where the user has no move, and where the opponent plays something the repertoire does not know.
 */
export async function computeCoverage(tree: OpeningTree, explorer: ExplorerClient, o: CoverageOptions): Promise<Coverage> {
  let lost = 0;
  let best: Coverage['best'];
  let checked = 0;
  const walk = async (id: number, prob: number): Promise<void> => {
    if (o.signal?.aborted) throw new Cancelled();
    const node = tree.nodes[id]!;
    if (o.stops?.has(positionKey(node.fen))) return; // ended on purpose: counts as covered
    if (turnOf(node.fen) === tree.color) {
      const next = node.children[0];
      if (next !== undefined) return walk(next, prob);
      lost += prob; // no move of the user's here
      if (id !== 0 && (!best || prob > best.probability)) best = { nodeId: id, probability: prob };
      return;
    }
    if (prob < COVERAGE_MIN_PROBABILITY) return;
    const res = await explorer.query({ source: 'lichess', fen: node.fen, ratings: o.ratings, speeds: speedsOf(o) });
    o.onProgress?.(++checked);
    if (res.total < MIN_GAP_GAMES) return; // too rare to matter
    let covered = 0;
    for (const cid of node.children) {
      const m = res.moves.find((x) => x.san === tree.nodes[cid]!.san);
      if (!m) continue;
      const share = m.total / res.total;
      covered += share;
      await walk(cid, prob * share);
    }
    const missing = prob * Math.max(0, 1 - covered);
    lost += missing;
    if (node.children.length === 0 && id !== 0 && missing > 0 && (!best || missing > best.probability)) best = { nodeId: id, probability: prob };
  };
  await walk(0, 1);
  return { coverage: Math.max(0, Math.min(1, 1 - lost)), best };
}

export interface ExtendParams extends Pick<BuildParams, 'coverage' | 'ratings' | 'speeds'> {
  color: Color;
}

/** Build a branch below an end position, with the same move choice as the repertoire builder. */
export async function buildFrom(tree: OpeningTree, nodeId: number, probability: number, builder: RepertoireBuilder, p: ExtendParams): Promise<BuiltTree> {
  return builder.build(extendParams(tree, nodeId, probability, p));
}

/** The builder's parameters for building below a node (also needed to swap a move in the preview). */
export function extendParams(tree: OpeningTree, nodeId: number, probability: number, p: ExtendParams): BuildParams {
  const depth = userDepth(tree, nodeId);
  return {
    ...p,
    startFen: tree.nodes[nodeId]!.fen,
    startProbability: probability,
    startDepth: depth,
    maxUserMoves: Math.min(MAX_USER_MOVES, depth + EXTEND_USER_MOVES),
    base: tree,
  };
}

/** The new nodes of a built branch as nodes of the existing tree (ids continue the tree's numbering). */
export function branchNodes(tree: OpeningTree, nodeId: number, branch: OpeningTree): MoveNodeData[] {
  return graftBranch(tree.nodes.length, nodeId, tree.nodes[nodeId]!.ply, branch);
}

/** How many of the user's own moves a branch adds. */
export const addedUserMoves = (branch: OpeningTree) => branch.nodes.filter((n) => n.id !== 0 && n.isUserMove).length;

/** The share of the user's games that the new moves of a branch add protection for: the chance of reaching the end minus what still leaks. */
export function branchGain(branch: BuiltTree, startProbability: number): number {
  const leaked = branch.nodes.reduce((s, n) => s + n.leak, 0);
  return Math.max(0, Math.min(startProbability, startProbability - leaked));
}

/** "Not now": a suggestion the user dismissed is not shown again for that position until the app is restarted. */
export const sessionDismissals = {
  keys: new Set<string>(),
  has(openingId: number, key: string) {
    return this.keys.has(`${openingId}|${key}`);
  },
  add(openingId: number, key: string) {
    this.keys.add(`${openingId}|${key}`);
  },
  clear() {
    this.keys.clear();
  },
};
