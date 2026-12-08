import { useEffect, useRef, useState } from 'react';
import { Cancelled } from '../core/explorer';
import { applyAdded, fillAll, fillGap, findGaps } from '../core/gaps';
import type { Gap } from '../core/gaps';
import { DEFAULT_SPEEDS, levelOf } from '../core/levels';
import { isAuthRequired } from '../core/lichess';
import { RepertoireBuilder } from '../core/repertoireBuilder';
import type { OpeningTree } from '../core/types';
import { lookupWiki } from '../core/wikibooks';
import { addGapNodes, parseBuildChoices } from '../data/builtRepertoire';
import type { UserOpeningRow } from '../data/repositories';
import { loadWikiIndex } from '../data/wikibooks';
import { useApp } from './app';

/** "Gaps in your repertoire": positions that come up often at the player's level where the repertoire has no answer. */
export function GapsSection({ row, tree }: { row: UserOpeningRow; tree: OpeningTree }) {
  const { settings, t, auth, authState, makeExplorer, engine, repos, bump } = useApp();
  const choices = parseBuildChoices(row.buildOpts);
  const level = levelOf(settings.playerLevel);
  const ratings = choices?.ratings ?? level.ratings;
  const speeds = choices?.speeds ?? DEFAULT_SPEEDS;
  const range = choices ? `${Math.min(...ratings)}+` : level.range;
  const [phase, setPhase] = useState<'idle' | 'searching' | 'done' | 'error'>('idle');
  const [checked, setChecked] = useState(0);
  const [gaps, setGaps] = useState<Gap[]>([]);
  const [filling, setFilling] = useState<number | 'all' | undefined>();
  const [message, setMessage] = useState<string | undefined>();
  const signal = useRef({ aborted: false });
  const current = useRef(tree);
  current.current = tree;
  useEffect(() => () => void (signal.current.aborted = true), []);

  const signedIn = authState.phase === 'in';

  async function find() {
    signal.current = { aborted: false };
    setPhase('searching');
    setChecked(0);
    setMessage(undefined);
    try {
      const found = await findGaps(current.current, makeExplorer({ signal: signal.current }), { ratings, speeds, signal: signal.current, onProgress: setChecked });
      setGaps(found);
      setPhase('done');
    } catch (e) {
      if (e instanceof Cancelled) setPhase('idle');
      else setPhase(isAuthRequired(e) ? 'idle' : 'error');
    }
  }

  async function makeBuilder() {
    const wiki = await loadWikiIndex();
    signal.current = { aborted: false };
    return new RepertoireBuilder({ explorer: makeExplorer({ signal: signal.current }), engine, wiki: (fen) => lookupWiki(wiki, fen)?.text, signal: signal.current });
  }
  const params = () => ({ color: row.color, coverage: choices?.coverage ?? 0.85, ratings, speeds, base: current.current });

  async function fillOne(i: number) {
    const gap = gaps[i]!;
    setFilling(i);
    setMessage(undefined);
    try {
      const added = await fillGap(current.current, gap, await makeBuilder(), params());
      if (added.length === 0) {
        setMessage(t('gapNoAnswer'));
      } else {
        await addGapNodes(repos, row.id, added, Date.now());
        current.current = applyAdded(current.current, added);
        setGaps((g) => g.filter((_, j) => j !== i));
        setMessage(t('gapFilled', { n: added.filter((n) => n.isUserMove).length }));
        bump();
      }
    } catch {
      setMessage(t('buildFailed'));
    } finally {
      setFilling(undefined);
    }
  }

  async function fillEvery() {
    setFilling('all');
    setMessage(undefined);
    try {
      const r = await fillAll(current.current, gaps, await makeBuilder(), params());
      await addGapNodes(repos, row.id, r.added, Date.now());
      current.current = r.tree;
      const added = r.added.filter((n) => n.isUserMove).length;
      setGaps(added > 0 ? [] : gaps);
      setMessage(added > 0 ? t('gapFilled', { n: added }) : t('gapNoAnswer'));
      bump();
    } catch {
      setMessage(t('buildFailed'));
    } finally {
      setFilling(undefined);
    }
  }

  return (
    <section aria-labelledby="gaps-h" data-testid="gaps">
      <h2 id="gaps-h">{t('gapsTitle')}</h2>
      <p className="muted">{t('gapsIntro')}</p>
      {!signedIn ? (
        <div className="login-card" data-testid="gaps-login">
          <p>{t('buildNeedLogin')}</p>
          {authState.phase === 'signing-in' ? (
            <p className="muted small">{t('loginWaiting')}</p>
          ) : (
            <button className="btn primary" onClick={() => void auth.login()} data-testid="gaps-login-btn">
              {t('loginButton')}
            </button>
          )}
        </div>
      ) : (
        <>
          {(phase === 'idle' || phase === 'error') && (
            <p className="actions">
              <button className="btn" onClick={() => void find()} data-testid="gaps-find">
                {t('gapsFind')}
              </button>
              <span className="muted small">{t('gapLevel', { range })}</span>
            </p>
          )}
          {phase === 'error' && (
            <p className="muted" role="status" data-testid="gaps-error">
              {t('buildFailed')}
            </p>
          )}
          {phase === 'searching' && (
            <p className="muted" role="status" data-testid="gaps-searching">
              <span className="spinner" aria-hidden /> {t('gapsSearching', { n: checked })}{' '}
              <button className="link-button" onClick={() => void (signal.current.aborted = true)}>
                {t('cancel')}
              </button>
            </p>
          )}
          {phase === 'done' && gaps.length === 0 && (
            <p className="lead" data-testid="gaps-none">
              {t('gapsNone')}
            </p>
          )}
          {gaps.length > 0 && (
            <>
              <ul className="gap-list" data-testid="gap-list">
                {gaps.map((g, i) => (
                  <li key={`${g.parentId}-${g.opponentMove?.san ?? ''}`} data-testid="gap" className="gap-item">
                    <div>
                      <div data-testid="gap-text">{t('gapItem', { move: g.lastMove, pct: Math.max(1, Math.round(g.probability * 100)) })}</div>
                      <div className="muted small">{g.line}</div>
                    </div>
                    <button className="btn" disabled={filling !== undefined} onClick={() => void fillOne(i)} data-testid="gap-fill">
                      {t('gapFill')}
                    </button>
                  </li>
                ))}
              </ul>
              {gaps.length > 1 && (
                <button className="btn primary" disabled={filling !== undefined} onClick={() => void fillEvery()} data-testid="gap-fill-all">
                  {t('gapFillAll')}
                </button>
              )}
            </>
          )}
          {filling !== undefined && (
            <p className="muted" role="status">
              <span className="spinner" aria-hidden /> {t('gapFilling')}
            </p>
          )}
          {message && (
            <p className="muted" role="status" data-testid="gaps-message">
              {message}
            </p>
          )}
        </>
      )}
    </section>
  );
}
