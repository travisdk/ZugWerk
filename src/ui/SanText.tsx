import { Fragment } from 'react';
import { sanSegments } from '../core/figurines';
import type { MoveNotation } from '../core/figurines';
import type { Color } from '../core/types';

/** A move as shown in a move list. In 'symbols' notation the piece symbol sits on a white or black chip. */
export function SanText({ san, notation, by }: { san: string; notation: MoveNotation; by: Color }) {
  return (
    <>
      {sanSegments(san, notation).map((s, i) =>
        'symbol' in s ? (
          <span key={i} className={`fig fig-${by}`}>
            {s.symbol}
          </span>
        ) : (
          <Fragment key={i}>{s.text}</Fragment>
        ),
      )}
    </>
  );
}
