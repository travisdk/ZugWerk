import { turnOf } from './chessutil';
import type { Color } from './types';

/**
 * Piece letters in move notation: 'letters' (Nf3) or 'symbols' (the piece letter becomes a chess symbol, ♞f3).
 * The symbols are Unicode characters, so no image files are needed. One symbol shape is used for both sides;
 * the colour comes from the chip the symbol is shown on (see the .fig classes in styles.css):
 * white = white symbol with a thin black outline on a white chip, black = a solid black chip.
 */
export type MoveNotation = 'letters' | 'symbols';

const SYMBOLS: Record<string, string> = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' };
/** U+FE0E: keeps the symbol a plain text glyph, not an emoji. */
const TEXT = '︎';

export type SanSegment = { text: string } | { symbol: string };

/** The move split into plain text and piece symbols. Only the leading piece letter and a promotion piece are symbols. */
export function sanSegments(san: string, notation: MoveNotation): SanSegment[] {
  if (notation === 'letters') return [{ text: san }];
  const out: SanSegment[] = [];
  let body = san;
  const lead = /^[KQRBN]/.exec(body);
  if (lead) {
    out.push({ symbol: SYMBOLS[lead[0]]! + TEXT });
    body = body.slice(1);
  }
  for (const part of body.split(/(=[QRBN])/)) {
    if (!part) continue;
    if (/^=[QRBN]$/.test(part)) {
      out.push({ text: '=' }, { symbol: SYMBOLS[part[1]!]! + TEXT });
    } else {
      out.push({ text: part });
    }
  }
  return out;
}

/** The side that played the move, from the position after it. */
export function moverOf(fenAfter: string): Color {
  return turnOf(fenAfter) === 'white' ? 'black' : 'white';
}
