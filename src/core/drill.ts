import { PROBLEM_FAIL_COUNT } from './config';
import { gradeAnswer } from './grading';
import { endOfLocalDay, isNewCard, reviewCard } from './srs';
import type { CardState, RatingName, ReviewLogData } from './srs';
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
  const pool = opts.openingIds ? openings.filter((o) => opts.openingIds!.includes(o.id)) : openings;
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
    const lines = buildLines(o.tree);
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
  /** Right, but another move of the user's repertoire in this position was played. */
  alternative?: boolean;
  /** Another question at this position follows: the user can also play the other repertoire move(s). */
  more?: boolean;
}

export interface SessionSummary {
  total: number;
  correct: number;
  wrong: number;
  records: ReviewRecord[];
  byRating: Record<RatingName, number>;
  failedNodes: { openingId: number; nodeId: number }[];
}

const epdKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

function sameMove(a: string, b: string): boolean {
  const clean = (s: string) => s.replace(/[+#!?]/g, '');
  return clean(a) === clean(b);
}

/**
 * Every user move in the same position as this node (same board, same side to move), within the opening.
 * Includes the node itself. Covers sibling variations and moves reached by transposition.
 */
export function repertoireAlternatives(tree: OpeningTree, nodeId: number): MoveNodeData[] {
  const key = epdKey(tree.nodes[nodeId]!.fenBefore);
  return tree.nodes.filter((n) => n.isUserMove && n.parent !== null && epdKey(n.fenBefore) === key);
}

/** The continuation from `from`: at each branch the child holding the most remaining asks, else the first child. */
function continuationFrom(tree: OpeningTree, from: number, asks: Set<number>): number[] {
  const countBelow = (id: number): number => tree.nodes[id]!.children.reduce((s, k) => s + countBelow(k), asks.has(id) ? 1 : 0);
  const out: number[] = [];
  for (let cur = from; ; ) {
    out.push(cur);
    const kids = tree.nodes[cur]!.children;
    if (kids.length === 0) return out;
    let best = kids[0]!;
    let bestCount = -1;
    for (const k of kids) {
      const c = countBelow(k);
      if (c > bestCount) {
        best = k;
        bestCount = c;
      }
    }
    cur = best;
  }
}

/** Pure state machine for one drill session. The UI feeds it moves and reads the next step. */
export class DrillSession {
  private itemIdx = 0;
  private nodeIdx = 0;
  private revealed = false;
  private wrongAttempts = 0;
  private hintUsed = false;
  /** Further questions at the current position, after the first right answer there ("Can you also play the other one?"). */
  private pending: number[] = [];
  /** Nodes already graded or accepted in this session. */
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
      if (this.pending.length > 0) {
        return { kind: 'ask', node: tree.nodes[this.pending[0]!]!, openingId: item.openingId, revealed: this.revealed };
      }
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
   * Submit the user's move (SAN) for the current question.
   * - The expected move, or another move of the user's repertoire in the same position, is right.
   *   The move played gets the grade; the expected move's card is left as it is.
   * - Any other move is wrong: the card is graded Again and the right move is revealed;
   *   the user must then play it (no further grading) before the line continues.
   */
  answer(san: string, elapsedMs: number, now: number): AnswerOutcome {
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

    const ok = sameMove(san, expected);
    const alt = ok ? undefined : repertoireAlternatives(opening.tree, s.node.id).find((n) => n.id !== s.node.id && sameMove(san, n.san));
    if (!ok && !alt) {
      this.wrongAttempts++;
      const rec = this.grade(opening, s.node.id, elapsedMs, now);
      this.revealed = true;
      return { correct: false, ...base, record: rec };
    }

    const chosen = alt ?? s.node;
    const isMain = this.pending.length === 0;
    const rec = this.grade(opening, chosen.id, elapsedMs, now);
    const alternative = chosen.id !== s.node.id;

    if (!isMain) {
      // A further question at this position: the answer is done, the line continues afterwards.
      this.pending.shift();
      this.askedDone++;
      this.recount();
      return { correct: true, ...base, record: rec, alternative, more: this.pending.length > 0 };
    }

    // The first right answer at this position: the line continues with the move played.
    const item = this.plan.items[this.itemIdx]!;
    const tree = opening.tree;
    if (alternative) {
      const prefix = item.nodes.slice(0, this.nodeIdx);
      const remaining = new Set([...item.ask].filter((n) => n !== s.node.id && n !== chosen.id));
      const tail = continuationFrom(tree, chosen.id, remaining);
      let last = -1;
      tail.forEach((n, k) => {
        if (remaining.has(n)) last = k;
      });
      item.nodes = [...prefix, ...tail.slice(0, Math.max(last, 0) + 1)];
      item.ask.delete(s.node.id);
    }
    item.ask.delete(chosen.id);

    // Other repertoire moves here that are due today are asked next, before the line goes on.
    const extras = repertoireAlternatives(tree, s.node.id)
      .filter((n) => n.id !== chosen.id && !this.answered.has(n.id))
      .filter((n) => {
        const card = opening.cards.get(n.id);
        return card !== undefined && isDueToday(card, now);
      })
      .map((n) => n.id);
    this.pending = extras;
    if (extras.length === 0) this.nodeIdx++;
    this.askedDone++;
    this.recount();
    return { correct: true, ...base, record: rec, alternative, more: extras.length > 0 };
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
    if (this.pending.length > 0) this.pending.shift();
    else this.nodeIdx++;
    this.recount();
  }

  /** Questions still to come, counted from the current step. */
  private recount() {
    let total = this.askedDone + this.pending.length;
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
  for (const o of openings) {
    for (const c of o.cards.values()) {
      if (isProblem(c)) out.push({ openingId: o.id, openingName: o.name, nodeId: c.nodeId, fails: c.fails });
    }
  }
  return out.sort((a, b) => b.fails - a.fails);
}
