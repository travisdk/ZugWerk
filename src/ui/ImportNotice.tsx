import { useApp } from './app';

/**
 * Shown after a study is added when some of its positions have several moves for the user: the main line's move is
 * chosen, the others are set aside. `onContinue` goes on to the usual next step.
 */
export function ImportNotice({ count, onContinue, onCleanUp }: { count: number; onContinue: () => void; onCleanUp?: () => void }) {
  const { t } = useApp();
  return (
    <div className="panel narrow" data-testid="import-notice">
      <p className="lead" data-testid="import-notice-text">
        {count === 1 ? t('importNoticeOne') : t('importNoticeMany', { n: count })}
      </p>
      <p className="actions">
        {onCleanUp && (
          <button className="btn huge" onClick={onCleanUp} data-testid="import-notice-cleanup">
            {t('cleanupButton')}
          </button>
        )}
        <button className="btn primary huge" onClick={onContinue} data-testid="import-notice-continue">
          {t('importNoticeContinue')}
        </button>
      </p>
    </div>
  );
}
