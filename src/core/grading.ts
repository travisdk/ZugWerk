import { GRADE_EASY_MAX_MS, GRADE_HARD_MIN_MS } from './config';
import type { RatingName } from './srs';

export interface AnswerFacts {
  /** The answer was right on the first try (no wrong move, no hint). */
  wrongAttempts: number;
  hintUsed: boolean;
  /** Time from showing the position to the (final) move, in ms. */
  elapsedMs: number;
}

/**
 * Automatic grading. The user never rates themselves:
 * wrong = again, hint or very slow = hard, quick = easy, otherwise good.
 */
export function gradeAnswer(
  facts: AnswerFacts,
  easyMaxMs = GRADE_EASY_MAX_MS,
  hardMinMs = GRADE_HARD_MIN_MS,
): RatingName {
  if (facts.wrongAttempts > 0) return 'again';
  if (facts.hintUsed) return 'hard';
  if (facts.elapsedMs >= hardMinMs) return 'hard';
  if (facts.elapsedMs <= easyMaxMs) return 'easy';
  return 'good';
}
