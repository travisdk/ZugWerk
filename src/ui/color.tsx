import { useCallback, useEffect, useState } from 'react';
import { isColor } from '../core/colors';
import type { Color } from '../core/types';
import { useApp } from './app';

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
export function ColorPicker({ value, onChange }: { value: Color; onChange: (c: Color) => void }) {
  const { t } = useApp();
  return (
    <div className="color-picker" data-testid="color-picker">
      <span className="color-picker-label" id="color-picker-label">
        {t('iPlay')}
      </span>
      <div className="segmented big" role="group" aria-labelledby="color-picker-label">
        {(['white', 'black'] as const).map((c) => (
          <button key={c} className={value === c ? 'on' : ''} aria-pressed={value === c} onClick={() => onChange(c)} data-testid={`color-${c}`}>
            <span className={`dot ${c}`} aria-hidden /> {t(c)}
          </button>
        ))}
      </div>
    </div>
  );
}
