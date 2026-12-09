import { describe, expect, it } from 'vitest';
import { displaySan } from '../src/core/figurines';

const S = {
  outline: { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' },
  filled: { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' },
};

describe('displaySan', () => {
  it('letters: the move is unchanged', () => {
    expect(displaySan('Nf3', 'letters')).toBe('Nf3');
    expect(displaySan('Qxd5+', 'letters')).toBe('Qxd5+');
  });
  it('outline: the piece letter becomes the hollow symbol, the rest stays', () => {
    expect(displaySan('Nf3', 'outline')).toBe(`${S.outline.N}︎f3`);
    expect(displaySan('Qxd5+', 'outline')).toBe(`${S.outline.Q}︎xd5+`);
    expect(displaySan('Kg1', 'outline')).toBe(`${S.outline.K}︎g1`);
  });
  it('filled: the same moves with the filled symbols', () => {
    expect(displaySan('Bb5', 'filled')).toBe(`${S.filled.B}︎b5`);
  });
  it('pawn moves and captures without a letter are unchanged', () => {
    expect(displaySan('e4', 'outline')).toBe('e4');
    expect(displaySan('exd5', 'filled')).toBe('exd5');
  });
  it('a promotion symbol is replaced too', () => {
    expect(displaySan('e8=Q+', 'outline')).toBe(`e8=${S.outline.Q}︎+`);
  });
  it('castling is unchanged', () => {
    expect(displaySan('O-O-O', 'filled')).toBe('O-O-O');
  });
});
