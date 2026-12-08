import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { otherColor, viewOrientation } from '../core/colors';
import type { SideWhy } from '../core/colors';
import { isColor } from '../core/colors';
import type { Color } from '../core/types';
import { useApp } from './app';
import { Board } from './Board';
import { useKeys } from './hooks';

/** The colour the user wants to play in an opening family; remembered per family on this computer. */
export function useColorChoice(family: string, fallback: Color): [Color, (c: Color) => void] {
  const { repos } = useApp();
  const [color, setColor] = useState<Color>(fallback);
  useEffect(() => {
    let alive = true;
    void repos.settings.getRaw(`color:${family}`).then((v) => {
      if (alive && isColor(v)) setColor(v);
    });
    return () => {
      alive = false;
    };
  }, [repos, family]);
  const choose = useCallback(
    (c: Color) => {
      setColor(c);
      void repos.settings.setRaw(`color:${family}`, c);
    },
    [repos, family],
  );
  return [color, choose];
}

/** "I want to play: White | Black". */
export function ColorPicker({ value, onChange, suggested, name }: { value: Color; onChange: (c: Color) => void; suggested?: Color; name?: string }) {
  const { t } = useApp();
  const lc = (c: Color) => t(c === 'white' ? 'whiteLc' : 'blackLc');
  return (
    <div className="color-picker" data-testid="color-picker">
      <span className="color-picker-label" id="color-picker-label">
        {t('iPlay')}
      </span>
      <div className="segmented big" role="group" aria-labelledby="color-picker-label">
        {(['white', 'black'] as const).map((c) => (
          <button key={c} className={value === c ? 'on' : ''} aria-pressed={value === c} onClick={() => onChange(c)} data-testid={`color-${c}`}>
            <span className={`dot ${c}`} aria-hidden /> {t(c)}
            {suggested === c && <span className="side-tag inline" data-testid="side-suggested">{t('sideSuggestedTag')}</span>}
          </button>
        ))}
      </div>
      {suggested && name && (
        <p className="muted small side-why" data-testid="side-why">
          {t('sideWhyOpening', { name, side: lc(suggested), other: lc(otherColor(suggested)) })}
        </p>
      )}
    </div>
  );
}

/** "You play White": always visible next to the board; clickable where the side can be changed. */
export function ColorBadge({ color, onClick }: { color: Color; onClick?: () => void }) {
  const { t } = useApp();
  const text = t(color === 'white' ? 'youPlayWhite' : 'youPlayBlack');
  const inner = (
    <>
      <span className={`dot ${color}`} aria-hidden /> {text}
    </>
  );
  return onClick ? (
    <button className="color-badge clickable" onClick={onClick} title={t('changeSideHint')} data-testid="color-badge" data-color={color}>
      {inner}
    </button>
  ) : (
    <span className="color-badge" data-testid="color-badge" data-color={color}>
      {inner}
    </span>
  );
}

/**
 * Flip the board for a moment (button or the F key). Nothing is saved: the view starts again when the page is left.
 * Returns the side to show the board from, and the button.
 */
export function useFlip(saved: Color): { orientation: Color; flipped: boolean; button: ReactElement } {
  const { t } = useApp();
  const [flipped, setFlipped] = useState(false);
  useKeys({ f: () => setFlipped((f) => !f) }, []);
  const button = (
    <button className="btn ghost small" onClick={() => setFlipped((f) => !f)} aria-pressed={flipped} title={`${t('flipBoard')} (F)`} data-testid="flip-board">
      ⇅ {t('flipBoard')} <kbd>F</kbd>
    </button>
  );
  return { orientation: viewOrientation(saved, flipped), flipped, button };
}

/** The line above a board: which side you play, and the flip button. */
export function BoardBar({ color, onChangeSide, flip }: { color: Color; onChangeSide?: () => void; flip: ReactElement }) {
  return (
    <div className="board-bar">
      <ColorBadge color={color} onClick={onChangeSide} />
      {flip}
    </div>
  );
}

/** "Which side do you want to play?": two big choices with a little board each, and the app's suggestion with the reason. Nothing is preselected. */
export function SideChoice({ value, suggested, why, fen, compact, onChange }: { value: Color | null; suggested?: Color; why: SideWhy; fen: string; compact?: boolean; onChange: (c: Color) => void }) {
  const { t } = useApp();
  const lc = (c: Color) => t(c === 'white' ? 'whiteLc' : 'blackLc');
  const reason =
    why.kind === 'opening' && suggested
      ? t('sideWhyOpening', { name: why.name, side: lc(suggested), other: lc(otherColor(suggested)) })
      : why.kind === 'orientation' && suggested
        ? t('sideWhyOrientation', { side: lc(suggested) })
        : t('sideWhyNone');
  return (
    <div className="side-question" data-testid="side-question" data-chosen={value ?? ''}>
      <div className="side-choice" role="radiogroup" aria-label={t('sideQuestion')}>
        {(['white', 'black'] as const).map((c) => (
          <button key={c} className={`side-option ${value === c ? 'on' : ''} ${compact ? 'compact' : ''}`} role="radio" aria-checked={value === c} onClick={() => onChange(c)} data-testid={`side-${c}`}>
            {suggested === c && <span className="side-tag" data-testid="side-suggested">{t('sideSuggestedTag')}</span>}
            <Board fen={fen} orientation={c} mini animate={false} />
            <strong>
              <span className={`dot ${c}`} aria-hidden /> {t(c)}
            </strong>
          </button>
        ))}
      </div>
      <p className="muted small side-why" data-testid="side-why">
        {reason}
      </p>
    </div>
  );
}
