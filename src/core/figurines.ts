/**
 * Piece letters in move notation as symbols (figurine notation): Nf3 -> ♘f3. The symbols are Unicode chess characters,
 * so no image files are needed. The text-presentation selector (U+FE0E) keeps them as plain text glyphs that take the
 * colour of the text, which is the same for both sides; that is why there is no separate black and white set.
 */
export type MoveNotation = 'letters' | 'outline' | 'filled';

const SYMBOLS: Record<Exclude<MoveNotation, 'letters'>, Record<string, string>> = {
  outline: { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' },
  filled: { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' },
};
const TEXT = '︎';

/** The move as shown to the user: the piece letter (first, and after a promotion's '=') replaced by its symbol. */
export function displaySan(san: string, notation: MoveNotation): string {
  if (notation === 'letters') return san;
  const map = SYMBOLS[notation];
  return san
    .replace(/^[KQRBN]/, (p) => map[p]! + TEXT)
    .replace(/=([QRBN])/, (_, p: string) => `=${map[p]!}${TEXT}`);
}
