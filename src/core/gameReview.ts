import type { Engine, EngineScore } from './engine';
import { playUci, scoreValue } from './engine';
import { positionFromFen } from './chessutil';
import type { Color } from './types';

/** How much a move loses (centipawns) before it is called an inaccuracy, a mistake or a blunder. */
export const INACCURACY_CP = 50;
export const MISTAKE_CP = 130;
export const BLUNDER_CP = 300;
/** Evaluations are cut at this many centipawns before comparing: going from +9 to +6 is not a mistake. */
export const EVAL_CLAMP_CP = 500;
export const REVIEW_DEPTH = 10;

export type MoveKind = 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export function classifyLoss(lossCp: number): MoveKind {
  if (lossCp >= BLUNDER_CP) return 'blunder';
  if (lossCp >= MISTAKE_CP) return 'mistake';
  if (lossCp >= INACCURACY_CP) return 'inaccuracy';
  return 'good';
}

const clamp = (v: number) => Math.max(-EVAL_CLAMP_CP, Math.min(EVAL_CLAMP_CP, v));

/** How much the mover lost: the best they could do (score before) against what they got (score of the position after, for the other side). */
export function moveLoss(bestBefore: EngineScore, bestAfterForOpponent: EngineScore): number {
  const before = clamp(scoreValue(bestBefore));
  const got = clamp(-scoreValue(bestAfterForOpponent));
  return Math.max(0, before - got);
}

export interface ReviewInput {
  san: string;
  uci: string;
  fen: string;
  by: Color;
}

export interface ReviewEntry {
  index: number;
  by: Color;
  san: string;
  loss: number;
  kind: MoveKind;
  /** Best move in the position before (SAN) when it is not the move played. */
  best?: string;
  bestUci?: string;
  /** Score after the move, seen from White. */
  after: EngineScore;
  /** The first moves of the best line, SAN. */
  bestLine: string[];
}

/** The value of a position with no legal moves, for the side to move. */
function terminalScore(fen: string): EngineScore {
  return positionFromFen(fen).isCheckmate() ? { mate: 0 } : { cp: 0 };
}

export interface ReviewOptions {
  depth?: number;
  onProgress?: (done: number, total: number) => void;
  signal?: { aborted: boolean };
}

/** Go through a game with the engine and say how much each move lost. One search per position. */
export async function reviewGame(engine: Engine, startFen: string, moves: readonly ReviewInput[], o: ReviewOptions = {}): Promise<ReviewEntry[] | undefined> {
  const fens = [startFen, ...moves.map((m) => m.fen)];
  const scores: EngineScore[] = [];
  const bests: { move: string; pv: string[] }[] = [];
  for (let i = 0; i < fens.length; i++) {
    if (o.signal?.aborted) return undefined;
    const a = await engine.analyse(fens[i]!, { depth: o.depth ?? REVIEW_DEPTH, multipv: 1, background: true });
    const line = a.lines[0];
    scores.push(line ? line.score : terminalScore(fens[i]!));
    bests.push(line ? { move: line.move, pv: line.pv } : { move: '', pv: [] });
    o.onProgress?.(i + 1, fens.length);
  }
  const out: ReviewEntry[] = [];
  moves.forEach((m, i) => {
    // mate 0 means the side to move is checkmated: a score for the other side of "mated in 0"
    const after = scores[i + 1]!;
    const loss = m.uci === bests[i]!.move ? 0 : moveLoss(scores[i]!, after);
    const bestLine: string[] = [];
    let cur = fens[i]!;
    for (const u of bests[i]!.pv.slice(0, 4)) {
      const p = playUci(cur, u);
      if (!p) break;
      bestLine.push(p.san);
      cur = p.fen;
    }
    const whiteAfter = m.by === 'white' ? { cp: after.cp === undefined ? undefined : -after.cp, mate: after.mate === undefined ? undefined : -after.mate } : after;
    out.push({
      index: i,
      by: m.by,
      san: m.san,
      loss,
      kind: classifyLoss(loss),
      best: m.uci === bests[i]!.move || !bestLine[0] ? undefined : bestLine[0],
      bestUci: m.uci === bests[i]!.move || !bestLine[0] ? undefined : bests[i]!.move,
      after: whiteAfter,
      bestLine,
    });
  });
  return out;
}
