import { Rating, State, createEmptyCard, fsrs, generatorParameters } from 'ts-fsrs';
import type { Card, Grade } from 'ts-fsrs';

export type RatingName = 'again' | 'hard' | 'good' | 'easy';

/** Plain, JSON/SQL friendly FSRS card state. */
export interface CardState {
  /** Due time, ms since epoch. */
  due: number;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  /** 0 New, 1 Learning, 2 Review, 3 Relearning */
  state: number;
  lastReview: number | null;
}

export interface ReviewLogData {
  rating: RatingName;
  stateBefore: number;
  due: number;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  reviewedAt: number;
}

const RATING: Record<RatingName, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

export function newCardState(now: number): CardState {
  return fromCard(createEmptyCard(new Date(now)));
}

export function isNewCard(c: CardState): boolean {
  return c.reps === 0 && c.state === State.New;
}

function fromCard(c: Card): CardState {
  return {
    due: c.due.getTime(),
    stability: c.stability,
    difficulty: c.difficulty,
    scheduledDays: c.scheduled_days,
    learningSteps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    lastReview: c.last_review ? c.last_review.getTime() : null,
  };
}

function toCard(c: CardState): Card {
  return {
    due: new Date(c.due),
    stability: c.stability,
    difficulty: c.difficulty,
    scheduled_days: c.scheduledDays,
    learning_steps: c.learningSteps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state as State,
    last_review: c.lastReview === null ? undefined : new Date(c.lastReview),
  };
}

/**
 * Schedule one review with FSRS.
 * Short-term (same-day) learning steps are off: every graded card gets a whole-day interval,
 * so a card you just practised never shows up as "due" again an hour later.
 */
export function reviewCard(
  card: CardState,
  rating: RatingName,
  now: number,
  retention: number,
): { card: CardState; log: ReviewLogData } {
  const f = fsrs(generatorParameters({ request_retention: retention, enable_short_term: false, enable_fuzz: false }));
  const out = f.next(toCard(card), new Date(now), RATING[rating]);
  return {
    card: fromCard(out.card),
    log: {
      rating,
      stateBefore: card.state,
      due: out.log.due.getTime(),
      stability: out.log.stability,
      difficulty: out.log.difficulty,
      scheduledDays: out.log.scheduled_days,
      reviewedAt: now,
    },
  };
}

export function endOfLocalDay(now: number): number {
  const d = new Date(now);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

export function startOfLocalDay(now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
