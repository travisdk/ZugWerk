import { makeSan, parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { positionFromFen, turnOf } from './chessutil';
import { Cancelled, positionKey } from './explorer';
import type { ExplorerClient } from './explorer';
import { playUci, scoreValue } from './engine';
import type { Engine } from './engine';
import type { ExplorerMove } from './lichess';
import { DEFAULT_SPEEDS, STRONG_RATINGS } from './levels';
import { teaser } from './sentences';
import type { Color, MoveNodeData, MoveSource, OpeningTree } from './types';
import { makeFen } from 'chessops/fen';

// ---------------------------------------------------------------- tunable constants

/** Stop a branch when the chance of reaching the position falls below this. */
export const MIN_BRANCH_PROBABILITY = 0.01;
/** Most of the user's own moves in a line, counted from the opening's position. */
export const MAX_USER_MOVES = 12;
/** Fewer master games than this in a position: use strong Lichess players' games instead. */
export const MIN_MASTER_GAMES = 30;
/** Fewer games than this among strong Lichess players: no recommendation (the branch ends). */
export const MIN_STRONG_GAMES = 50;
/** A candidate move needs at least this many games, and at least this share of the position's games. */
export const MIN_MOVE_GAMES = 5;
export const MIN_MOVE_SHARE = 0.03;
/** Fewer games than this in a position with the opponent to move: nothing meaningful to prepare for. */
export const MIN_OPPONENT_GAMES = 20;
/** The engine may reject a candidate that loses more than this (centipawns) compared with the best move: half a pawn. */
export const MAX_ENGINE_LOSS_CP = 50;
/** How many candidates the engine looks at in one position. */
export const MAX_CANDIDATE_CHECKS = 5;
/** How many alternatives a user may swap to in the preview. */
export const MAX_ALTERNATIVES = 3;
export const BUILD_ENGINE_DEPTH = 12;
/** Wikibooks comments are shortened to this many sentences. */
export const COMMENT_SENTENCES = 3;

// ---------------------------------------------------------------- types

export interface Candidate {
  san: string;
  uci: string;
  total: number;
  /** The user's score in games after this move, 0..1 (win = 1, draw = 0.5). */
  score: number;
  source: 'masters' | 'lichess' | 'engine';
}

export interface BuiltNode extends MoveNodeData {
  /** Chance of reaching the position after this move, 0..1. */
  prob: number;
  /** Chance mass that leaves the repertoire in the position after this move (opponent moves we have no answer to). */
  leak: number;
  /** For the user's moves: the candidate this move came from, and other candidates the engine accepted. */
  cand?: Candidate;
  alts?: Candidate[];
}

export interface BuiltTree extends OpeningTree {
  nodes: BuiltNode[];
}

export interface BuildParams {
  color: Color;
  /** Position the builder starts in (usually the opening's position), after `prefix`. */
  startFen: string;
  /** SAN moves leading from the initial position to startFen: they become the first, fixed moves of the tree. */
  prefix?: string[];
  /** Initial position for the prefix (default: the standard start). */
  prefixFrom?: string;
  /** Share of the games to answer in each position: 0.7, 0.85 or 0.95. */
  coverage: number;
  ratings: number[];
  speeds?: string[];
  /** A study or one of the user's own openings: its moves for the user are used before anything else, and its comments. */
  base?: OpeningTree;
  /** Chance of being in startFen (1 for a whole opening; less when filling a gap). */
  startProbability?: number;
  /** User moves already played before startFen in this line (counts against the maximum depth). */
  startDepth?: number;
  maxUserMoves?: number;
  minProbability?: number;
}

export interface BuildProgress {
  done: number;
  /** Positions still waiting (a growing estimate of the total is done + pending). */
  pending: number;
}

export interface BuilderDeps {
  explorer: ExplorerClient;
  engine: Engine;
  /** Text about a position (Wikibooks), used for comments when the base has none. */
  wiki?: (fen: string) => string | undefined;
  signal?: { aborted: boolean };
  onProgress?: (p: BuildProgress) => void;
}

// ---------------------------------------------------------------- moves

export interface SanNode {
  san: string;
  /** chessops notation, the same as in imported trees (castling is king takes rook). */
  uci: string;
  /** Standard UCI as the engine speaks it (castling is the king's two-square move). */
  engineUci: string;
  fen: string;
}

export function playSanNode(fen: string, san: string): SanNode | undefined {
  const pos = positionFromFen(fen);
  const m = parseSan(pos, san);
  if (!m || !('from' in m)) return undefined;
  const piece = pos.board.get(m.from);
  const target = pos.board.get(m.to);
  let to = m.to;
  if (piece?.role === 'king' && target?.role === 'rook' && target.color === piece.color) to = (m.from & ~7) | (m.to > m.from ? 6 : 2);
  const out = { san: makeSan(pos, m), uci: makeUci(m), engineUci: makeUci({ from: m.from, to, promotion: m.promotion }) };
  pos.play(m);
  return { ...out, fen: makeFen(pos.toSetup()) };
}

/** "1. e4 e5 2. Nf3" or "5...b5" for moves played from a position. */
export function numberedMoves(startFen: string, sans: string[]): string {
  const parts = startFen.split(' ');
  let number = Number(parts[5]) || 1;
  let white = parts[1] !== 'b';
  const out: string[] = [];
  sans.forEach((san, i) => {
    if (white) out.push(`${number}. ${san}`);
    else {
      out.push(i === 0 ? `${number}...${san}` : san);
      number++;
    }
    white = !white;
  });
  return out.join(' ');
}

const userScore = (m: Pick<ExplorerMove, 'white' | 'draws' | 'black' | 'total'>, color: Color) =>
  m.total === 0 ? 0 : ((color === 'white' ? m.white : m.black) + m.draws / 2) / m.total;

/** Popularity and score together: half the weight each. */
export function rankCandidates(moves: ExplorerMove[], color: Color, positionTotal: number): Omit<Candidate, 'source'>[] {
  const eligible = moves.filter((m) => m.total >= MIN_MOVE_GAMES && m.total >= positionTotal * MIN_MOVE_SHARE);
  const max = Math.max(1, ...eligible.map((m) => m.total));
  return eligible
    .map((m) => ({ san: m.san, uci: m.uci, total: m.total, score: userScore(m, color) }))
    .sort((a, b) => 0.5 * (b.total / max) + 0.5 * b.score - (0.5 * (a.total / max) + 0.5 * a.score));
}

// ---------------------------------------------------------------- the builder

interface Task {
  id: number;
  depth: number;
}

export class RepertoireBuilder {
  constructor(private readonly deps: BuilderDeps) {}

  private checkCancelled() {
    if (this.deps.signal?.aborted) throw new Cancelled();
  }

  /** Build a repertoire tree from a position. */
  async build(p: BuildParams): Promise<BuiltTree> {
    const tree: BuiltTree = {
      color: p.color,
      startFen: p.prefixFrom ?? (p.prefix?.length ? STANDARD_START : p.startFen),
      nodes: [],
    };
    tree.nodes.push(this.makeNode(0, null, 0, '', '', tree.startFen, tree.startFen, 'opening', false, 1));
    let last = 0;
    for (const san of p.prefix ?? []) {
      const parent = tree.nodes[last]!;
      const mv = playSanNode(parent.fen, san);
      if (!mv) throw new Error(`The opening line is not playable: ${san}`);
      const node = this.makeNode(tree.nodes.length, last, parent.ply + 1, mv.san, mv.uci, parent.fen, mv.fen, 'opening', turnOf(parent.fen) === p.color, 1);
      tree.nodes.push(node);
      parent.children.push(node.id);
      last = node.id;
      this.comment(p, node);
    }
    tree.nodes[last]!.prob = p.startProbability ?? 1;
    await this.expand(tree, last, p);
    return tree;
  }

  private makeNode(id: number, parent: number | null, ply: number, san: string, uci: string, fenBefore: string, fen: string, source: MoveSource, isUserMove: boolean, prob: number): BuiltNode {
    return { id, parent, ply, san, uci, fenBefore, fen, comment: '', shapes: [], isUserMove, children: [], source, prob, leak: 0 };
  }

  /** Comment of a move: from the base study when it has one for the position, else Wikibooks, else none. */
  private comment(p: BuildParams, node: BuiltNode): void {
    const fromBase = p.base ? baseIndex(p.base).comments.get(positionKey(node.fen)) : undefined;
    if (fromBase) {
      node.comment = fromBase;
      return;
    }
    const wiki = this.deps.wiki?.(node.fen);
    if (wiki) node.comment = teaser(wiki, COMMENT_SENTENCES).head.join('\n\n');
  }

  /** Grow the tree below a node: the user's moves and the opponent's replies, best-first by probability. */
  async expand(tree: BuiltTree, startId: number, p: BuildParams): Promise<void> {
    const maxMoves = p.maxUserMoves ?? MAX_USER_MOVES;
    const minProb = p.minProbability ?? MIN_BRANCH_PROBABILITY;
    const base = p.base && p.base.color === p.color ? baseIndex(p.base) : undefined;
    const queue: Task[] = [{ id: startId, depth: p.startDepth ?? 0 }];
    let done = 0;
    while (queue.length > 0) {
      this.checkCancelled();
      queue.sort((a, b) => tree.nodes[b.id]!.prob - tree.nodes[a.id]!.prob);
      const task = queue.shift()!;
      this.deps.onProgress?.({ done, pending: queue.length + 1 });
      const node = tree.nodes[task.id]!;
      if (turnOf(node.fen) === p.color) {
        if (task.depth >= maxMoves) {
          done++;
          continue;
        }
        const child = await this.addUserMove(tree, node, p, base);
        if (child) queue.push({ id: child.id, depth: task.depth + 1 });
      } else {
        // after the last move the user is asked for, there is nothing more to prepare
        if (task.depth >= maxMoves) {
          done++;
          continue;
        }
        for (const child of await this.addOpponentMoves(tree, node, p, minProb)) queue.push({ id: child.id, depth: task.depth });
      }
      done++;
    }
    this.deps.onProgress?.({ done, pending: 0 });
  }

  private async addUserMove(tree: BuiltTree, node: BuiltNode, p: BuildParams, base: BaseIndex | undefined): Promise<BuiltNode | undefined> {
    // 0. the position already has the user's move in the tree (reached by another move order): the same move, so the
    // user has one move per position
    const sameKey = tree.nodes.find((n) => n.isUserMove && n.parent !== null && positionKey(n.fenBefore) === positionKey(node.fen));
    if (sameKey) {
      const mv = playUciNode(node.fen, sameKey.uci);
      if (mv) {
        const child = this.attach(tree, node, mv, sameKey.source ?? 'user', true, node.prob);
        child.cand = sameKey.cand;
        child.alts = sameKey.alts;
        this.comment(p, child);
        return child;
      }
    }
    // 1. the study's own move
    const fromBase = base?.moves.get(positionKey(node.fen));
    if (fromBase) {
      const mv = playSanNode(node.fen, fromBase);
      if (mv) {
        const child = this.attach(tree, node, mv, 'study', true, node.prob);
        this.comment(p, child);
        return child;
      }
    }
    // 2. master games, or strong Lichess players when the masters have too few games here
    let source: 'masters' | 'lichess' = 'masters';
    let res = await this.deps.explorer.query({ source: 'masters', fen: node.fen });
    if (res.total < MIN_MASTER_GAMES) {
      source = 'lichess';
      res = await this.deps.explorer.query({ source: 'lichess', fen: node.fen, ratings: STRONG_RATINGS, speeds: p.speeds ?? DEFAULT_SPEEDS });
      if (res.total < MIN_STRONG_GAMES) return undefined;
    }
    const ranked = rankCandidates(res.moves, p.color, res.total).slice(0, MAX_CANDIDATE_CHECKS);
    if (ranked.length === 0) return undefined;

    // 3. the engine looks at the candidates: skip one that loses more than half a pawn
    const best = await this.deps.engine.analyse(node.fen, { depth: BUILD_ENGINE_DEPTH });
    const bestValue = best.lines[0] ? scoreValue(best.lines[0].score) : 0;
    const accepted: { cand: Candidate; mv: SanNode }[] = [];
    for (const c of ranked) {
      this.checkCancelled();
      const mv = playSanNode(node.fen, c.san);
      if (!mv) continue;
      const a = await this.deps.engine.analyse(node.fen, { depth: BUILD_ENGINE_DEPTH, searchMoves: [mv.engineUci] });
      const value = a.lines[0] ? scoreValue(a.lines[0].score) : bestValue;
      if (bestValue - value <= MAX_ENGINE_LOSS_CP) accepted.push({ cand: { ...c, source }, mv });
    }
    let chosen = accepted[0];
    let chosenSource: MoveSource = source;
    if (!chosen) {
      // every popular move is weak here: take the engine's own best move
      const mv = best.lines[0] ? playUciNode(node.fen, best.lines[0].move) : undefined;
      if (!mv) return undefined;
      chosen = { cand: { san: mv.san, uci: mv.uci, total: 0, score: 0, source: 'engine' }, mv };
      chosenSource = 'engine';
    }
    const child = this.attach(tree, node, chosen.mv, chosenSource, true, node.prob);
    child.cand = chosen.cand;
    child.alts = accepted.filter((a) => a !== chosen).slice(0, MAX_ALTERNATIVES).map((a) => a.cand);
    this.comment(p, child);
    return child;
  }

  private async addOpponentMoves(tree: BuiltTree, node: BuiltNode, p: BuildParams, minProb: number): Promise<BuiltNode[]> {
    const res = await this.deps.explorer.query({ source: 'lichess', fen: node.fen, ratings: p.ratings, speeds: p.speeds ?? DEFAULT_SPEEDS });
    if (res.total < MIN_OPPONENT_GAMES) return [];
    const moves = [...res.moves].sort((a, b) => b.total - a.total);
    const added: BuiltNode[] = [];
    let covered = 0;
    let included = 0;
    for (const m of moves) {
      if (covered / res.total >= p.coverage) break;
      covered += m.total;
      const share = m.total / res.total;
      if (node.prob * share < minProb) continue;
      const mv = playSanNode(node.fen, m.san);
      if (!mv) continue;
      const child = this.attach(tree, node, mv, 'lichess', false, node.prob * share);
      this.comment(p, child);
      included += share;
      added.push(child);
    }
    node.leak = node.prob * Math.max(0, 1 - included);
    return added;
  }

  private attach(tree: BuiltTree, parent: BuiltNode, mv: SanNode, source: MoveSource, isUserMove: boolean, prob: number): BuiltNode {
    const node = this.makeNode(tree.nodes.length, parent.id, parent.ply + 1, mv.san, mv.uci, parent.fen, mv.fen, source, isUserMove, prob);
    tree.nodes.push(node);
    parent.children.push(node.id);
    return node;
  }

  /**
   * Swap the user's move in a position for another candidate and rebuild everything below it. The same position
   * reached another way gets the same move, so the user keeps one move per position.
   */
  async switchMove(tree: BuiltTree, nodeId: number, candidate: Candidate, p: BuildParams): Promise<BuiltTree> {
    const old = tree.nodes[nodeId];
    if (!old?.isUserMove) return tree;
    const key = positionKey(old.fenBefore);
    let cur = await this.switchOne(tree, nodeId, candidate, p);
    for (;;) {
      const other = cur.nodes.find((n) => n.isUserMove && n.parent !== null && positionKey(n.fenBefore) === key && n.uci !== candidate.uci && n.uci !== '');
      if (!other) return cur;
      const next = await this.switchOne(cur, other.id, candidate, p);
      if (next === cur) return cur; // could not switch: stop rather than loop
      cur = next;
    }
  }

  private async switchOne(tree: BuiltTree, nodeId: number, candidate: Candidate, p: BuildParams): Promise<BuiltTree> {
    const old = tree.nodes[nodeId];
    if (!old?.isUserMove) return tree;
    const mv = playSanNode(old.fenBefore, candidate.san);
    if (!mv) return tree;
    const { tree: next, map } = removeSubtree(tree, nodeId);
    const parent = next.nodes[map.get(old.parent!)!]!;
    const node = this.attach(next, parent, mv, 'user', true, parent.prob);
    node.cand = candidate;
    node.alts = [old.cand, ...(old.alts ?? [])].filter((c): c is Candidate => !!c && c.san !== candidate.san).slice(0, MAX_ALTERNATIVES);
    this.comment(p, node);
    await this.expand(next, node.id, { ...p, startDepth: depthOf(next, node.id, p) });
    return next;
  }
}

const STANDARD_START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function playUciNode(fen: string, uci: string): SanNode | undefined {
  const played = playUci(fen, uci);
  return played ? playSanNode(fen, played.san) : undefined;
}

// ---------------------------------------------------------------- base study (starting point)

interface BaseIndex {
  /** Position before the user's move -> that move (SAN). */
  moves: Map<string, string>;
  /** Position after any move -> the study's comment. */
  comments: Map<string, string>;
}
const baseCache = new WeakMap<OpeningTree, BaseIndex>();

function baseIndex(tree: OpeningTree): BaseIndex {
  let idx = baseCache.get(tree);
  if (!idx) {
    idx = { moves: new Map(), comments: new Map() };
    for (const n of tree.nodes) {
      if (n.id === 0) continue;
      // the move the user has chosen there (a set-aside one is not the study's move)
      if (n.isUserMove && n.main !== false && !idx.moves.has(positionKey(n.fenBefore))) idx.moves.set(positionKey(n.fenBefore), n.san);
      if (n.comment && !idx.comments.has(positionKey(n.fen))) idx.comments.set(positionKey(n.fen), n.comment);
    }
    baseCache.set(tree, idx);
  }
  return idx;
}

// ---------------------------------------------------------------- tree operations (pure)

/** Depth in the user's own moves from the start of the build (prefix moves do not count). */
function depthOf(tree: BuiltTree, id: number, p: BuildParams): number {
  let n = 0;
  for (let cur: number | null = id; cur !== null; cur = tree.nodes[cur]!.parent) {
    const node = tree.nodes[cur]!;
    if (node.isUserMove && node.source !== 'opening') n++;
  }
  return n + (p.startDepth ?? 0);
}

/** A copy of the tree without a node and everything below it (ids stay contiguous; `map` says where old ids went). */
export function removeSubtree(tree: BuiltTree, id: number): { tree: BuiltTree; map: Map<number, number> } {
  const drop = new Set<number>();
  const mark = (i: number) => {
    drop.add(i);
    tree.nodes[i]!.children.forEach(mark);
  };
  mark(id);
  const map = new Map<number, number>();
  const nodes: BuiltNode[] = [];
  for (const n of tree.nodes) {
    if (drop.has(n.id)) continue;
    map.set(n.id, nodes.length);
    nodes.push({ ...n, id: nodes.length, parent: n.parent === null ? null : (map.get(n.parent) ?? null), children: [] });
  }
  for (const n of nodes) if (n.parent !== null) nodes[n.parent]!.children.push(n.id);
  return { tree: { ...tree, nodes }, map };
}

/**
 * Remove a branch the user does not want. The chance that was behind it now counts as leaving the repertoire
 * at the position above. Removing one of the user's own moves removes the opponent move that led there.
 */
export function removeBranch(tree: BuiltTree, id: number): BuiltTree {
  let target = tree.nodes[id];
  if (!target || id === 0 || target.source === 'opening') return tree;
  const above = target.parent === null ? undefined : tree.nodes[target.parent];
  if (target.isUserMove && above && !above.isUserMove && above.source !== 'opening' && above.id !== 0) target = above;
  const parentId = target.parent;
  const { tree: kept, map } = removeSubtree(tree, target.id);
  if (parentId !== null && !target.isUserMove) kept.nodes[map.get(parentId)!]!.leak += target.prob;
  return kept;
}

export const countUserMoves = (tree: OpeningTree) => tree.nodes.filter((n) => n.isUserMove && n.source !== 'opening').length;

/** Chance that a game stays inside the repertoire for as long as the repertoire goes (1 minus the mass that leaves it). */
export function preparedness(tree: BuiltTree): number {
  const leaked = tree.nodes.reduce((s, n) => s + n.leak, 0);
  return Math.max(0, Math.min(1, 1 - leaked));
}

/** The tree in the shape the rest of the app stores (extra fields dropped). */
export function toOpeningTree(tree: BuiltTree): OpeningTree {
  return {
    color: tree.color,
    startFen: tree.startFen,
    nodes: tree.nodes.map((n) => ({
      id: n.id,
      parent: n.parent,
      ply: n.ply,
      san: n.san,
      uci: n.uci,
      fen: n.fen,
      fenBefore: n.fenBefore,
      comment: n.comment,
      shapes: n.shapes,
      isUserMove: n.isUserMove,
      children: [...n.children],
      source: n.source,
    })),
  };
}
