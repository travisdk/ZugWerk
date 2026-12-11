/**
 * Today's plan: what is waiting in the repertoire, in the order Drill works through it (due repetitions first,
 * then new moves within the daily limit, then tactics). Pure: the UI only shows the numbers.
 */
import { isProblem } from './drill';
import type { DrillOpening } from './drill';
import { trainableNodeIds } from './repertoireChoice';
import { buildLines } from './tree';
import { isNewCard } from './srs';

export interface PlanInput {
  /** Trained cards due today or earlier. */
  dueToday: number;
  /** Trained cards never reviewed yet. */
  newCards: number;
  /** The daily limit for new moves (Settings). */
  newPerDay: number;
  /** New moves already started today. */
  newDoneToday: number;
  /** Tactics puzzles that are due and within the daily tactics limit. */
  tactics: number;
}

export interface TodayPlan {
  /** Repetitions to do today. */
  reviews: number;
  /** New moves to start today, within the limit. */
  newMoves: number;
  /** New moves waiting beyond today's limit: what "continue anyway" would offer. */
  extraNew: number;
  tactics: number;
  /** Everything planned for today (reviews + new + tactics). */
  total: number;
  done: boolean;
}

export function todayPlan(input: PlanInput): TodayPlan {
  const reviews = Math.max(0, input.dueToday);
  const allowance = Math.max(0, input.newPerDay - input.newDoneToday);
  const newCards = Math.max(0, input.newCards);
  const newMoves = Math.min(newCards, allowance);
  const tactics = Math.max(0, input.tactics);
  const total = reviews + newMoves + tactics;
  return { reviews, newMoves, extraNew: newCards - newMoves, tactics, total, done: total === 0 };
}

/** A line of the repertoire, as the user sees it: new, being learned, stuck, or known. */
export type LineStatus = 'new' | 'learning' | 'stuck' | 'known';

/**
 * The status of one line (its user moves' cards). Stuck wins: a move failed often enough is the thing to show.
 * A line is known when every one of its moves is memorised (the same bar the opening page counts with).
 */
export function lineStatus(o: DrillOpening, nodes: number[]): LineStatus {
  const cards = nodes.filter((n) => o.tree.nodes[n]!.isUserMove).map((n) => o.cards.get(n));
  if (cards.some((c) => c && isProblem(c))) return 'stuck';
  if (cards.every((c) => !c || isNewCard(c.state))) return 'new';
  if (cards.every((c) => c && c.state.state === 2 && c.state.scheduledDays >= 7)) return 'known';
  return 'learning';
}

/** Every trainable line of an opening with its status, in the order the lines are shown. */
export function lineStatuses(o: DrillOpening): { nodes: number[]; status: LineStatus }[] {
  return buildLines(o.tree, trainableNodeIds(o.tree)).map((l) => ({ nodes: l.nodes, status: lineStatus(o, l.nodes) }));
}
