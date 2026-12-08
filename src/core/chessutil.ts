import { Chess, normalizeMove } from 'chessops/chess';
import type { Position } from 'chessops/chess';
import { parseFen, makeFen } from 'chessops/fen';
import { chessgroundDests } from 'chessops/compat';
import { makeSan, parseSan } from 'chessops/san';
import { parseSquare, makeSquare, makeUci } from 'chessops/util';
import type { Role, SquareName } from 'chessops/types';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function positionFromFen(fen: string): Position {
  const setup = parseFen(fen).unwrap();
  return Chess.fromSetup(setup).unwrap();
}

export function turnOf(fen: string): 'white' | 'black' {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white';
}

/** Legal destinations in chessground format (castling given both ways). */
export function destsOf(fen: string): Map<SquareName, SquareName[]> {
  return chessgroundDests(positionFromFen(fen));
}

export interface PlayedMove {
  san: string;
  uci: string;
  fen: string;
}

/** Interpret a move made on the board (chessground orig/dest) in a position. */
export function playBoardMove(fen: string, orig: string, dest: string, promotion?: Role): PlayedMove | undefined {
  const pos = positionFromFen(fen);
  const from = parseSquare(orig);
  const to = parseSquare(dest);
  if (from === undefined || to === undefined) return undefined;
  const move = normalizeMove(pos, { from, to, promotion });
  if (!pos.isLegal(move)) {
    // pawn reaching the last rank without a promotion piece: default to queen
    const q = normalizeMove(pos, { from, to, promotion: 'queen' });
    if (!pos.isLegal(q)) return undefined;
    return finish(pos, q);
  }
  return finish(pos, move);
}

function finish(pos: Position, move: Parameters<Position['play']>[0]): PlayedMove {
  const san = makeSan(pos, move);
  const uci = makeUci(move);
  pos.play(move);
  return { san, uci, fen: makeFen(pos.toSetup()) };
}

export function needsPromotion(fen: string, orig: string, dest: string): boolean {
  const pos = positionFromFen(fen);
  const from = parseSquare(orig);
  const to = parseSquare(dest);
  if (from === undefined || to === undefined) return false;
  const piece = pos.board.get(from);
  return piece?.role === 'pawn' && (to >> 3 === 0 || to >> 3 === 7);
}

/** Squares a SAN move goes from/to in a position, for drawing arrows. */
export function sanToSquares(fen: string, san: string): { orig: SquareName; dest: SquareName } | undefined {
  const pos = positionFromFen(fen);
  const m = parseSan(pos, san);
  if (!m || !('from' in m)) return undefined;
  let to = m.to;
  // chessops stores castling as king->rook; show the king's two-square move on the board
  const piece = pos.board.get(m.from);
  const target = pos.board.get(m.to);
  if (piece?.role === 'king' && target?.role === 'rook' && target.color === piece.color) {
    to = (m.from & ~7) | (m.to > m.from ? 6 : 2);
  }
  return { orig: makeSquare(m.from), dest: makeSquare(to) };
}

export function applySan(fen: string, san: string): string | undefined {
  const pos = positionFromFen(fen);
  const m = parseSan(pos, san);
  if (!m) return undefined;
  pos.play(m);
  return makeFen(pos.toSetup());
}
