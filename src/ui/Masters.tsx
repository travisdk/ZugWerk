import { useState } from 'react';
import { isRateLimited } from '../core/lichess';
import type { MasterGameRef } from '../core/lichess';
import { loadMasterPgn, mastersNeedLogin, mastersQuery, playerLine, resultOf, startNodeFor, summarizeGame } from '../core/masters';
import { parseViewGame } from '../core/gameViewer';
import type { StarredMaster } from '../data/repositories';
import type { Color } from '../core/types';
import { GameReplay } from './GameView';
import { useApp } from './app';
import { Page } from './components';
import { useAsync } from './hooks';

/** Which friendly text to show for a failed request: never a status code or a URL. */
const failureKey = (err: unknown): 'mastersRateLimited' | 'mastersFailed' => (isRateLimited(err) ? 'mastersRateLimited' : 'mastersFailed');

/** Saved masters, and the game that goes with them. */
function starredFromPgn(id: string, pgn: string): Omit<StarredMaster, 'savedAt'> | undefined {
  const s = summarizeGame(pgn);
  if (!s) return undefined;
  return { id, pgn, white: s.white, black: s.black, whiteRating: s.whiteRating, blackRating: s.blackRating, year: s.year, result: s.result };
}

function StarToggle({ id, starred, getPgn, onChange }: { id: string; starred: boolean; getPgn?: () => Promise<string>; onChange: () => void }) {
  const { repos, t } = useApp();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function toggle() {
    setBusy(true);
    setFailed(false);
    try {
      if (starred) {
        await repos.starredMasters.unstar(id);
      } else {
        const pgn = getPgn ? await getPgn() : undefined;
        const entry = pgn ? starredFromPgn(id, pgn) : undefined;
        if (!entry) throw new Error('no game');
        await repos.starredMasters.star(entry, Date.now());
      }
      onChange();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className={`btn ghost small star ${starred ? 'on' : ''}`}
        aria-pressed={starred}
        onClick={() => void toggle()}
        disabled={busy}
        data-testid="master-star"
      >
        {starred ? t('mastersUnstar') : t('mastersStar')}
      </button>
      {failed && (
        <span className="muted small" role="status">
          {t('mastersGameFailed')}
        </span>
      )}
    </>
  );
}

/** Master games that reached a position: a list, with a button to save each game. Needs a Lichess login. */
export function MastersPage({ fen }: { fen: string }) {
  const { t, repos, api, makeExplorer, authState, auth, go, version, bump } = useApp();
  const signedIn = !mastersNeedLogin(authState.phase);
  const [attempt, setAttempt] = useState(0);
  const list = useAsync(
    () => (signedIn ? makeExplorer().query(mastersQuery(fen)).then((r) => r.topGames) : Promise.resolve(undefined)),
    [fen, signedIn, attempt],
  );
  const starred = useAsync(() => repos.starredMasters.list(), [version]);
  const saved = new Set((starred.data ?? []).map((s) => s.id));

  return (
    <Page title={t('mastersTitle')} subtitle={t('mastersSub')}>
      {!signedIn ? (
        <div className="login-card" data-testid="masters-login">
          <p>{t('mastersLoginNeeded')}</p>
          {authState.phase === 'signing-in' ? (
            <p className="muted small">{t('loginWaiting')}</p>
          ) : (
            <button className="btn primary" onClick={() => void auth.login()} data-testid="masters-login-btn">
              {t('loginButton')}
            </button>
          )}
        </div>
      ) : list.error !== undefined ? (
        <div data-testid="masters-error">
          <p className="muted">{t(failureKey(list.error))}</p>
          <button className="btn" onClick={() => setAttempt((n) => n + 1)} data-testid="masters-retry">
            {t('tryAgain')}
          </button>
        </div>
      ) : list.data === undefined ? (
        <p className="muted" data-testid="masters-loading">
          {t('loading')}
        </p>
      ) : list.data.length === 0 ? (
        <p className="muted" data-testid="masters-none">
          {t('mastersNone')}
        </p>
      ) : (
        <ul className="masters-list" data-testid="masters-list">
          {list.data.map((g: MasterGameRef) => (
            <li key={g.id} className="masters-row" data-testid="master-game">
              <button type="button" className="masters-open" onClick={() => go({ name: 'masterGame', id: g.id, fen })} data-testid="master-open">
                <span>{playerLine(g)}</span>
                <span className="muted small">
                  {[g.year, resultOf(g)].filter((x) => x !== undefined).join(' · ')}
                </span>
              </button>
              <StarToggle
                id={g.id}
                starred={saved.has(g.id)}
                getPgn={() => api.gamePgn(g.id)}
                onChange={bump}
              />
            </li>
          ))}
        </ul>
      )}
      {signedIn && list.data && list.data.length > 0 && <p className="muted small">{t('mastersSaveHint')}</p>}
    </Page>
  );
}

/** One master game, replayed from the position it reached (or from the start). */
export function MasterGamePage({ id, fen, color = 'white', modelLine }: { id: string; fen?: string; color?: Color; modelLine?: boolean }) {
  const { t, repos, api, go, version, bump } = useApp();
  const row = useAsync(() => loadMasterPgn(repos.starredMasters, api, id), [id, version]);
  if (row.error !== undefined) {
    return (
      <Page title={t('mastersGameTitle')}>
        <p className="muted" data-testid="master-game-error">
          {t(failureKey(row.error))}
        </p>
      </Page>
    );
  }
  if (!row.data) return <main className="page" />;
  const game = parseViewGame(row.data.pgn);
  if (!game) {
    return (
      <Page title={t('mastersGameTitle')}>
        <p className="muted" data-testid="game-unreadable">
          {t('gameUnreadable')}
        </p>
      </Page>
    );
  }
  const start = fen ? startNodeFor(game, fen) : 0;
  const pgn = row.data.pgn;
  // from the model games of a line: the move where the game left the line is marked (none when the game ends there)
  const startNode = game.nodes[start]!;
  const leftAt = modelLine && start > 0 && startNode.children.length > 0 ? startNode.ply + 1 : null;
  return (
    <>
      {fen && !modelLine && (
        <div className="row-actions">
          <button className="btn ghost small" onClick={() => go({ name: 'masters', fen })} data-testid="master-back">
            {t('mastersBack')}
          </button>
        </div>
      )}
      <GameReplay
        row={{ pgn, color, result: '*', opening: '', deviationPly: leftAt }}
        startNode={start}
        leftNote={modelLine ? t('modelLeftHere') : undefined}
        extra={<StarToggle id={id} starred={row.data.starred} onChange={bump} getPgn={async () => pgn} />}
      />
    </>
  );
}

/** One game from the user's own collection. */
export function LibraryGamePage({ id, fen }: { id: number; fen?: string }) {
  const { t, repos, version } = useApp();
  const row = useAsync(() => repos.library.gamePgn(id).then((pgn) => pgn ?? null), [id, version]);
  if (row.data === undefined) return <main className="page" />;
  if (row.data === null) {
    return (
      <Page title={t('gameViewTitle')}>
        <p className="muted" data-testid="game-missing">
          {t('gameNotFound')}
        </p>
      </Page>
    );
  }
  const game = parseViewGame(row.data);
  if (!game) {
    return (
      <Page title={t('gameViewTitle')}>
        <p className="muted" data-testid="game-unreadable">
          {t('gameUnreadable')}
        </p>
      </Page>
    );
  }
  return <GameReplay row={{ pgn: row.data, color: 'white', result: '*', opening: '', deviationPly: null }} startNode={fen ? startNodeFor(game, fen) : 0} />;
}
