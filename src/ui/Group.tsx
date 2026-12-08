import { useState } from 'react';
import { getGroup, isUnder, pathOf, suggestColor } from '../core/catalog';
import { PROBLEM_TEXT } from './loginText';
import { isAuthRequired, studySearchUrl, authorUrl } from '../core/lichess';
import type { ExplorerResult } from '../core/lichess';
import { parseChapters } from '../core/pgn';
import { importCandidates, prepareCandidates } from '../data/importer';
import type { StoredChapter } from '../data/repositories';
import { useApp } from './app';
import { ExternalLink, MiniBoard, Page, YouAreIn } from './components';
import { Board } from './Board';
import { useAsync } from './hooks';
import { openExternal } from '../data/http';

const CHILD_LIMIT = 24;

export function GroupPage({ path }: { path: string[] }) {
  const { catalog, t, go } = useApp();
  const group = getGroup(catalog, path);
  const [showAll, setShowAll] = useState(false);
  if (!group) return <Page title={t('notFound')}>{null}</Page>;

  const color = suggestColor(group.opening);
  const kids = showAll ? group.children : group.children.slice(0, CHILD_LIMIT);

  return (
    <Page
      title={group.title}
      subtitle={
        <nav className="crumbs" aria-label="breadcrumb">
          <button className="link-button" onClick={() => go({ name: 'home' })}>
            {t('home')}
          </button>
          {group.path.slice(0, -1).map((_, i) => (
            <span key={i}>
              {' › '}
              <button className="link-button" onClick={() => go({ name: 'group', path: group.path.slice(0, i + 1) })}>
                {group.path[i]}
              </button>
            </span>
          ))}
        </nav>
      }
    >
      <div className="two-col">
        <div className="col-board">
          <Board fen={group.opening.fen} orientation={color} animate={false} testId="group-board" />
          <YouAreIn opening={group.opening} />
          <div className="muted moves-line">{group.opening.pgn}</div>
        </div>
        <div className="col-side">
          <ChaptersSection path={group.path} />
          <ExplorerSection fen={group.opening.fen} />
          <section>
            <button className="btn ghost" onClick={() => void openExternal(studySearchUrl(group.title))} data-testid="find-more">
              {t('findMore')}
            </button>
            <button className="btn ghost" onClick={() => go({ name: 'add' })}>
              {t('addYourOwn')}
            </button>
          </section>
        </div>
      </div>

      {group.children.length > 0 && (
        <section aria-labelledby="variants-h">
          <h2 id="variants-h">{t('variants')}</h2>
          <div className="card-grid variants" data-testid="variants">
            {kids.map((k) => (
              <button key={k.key} className="card family-card" onClick={() => go({ name: 'group', path: k.path })}>
                <MiniBoard fen={k.opening.fen} orientation={color} />
                <div className="card-body">
                  <div className="card-title">{k.path.at(-1)}</div>
                  <div className="card-sub">{k.opening.eco}</div>
                </div>
              </button>
            ))}
          </div>
          {!showAll && group.children.length > CHILD_LIMIT && (
            <button className="btn ghost" onClick={() => setShowAll(true)}>
              {t('showAll', { n: group.children.length })}
            </button>
          )}
        </section>
      )}
    </Page>
  );
}

function ChaptersSection({ path }: { path: string[] }) {
  const { catalog, repos, t, go, version, bump } = useApp();
  const [busy, setBusy] = useState<string | null>(null);

  const { data: chapters } = useAsync(async () => {
    const ids = catalog.openings.filter((o) => isUnder(pathOf(o), path)).map((o) => o.id);
    return repos.studies.chaptersForOpenings(ids, 40);
  }, [path.join('|'), version]);
  const { data: progress } = useAsync(() => repos.studies.progress(), [version]);

  async function learn(ch: StoredChapter) {
    setBusy(ch.id);
    try {
      const parsed = parseChapters(ch.pgn);
      const cands = prepareCandidates(catalog, parsed);
      if (ch.orientation) cands.forEach((c) => (c.color = ch.orientation!));
      const { ids } = await importCandidates(
        repos,
        cands,
        { kind: 'chapter', studyId: ch.studyId, studyTitle: ch.studyTitle, author: ch.author },
        Date.now(),
      );
      bump();
      if (ids[0] !== undefined) go({ name: 'learn', id: ids[0] });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="studies-h">
      <h2 id="studies-h">{t('studies')}</h2>
      {chapters === undefined ? null : chapters.length === 0 ? (
        <p className="muted" data-testid="no-studies">
          {progress && progress.total > progress.ready ? t('stillIndexing') : t('noStudiesYet')}
        </p>
      ) : (
        <ul className="chapter-list" data-testid="chapters">
          {chapters.map((ch) => (
            <li key={ch.id} className="chapter">
              <div className="chapter-info">
                <div className="chapter-title">{ch.name}</div>
                <div className="muted small">
                  {ch.studyTitle} · <ExternalLink href={authorUrl(ch.author)}>{ch.author}</ExternalLink> ·{' '}
                  <ExternalLink href={ch.sourceUrl}>{t('viewOnLichess')}</ExternalLink>
                </div>
              </div>
              <button className="btn primary" disabled={busy === ch.id} onClick={() => void learn(ch)} data-testid="learn-this">
                {t('learnThis')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ExplorerSection({ fen }: { fen: string }) {
  const { api, t, auth, authState } = useApp();
  const { data } = useAsync<{ result?: ExplorerResult; needsLogin?: boolean }>(async () => {
    if (!authState.ready) return { result: undefined };
    try {
      return { result: await api.explorer(fen, 6) };
    } catch (e) {
      return { needsLogin: isAuthRequired(e) };
    }
  }, [fen, authState.ready, authState.rev]);

  if (!data) return null;
  if (!data.result || data.result.moves.length === 0) {
    if (!data.needsLogin) return null; // hidden quietly when it can't be loaded
    const waiting = authState.phase === 'signing-in';
    return (
      <section data-testid="explorer-hint">
        <p className="muted">{t('explorerNeedsLogin')}</p>
        <p>
          {waiting ? (
            <>
              <span className="muted small">{t('loginWaiting')}</span>{' '}
              <button className="btn ghost" onClick={() => void auth.cancelLogin()}>
                {t('cancel')}
              </button>
            </>
          ) : (
            <button className="btn primary" onClick={() => void auth.login()} data-testid="explorer-login">
              {t('loginButton')}
            </button>
          )}
        </p>
        {authState.problem && authState.problem !== 'invalidToken' && (
          <p className="muted small" role="status">
            {t(PROBLEM_TEXT[authState.problem])}
          </p>
        )}
      </section>
    );
  }
  const { result } = data;
  return (
    <section aria-labelledby="explorer-h" data-testid="explorer">
      <h2 id="explorer-h">{t('whatIsPlayed')}</h2>
      <table className="explorer">
        <tbody>
          {result.moves.map((m) => (
            <tr key={m.uci}>
              <th scope="row">{m.san}</th>
              <td className="share">{Math.round((m.total / Math.max(1, result.total)) * 100)}%</td>
              <td className="bars" title={`${m.white} / ${m.draws} / ${m.black}`}>
                <span className="bar w" style={{ flex: m.white }} />
                <span className="bar d" style={{ flex: m.draws }} />
                <span className="bar b" style={{ flex: m.black }} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">{t('explorerSource')}</p>
    </section>
  );
}
