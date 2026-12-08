import { playLine, playUci, scoreValue } from './engine';
import type { Engine, EngineScore } from './engine';
import { positionFromFen } from './chessutil';
import type { Color } from './types';

/** A move that costs less than this (centipawns) compared with the repertoire move is "also fine". */
export const FINE_MARGIN_CP = 35;
/** A loss this big without winning material or a mate is described as a strong attack. */
export const ATTACK_LOSS_CP = 150;
/** Search depth for the two evaluations. */
export const WHY_DEPTH = 12;
/** The animation shows the opponent's best reply and 2 to 4 more moves. */
export const WHY_MIN_MOVES = 3;
export const WHY_MAX_MOVES = 5;

export type Reason =
  | { kind: 'mate'; moves: number }
  | { kind: 'pawn' }
  | { kind: 'some' }
  | { kind: 'piece' }
  | { kind: 'much' }
  | { kind: 'castling' }
  | { kind: 'attack' }
  | { kind: 'worse' };

export interface WhyResult {
  /** `fine`: the user's move is about as good as the repertoire move. `bad`: it costs something. */
  verdict: 'fine' | 'bad';
  /** Why it is bad, most important first (at most two). Empty when fine. */
  reasons: Reason[];
  /** Centipawns lost compared with the repertoire move (never shown as a number by default). */
  lossCp: number;
  /** The moves to play out: the user's move, then the opponent's best reply and a few more. */
  line: { ucis: string[]; sans: string[]; fens: string[] };
}

const VALUE: Record<string, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

/** Material of `color` minus material of the other side, in pawns. */
export function materialBalance(fen: string, color: Color): number {
  const board = positionFromFen(fen).board;
  let sum = 0;
  for (const [, piece] of board) sum += (piece.color === color ? 1 : -1) * (VALUE[piece.role] ?? 0);
  return sum;
}

/** Number of castling rights `color` still has (0 to 2). */
export function castlingRights(fen: string, color: Color): number {
  const field = fen.split(' ')[2] ?? '-';
  const letters = color === 'white' ? /[KQ]/g : /[kq]/g;
  return (field.match(letters) ?? []).length;
}

/** What a change in material (pawns, negative = the user lost material) means in words. */
export function materialReason(delta: number): Reason | undefined {
  if (delta <= -5) return { kind: 'much' };
  if (delta <= -3) return { kind: 'piece' };
  if (delta <= -2) return { kind: 'some' };
  if (delta <= -1) return { kind: 'pawn' };
  return undefined;
}

const sideToMove = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/** What the position is worth to the player who just moved, given the opponent's analysis (no legal reply: mate or stalemate). */
function valueForMover(fen: string, score: EngineScore | undefined): number {
  if (score) return -scoreValue(score);
  const pos = positionFromFen(fen);
  return pos.isCheck() ? 100_000 : 0;
}

/**
 * Compare the user's (wrong) move with the repertoire move and explain, in plain categories, what goes wrong.
 * The UI turns the reasons into sentences; this function never produces numbers for display.
 */
export async function explainMove(engine: Engine, fen: string, userUci: string, repertoireUci: string, depth = WHY_DEPTH): Promise<WhyResult | undefined> {
  const me = sideToMove(fen);
  const user = playUci(fen, userUci);
  const rep = playUci(fen, repertoireUci);
  if (!user || !rep) return undefined;

  const afterUser = await engine.analyse(user.fen, { depth });
  const afterRep = await engine.analyse(rep.fen, { depth });
  const userValue = valueForMover(user.fen, afterUser.lines[0]?.score);
  const repValue = valueForMover(rep.fen, afterRep.lines[0]?.score);
  const lossCp = Math.max(0, repValue - userValue);

  const pv = afterUser.lines[0]?.pv ?? [];
  const shown = Math.min(pv.length, WHY_MAX_MOVES);
  const played = playLine(user.fen, pv.slice(0, Math.max(shown, Math.min(pv.length, WHY_MIN_MOVES))));
  const line = {
    ucis: [user.uci, ...played.ucis],
    sans: [user.san, ...played.sans],
    fens: [user.fen, ...played.fens],
  };

  if (lossCp <= FINE_MARGIN_CP) return { verdict: 'fine', reasons: [], lossCp, line };

  const reasons: Reason[] = [];
  const oppScore = afterUser.lines[0]?.score;
  if (oppScore?.mate !== undefined && oppScore.mate > 0) {
    reasons.push({ kind: 'mate', moves: oppScore.mate });
  } else {
    // Material over the whole variation, judged after the user's move so that exchanges have settled.
    const whole = playLine(user.fen, pv);
    const settled = whole.fens.length - (whole.fens.length % 2);
    const endFen = settled > 0 ? whole.fens[settled - 1]! : user.fen;
    const delta = materialBalance(endFen, me) - materialBalance(fen, me);
    const lostMaterial = materialReason(delta);
    if (lostMaterial) reasons.push(lostMaterial);

    const lostCastling = castlingRights(endFen, me) < castlingRights(fen, me);
    const castledItself = [user.san, ...whole.sans.filter((_, i) => i % 2 === 1)].some((s) => s.startsWith('O-O'));
    if (lostCastling && !castledItself) reasons.push({ kind: 'castling' });

    if (reasons.length === 0) reasons.push({ kind: lossCp >= ATTACK_LOSS_CP ? 'attack' : 'worse' });
  }
  return { verdict: 'bad', reasons: reasons.slice(0, 2), lossCp, line };
}
