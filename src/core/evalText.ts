import { whiteScore } from './engine';
import type { EngineScore } from './engine';
import type { Key } from '../i18n';

/** Pawn-sized steps (centipawns, seen from White) between the words used for an evaluation. */
export const EVAL_EQUAL_CP = 30;
export const EVAL_SLIGHT_CP = 90;
export const EVAL_CLEAR_CP = 250;

export type EvalWord = 'equal' | 'slight' | 'better' | 'winning' | 'mate';

export interface EvalDescription {
  /** Who is ahead; undefined when the position is level. */
  side?: 'white' | 'black';
  word: EvalWord;
  /** Translation key for the plain-words sentence. */
  key: Key;
  /** Moves to mate when it is a forced mate. */
  mateIn?: number;
}

/** An evaluation in plain words ("White is slightly better"), from a score for the side to move in `fen`. */
export function describeEval(fen: string, score: EngineScore): EvalDescription {
  const w = whiteScore(fen, score);
  if (w.mate !== undefined && w.mate !== 0) {
    const side = w.mate > 0 ? 'white' : 'black';
    return { side, word: 'mate', key: side === 'white' ? 'evalMateWhite' : 'evalMateBlack', mateIn: Math.abs(w.mate) };
  }
  const cp = w.cp ?? 0;
  const a = Math.abs(cp);
  if (a < EVAL_EQUAL_CP) return { word: 'equal', key: 'evalEqual' };
  const side = cp > 0 ? 'white' : 'black';
  const word: EvalWord = a < EVAL_SLIGHT_CP ? 'slight' : a < EVAL_CLEAR_CP ? 'better' : 'winning';
  const keys: Record<'white' | 'black', Record<'slight' | 'better' | 'winning', Key>> = {
    white: { slight: 'evalSlightWhite', better: 'evalBetterWhite', winning: 'evalWinningWhite' },
    black: { slight: 'evalSlightBlack', better: 'evalBetterBlack', winning: 'evalWinningBlack' },
  };
  return { side, word, key: keys[side][word as 'slight' | 'better' | 'winning'] };
}

/** The number for the Advanced view: pawns with a sign (+0.35), or "#3" for a mate. */
export function scoreNumber(fen: string, score: EngineScore): string {
  const w = whiteScore(fen, score);
  if (w.mate !== undefined) return `${w.mate > 0 ? '+' : '-'}M${Math.abs(w.mate)}`;
  const pawns = (w.cp ?? 0) / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}`;
}
