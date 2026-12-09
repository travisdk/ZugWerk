import { useApp } from './app';

/** "Analyse this position" and "Play on from here", wherever there is a board. `ucis` are the moves that lead to it from `startFen`. */
export function PositionActions({ fen, ucis, startFen, compact }: { fen: string; ucis?: string[]; startFen?: string; compact?: boolean }) {
  const { go, t } = useApp();
  const from = startFen && ucis ? { fen: startFen, ucis } : { fen };
  return (
    <div className={`position-actions ${compact ? 'compact' : ''}`} data-testid="position-actions">
      <button className="btn ghost small" onClick={() => go({ name: 'analysis', ...from })} data-testid="analyse-position">
        {t('analysePosition')}
      </button>
      <button className="btn ghost small" onClick={() => go({ name: 'play', ...from })} data-testid="play-from-here">
        {t('playFromHere')}
      </button>
    </div>
  );
}
