import { useRef, useState } from 'react';
import { mastersNeedLogin, playerLine, resultOf } from '../core/masters';
import { loadModelGames, modelGamesKey } from '../core/modelGames';
import type { ModelGamesFound, ModelLine } from '../core/modelGames';
import type { Color } from '../core/types';
import { useApp } from './app';
import { useAsync } from './hooks';

const percent = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
/** The full move a half-move belongs to (half-move 1 and 2 are move 1). */
const moveNumber = (ply: number) => Math.ceil(ply / 2);

/**
 * "Model games" for one line: the master games that followed the line the longest and went well for the user's colour.
 * It looks up only when it is shown, and the answer is kept, so opening the line again does not ask Lichess again.
 */
export function ModelGamesPanel({ line, color }: { line: ModelLine; color: Color }) {
  const { t, repos, makeExplorer, authState, auth, go } = useApp();
  const signedIn = !mastersNeedLogin(authState.phase);
  const [attempt, setAttempt] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const force = useRef(false);
  const key = modelGamesKey(line, color);
  const result = useAsync(async () => {
    if (!signedIn) return undefined;
    const forced = force.current;
    force.current = false;
    return loadModelGames(line, color, {
      explorer: (q) => makeExplorer({ onWait: (ms) => setWaiting(ms > 0) }).query(q),
      store: repos.modelGames,
      force: forced,
    });
  }, [key, signedIn, attempt]);
  const again = (forceNew: boolean) => {
    force.current = forceNew;
    setAttempt((n) => n + 1);
  };

  const data = result.data;
  let body;
  if (!signedIn || data?.state === 'login') {
    body = (
      <div className="login-card" data-testid="model-login">
        <p>{t('modelLoginNeeded')}</p>
        {authState.phase === 'signing-in' ? (
          <p className="muted small">{t('loginWaiting')}</p>
        ) : (
          <button className="btn primary" onClick={() => void auth.login()} data-testid="model-login-btn">
            {t('loginButton')}
          </button>
        )}
      </div>
    );
  } else if (result.error !== undefined || data?.state === 'offline' || data?.state === 'busy') {
    body = (
      <div data-testid="model-error">
        <p className="muted">{t(data?.state === 'busy' ? 'mastersRateLimited' : 'mastersFailed')}</p>
        <button className="btn small" onClick={() => again(false)} data-testid="model-retry">
          {t('tryAgain')}
        </button>
      </div>
    );
  } else if (data === undefined) {
    body = (
      <p className="muted" role="status" data-testid="model-loading">
        {waiting ? t('modelWaiting') : t('modelLoading')}
      </p>
    );
  } else if (data.state === 'none') {
    body = (
      <p className="muted" data-testid="model-none">
        {t('modelNone')}
      </p>
    );
  } else {
    body = <Found found={data} color={color} onOpen={(id) => go({ name: 'masterGame', id, fen: data.fen, color, modelLine: true })} />;
  }

  return (
    <section className="model-games" aria-label={t('modelTitle')} data-testid="model-games">
      <h3>{t('modelTitle')}</h3>
      {body}
      {signedIn && data && (data.state === 'found' || data.state === 'none') && (
        <button className="link-button" onClick={() => again(true)} data-testid="model-refresh">
          {t('modelRefresh')}
        </button>
      )}
    </section>
  );
}

function Found({ found, color, onOpen }: { found: ModelGamesFound; color: Color; onOpen: (id: string) => void }) {
  const { t } = useApp();
  const side = t(color === 'white' ? 'whiteLc' : 'blackLc');
  return (
    <>
      <p data-testid="model-followed">{found.whole ? t('modelFollowedAll') : t('modelFollowedTo', { n: moveNumber(found.followedPlies) })}</p>
      {!found.whole && (
        <p className="muted small" data-testid="model-stops">
          {t('modelStopsAt', { n: moveNumber(found.followedPlies + 1) })}
        </p>
      )}
      <p className="muted" data-testid="model-stats">
        {t('modelStats', {
          n: found.games,
          side,
          win: percent(found.wins, found.games),
          draw: percent(found.draws, found.games),
          loss: percent(found.losses, found.games),
        })}
      </p>
      {found.picks.length > 0 && (
        <ul className="masters-list" data-testid="model-list">
          {found.picks.map((g) => (
            <li key={g.id} className="masters-row" data-testid="model-game">
              <button type="button" className="masters-open" onClick={() => onOpen(g.id)} data-testid="model-open">
                <span>{playerLine(g)}</span>
                <span className="muted small">{[g.year, resultOf(g)].filter((x) => x !== undefined).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
