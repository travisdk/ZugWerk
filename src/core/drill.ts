import { PROBLEM_FAIL_COUNT } from './config';
import { gradeAnswer } from './grading';
import { endOfLocalDay, isNewCard, reviewCard } from './srs';
import type { CardState, RatingName, ReviewLogData } from './srs';
import { isSetAside, positionKey, trainableNodeIds } from './repertoireChoice';
import { buildLines } from './tree';
import type { Color, MoveNodeData, OpeningTree } from './types';

export interface DrillCard {
  nodeId: number;
  state: CardState;
  /** How many times the user has failed this card in total. */
  fails: number;
}

export interface DrillOpening {
  id: number;
  name: string;
  color: Color;
  tree: OpeningTree;
  /** Cards by node id (one per user move that has been learned). */
  cards: Map<number, DrillCard>;
}

export interface PlanOptions {
  now: number;
  /** New cards allowed per day. */
  newPerDay: number;
  /** New cards the user has already started today. */
  newDoneToday: number;
  /** Restrict to these opening ids (default: all). */
  openingIds?: number[];
}

export interface DrillItem {
  openingId: number;
  /** Node ids from the first move; truncated after the last asked move. */
  nodes: number[];
  /** Node ids the user is asked about in this line. */
  ask: Set<number>;
  reviews: number;
  fresh: number;
}

export interface DrillPlan {
  items: DrillItem[];
  totalReviews: number;
  totalNew: number;
}

/**
 * The part of an opening that Drill trains: only the cards of nodes that are not set aside and not below a set-aside
 * move. Cards of the others are kept in the data, they are just not asked.
 */
export function trainedView(o: DrillOpening): DrillOpening {
  const ok = trainableNodeIds(o.tree);
  return { ...o, cards: new Map([...o.cards].filter(([id]) => ok.has(id))) };
}

export function isDueToday(card: DrillCard, now: number): boolean {
  return !isNewCard(card.state) && card.state.due <= endOfLocalDay(now);
}

export function isProblem(card: Pick<DrillCard, 'fails'>): boolean {
  return card.fails >= PROBLEM_FAIL_COUNT;
}

export function countDue(opening: DrillOpening, now: number): number {
  let n = 0;
  for (const c of opening.cards.values()) if (isDueToday(c, now)) n++;
  return n;
}

/**
 * Plan today's drill.
 * - Due cards first, then new cards up to the daily allowance.
 * - Lines are picked greedily: the line covering the most still-uncovered cards wins,
 *   so variants sharing their first moves are not drilled twice.
 */
export function planDrill(openings: DrillOpening[], opts: PlanOptions): DrillPlan {
  const chosenPool = opts.openingIds ? openings.filter((o) => opts.openingIds!.includes(o.id)) : openings;
  const pool = chosenPool.map(trainedView);
  let newAllowance = Math.max(0, opts.newPerDay - opts.newDoneToday);

  // Openings with most due reviews first.
  const ordered = [...pool].sort((a, b) => countDue(b, opts.now) - countDue(a, opts.now));

  const reviewIds = new Map<number, Set<number>>();
  const newIds = new Map<number, Set<number>>();
  for (const o of ordered) {
    const rev = new Set<number>();
    for (const c of o.cards.values()) if (isDueToday(c, opts.now)) rev.add(c.nodeId);
    reviewIds.set(o.id, rev);
  }
  for (const o of ordered) {
    const fresh = new Set<number>();
    const candidates = [...o.cards.values()].filter((c) => isNewCard(c.state)).sort((a, b) => a.nodeId - b.nodeId);
    for (const c of candidates) {
      if (newAllowance <= 0) break;
      fresh.add(c.nodeId);
      newAllowance--;
    }
    newIds.set(o.id, fresh);
  }

  const items: DrillItem[] = [];
  const pick = (o: DrillOpening, targets: Set<number>, others: Set<number>) => {
    const lines = buildLines(o.tree, trainableNodeIds(o.tree));
    const uncovered = new Set(targets);
    const covered = new Set<number>();
    while (uncovered.size > 0) {
      let best = -1;
      let bestCount = 0;
      lines.forEach((line, i) => {
        const count = line.nodes.filter((n) => uncovered.has(n)).length;
        if (count > bestCount) {
          best = i;
          bestCount = count;
        }
      });
      if (best < 0) break;
      const line = lines[best]!;
      // Ask everything on this line that is active and not already asked earlier.
      const ask = new Set<number>();
      for (const n of line.nodes) {
        if ((targets.has(n) || others.has(n)) && !covered.has(n) && !items.some((it) => it.openingId === o.id && it.ask.has(n))) {
          ask.add(n);
        }
      }
      for (const n of ask) {
        uncovered.delete(n);
        covered.add(n);
      }
      const last = Math.max(...line.nodes.map((n, idx) => (ask.has(n) ? idx : -1)));
      const nodes = line.nodes.slice(0, last + 1);
      const reviews = [...ask].filter((n) => reviewIds.get(o.id)!.has(n)).length;
      items.push({ openingId: o.id, nodes, ask, reviews, fresh: ask.size - reviews });
      // never pick the same line twice
      lines.splice(best, 1);
    }
  };

  // Pass 1: lines for due reviews (new cards on those lines ride along).
  for (const o of ordered) pick(o, reviewIds.get(o.id)!, newIds.get(o.id)!);
  // Pass 2: lines for the remaining new cards.
  for (const o of ordered) {
    const left = new Set([...newIds.get(o.id)!].filter((n) => !items.some((it) => it.openingId === o.id && it.ask.has(n))));
    pick(o, left, new Set());
  }

  // Reviews before new cards (stable).
  const sorted = items
    .map((it, i) => ({ it, i }))
    .sort((a, b) => (b.it.reviews > 0 ? 1 : 0) - (a.it.reviews > 0 ? 1 : 0) || a.i - b.i)
    .map((x) => x.it);

  return {
    items: sorted,
    totalReviews: sorted.reduce((s, it) => s + it.reviews, 0),
    totalNew: sorted.reduce((s, it) => s + it.fresh, 0),
  };
}

// ---------------------------------------------------------------------------------------------

export type Step =
  | { kind: 'auto'; node: MoveNodeData; openingId: number }
  | { kind: 'ask'; node: MoveNodeData; openingId: number; revealed: boolean }
  | { kind: 'done' };

export interface ReviewRecord {
  openingId: number;
  nodeId: number;
  rating: RatingName;
  wrongAttempts: number;
  hintUsed: boolean;
  durationMs: number;
  before: CardState;
  after: CardState;
  log: ReviewLogData;
  fails: number;
  wasNew: boolean;
}

export interface AnswerOutcome {
  correct: boolean;
  expected: string;
  comment: string;
  /** Present when this answer produced a grade (first answer on a card). */
  record?: ReviewRecord;
  /**
   * Not the chosen move, but not a hard miss either: a move set aside, or one the engine judges fine. Nothing is graded;
   * the user is asked for the chosen move (`expected`) again.
   */
  gentle?: boolean;
}

export interface SessionSummary {
  total: number;
  correct: number;
  wrong: number;
  records: ReviewRecord[];
  byRating: Record<RatingName, number>;
  failedNodes: { openingId: number; nodeId: number }[];
}


export function sameMove(a: string, b: string): boolean {
  const clean = (s: string) => s.replace(/[+#!?]/g, '');
  return clean(a) === clean(b);
}

/**
 * The user's moves in the same position as this node that are set aside (not the chosen one). They are not
 * right answers in Drill, but they are not hard misses either.
 */
export function setAsideMoves(tree: OpeningTree, nodeId: number): MoveNodeData[] {
  const key = positionKey(tree.nodes[nodeId]!.fenBefore);
  return tree.nodes.filter((n) => isSetAside(n) && positionKey(n.fenBefore) === key);
}

/** Whether `san` is one of the moves set aside in this node's position. */
export function isSetAsideMove(tree: OpeningTree, nodeId: number, san: string): boolean {
  return setAsideMoves(tree, nodeId).some((n) => sameMove(san, n.san));
}

/** Pure state machine for one drill session. The UI feeds it moves and reads the next step. */
export class DrillSession {
  private itemIdx = 0;
  private nodeIdx = 0;
  private revealed = false;
  private wrongAttempts = 0;
  private hintUsed = false;
  /** Nodes already graded in this session. */
  private answered = new Set<number>();
  readonly records: ReviewRecord[] = [];
  private askedTotal: number;
  private askedDone = 0;

  constructor(
    readonly plan: DrillPlan,
    private readonly openings: Map<number, DrillOpening>,
    private readonly retention: number,
  ) {
    this.askedTotal = plan.items.reduce((s, it) => s + it.ask.size, 0);
  }

  get progress() {
    return { done: this.askedDone, total: this.askedTotal };
  }

  /** The opening/tree currently drilled, for UI to render names and positions. */
  get currentOpening(): DrillOpening | undefined {
    const it = this.plan.items[this.itemIdx];
    return it ? this.openings.get(it.openingId) : undefined;
  }

  /** True when a new line starts at the current step (UI resets the board). */
  get atLineStart(): boolean {
    return this.nodeIdx === 0;
  }

  current(): Step {
    for (;;) {
      const item = this.plan.items[this.itemIdx];
      if (!item) return { kind: 'done' };
      const tree = this.openings.get(item.openingId)!.tree;
      const nodeId = item.nodes[this.nodeIdx];
      if (nodeId === undefined) {
        this.itemIdx++;
        this.nodeIdx = 0;
        continue;
      }
      const node = tree.nodes[nodeId]!;
      // A move already answered in this session (as another line's question) is not asked again.
      if (item.ask.has(nodeId) && (this.revealed || !this.answered.has(nodeId))) return { kind: 'ask', node, openingId: item.openingId, revealed: this.revealed };
      return { kind: 'auto', node, openingId: item.openingId };
    }
  }

  /** Consume an automatic move (the UI has played it on the board). */
  advanceAuto(): void {
    const s = this.current();
    if (s.kind === 'auto') this.nodeIdx++;
  }

  /** The user asks for a hint on the current question; the answer will be graded Hard at best. */
  useHint(): void {
    const s = this.current();
    if (s.kind === 'ask' && !this.revealed) this.hintUsed = true;
  }

  /**
   * Submit the user's move (SAN) for the current question. Only the chosen move is right.
   * - The chosen move: right. It gets the grade, and the line goes on.
   * - A move set aside, or one the engine judges fine (`fine`): gentle. Nothing is graded and nothing is revealed;
   *   the user is asked for the chosen move again.
   * - Any other move is wrong: the card is graded Again and the chosen move is revealed; the user must then play it
   *   (no further grading) before the line continues.
   */
  answer(san: string, elapsedMs: number, now: number, fine = false): AnswerOutcome {
    const s = this.current();
    if (s.kind !== 'ask') throw new Error('No question is pending');
    const opening = this.openings.get(s.openingId)!;
    const expected = s.node.san;
    const base = { expected, comment: s.node.comment };

    if (this.revealed) {
      if (!sameMove(san, expected)) return { correct: false, ...base };
      this.finishQuestion();
      return { correct: true, ...base };
    }

    if (sameMove(san, expected)) {
      const rec = this.grade(opening, s.node.id, elapsedMs, now);
      this.plan.items[this.itemIdx]!.ask.delete(s.node.id);
      this.nodeIdx++;
      this.askedDone++;
      this.recount();
      return { correct: true, ...base, record: rec };
    }

    if (isSetAsideMove(opening.tree, s.node.id, san) || fine) return { correct: false, gentle: true, ...base };

    this.wrongAttempts++;
    const rec = this.grade(opening, s.node.id, elapsedMs, now);
    this.revealed = true;
    return { correct: false, ...base, record: rec };
  }

  /** Grade one node on this question's timing and hints. Nodes without a card (not trained) are not graded. */
  private grade(opening: DrillOpening, nodeId: number, elapsedMs: number, now: number): ReviewRecord | undefined {
    this.answered.add(nodeId);
    const card = opening.cards.get(nodeId);
    if (!card) return undefined;
    const rating = gradeAnswer({ wrongAttempts: this.wrongAttempts, hintUsed: this.hintUsed, elapsedMs });
    const result = reviewCard(card.state, rating, now, this.retention);
    const fails = card.fails + (rating === 'again' ? 1 : 0);
    const rec: ReviewRecord = {
      openingId: opening.id,
      nodeId,
      rating,
      wrongAttempts: this.wrongAttempts,
      hintUsed: this.hintUsed,
      durationMs: Math.round(elapsedMs),
      before: card.state,
      after: result.card,
      log: result.log,
      fails,
      wasNew: isNewCard(card.state),
    };
    this.records.push(rec);
    // Reflect the new state so later planning in this session sees it.
    card.state = result.card;
    card.fails = fails;
    return rec;
  }

  private finishQuestion() {
    this.revealed = false;
    this.wrongAttempts = 0;
    this.hintUsed = false;
    this.askedDone++;
    this.nodeIdx++;
    this.recount();
  }

  /** Questions still to come, counted from the current step. */
  private recount() {
    let total = this.askedDone;
    this.plan.items.forEach((item, i) => {
      if (i < this.itemIdx) return;
      item.nodes.forEach((n, k) => {
        if (i === this.itemIdx && k < this.nodeIdx) return;
        if (item.ask.has(n) && !this.answered.has(n)) total++;
      });
    });
    this.askedTotal = total;
  }

  summary(): SessionSummary {
    const byRating: Record<RatingName, number> = { again: 0, hard: 0, good: 0, easy: 0 };
    for (const r of this.records) byRating[r.rating]++;
    const wrong = this.records.filter((r) => r.rating === 'again');
    return {
      total: this.records.length,
      correct: this.records.length - wrong.length,
      wrong: wrong.length,
      records: this.records,
      byRating,
      failedNodes: wrong.map((r) => ({ openingId: r.openingId, nodeId: r.nodeId })),
    };
  }
}

export interface ProblemEntry {
  openingId: number;
  openingName: string;
  nodeId: number;
  fails: number;
}

export function findProblems(openings: DrillOpening[]): ProblemEntry[] {
  const out: ProblemEntry[] = [];
  for (const o of openings.map(trainedView)) {
    for (const c of o.cards.values()) {
      if (isProblem(c)) out.push({ openingId: o.id, openingName: o.name, nodeId: c.nodeId, fails: c.fails });
    }
  }
  return out.sort((a, b) => b.fails - a.fails);
}
