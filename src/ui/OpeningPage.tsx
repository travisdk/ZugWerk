import { useState } from 'react';
import { recognizeAlong } from '../core/catalog';
import { fensAlong } from '../core/tree';
import { useApp } from './app';
import { Board } from './Board';
import { ExternalLink, Page, ProgressBar, YouAreIn } from './components';
import { useAsync } from './hooks';
import { authorUrl } from '../core/lichess';

/** One opening with its three phases: Learn, Drill, Play (later). */
export function OpeningPage({ id }: { id: number }) {
  const { repos, catalog, t, go, bump, version, settings } = useApp();
  const [confirming, setConfirming] = useState(false);
  const { data } = useAsync(async () => {
    const row = await repos.openings.get(id);
    if (!row) return undefined;
    const tree = await repos.openings.getTree(id, row.color);
    const stats = (await repos.openings.stats(Date.now())).get(id);
    const newToday = await repos.cards.newStartedToday(Date.now());
    return { row, tree, stats, newToday };
  }, [id, version]);

  if (!data) return <main className="page" />;
  const { row, tree, stats } = data;
  if (!tree) return <Page title={t('notFound')}>{null}</Page>;

  // show the main line a few moves in, so the board is not just the start position
  let node = 0;
  const mainLine: number[] = [];
  while (tree.nodes[node]!.children[0] !== undefined) {
    node = tree.nodes[node]!.children[0]!;
    mainLine.push(node);
  }
  const shown = mainLine.slice(0, 8);
  const fens = fensAlong(tree, shown);
  const opening = recognizeAlong(catalog, fens);
  const lastNode = shown.at(-1);
  const trainable = (stats?.dueToday ?? 0) + Math.min(stats?.newCards ?? 0, Math.max(0, settings.newPerDay - data.newToday));

  return (
    <Page
      title={row.name}
      subtitle={
        <>
          {row.author && (
            <>
              {t('by', { author: '' })}
              <ExternalLink href={authorUrl(row.author)}>{row.author}</ExternalLink>
              {' · '}
            </>
          )}
          {row.sourceUrl && <ExternalLink href={row.sourceUrl}>{t('viewOnLichess')}</ExternalLink>}
        </>
      }
    >
      <div className="two-col">
        <div className="col-board">
          <Board fen={fens.at(-1)!} orientation={row.color} animate={false} lastMove={lastNode ? [tree.nodes[lastNode]!.uci.slice(0, 2), tree.nodes[lastNode]!.uci.slice(2, 4)] : undefined} />
          <YouAreIn opening={opening} />
        </div>
        <div className="col-side">
          <div className="phases" data-testid="phases">
            <button className="btn primary huge" onClick={() => go({ name: 'learn', id })} data-testid="phase-learn">
              <span>{t('phaseLearn')}</span>
              <small>{t('phaseLearnHint')}</small>
            </button>
            <button className="btn primary huge" disabled={trainable === 0} onClick={() => go({ name: 'drill', ids: [id] })} data-testid="phase-drill">
              <span>{t('phaseDrill')}</span>
              <small>{trainable > 0 ? t('dueCount', { n: trainable }) : t('nothingDueShort')}</small>
            </button>
            <button className="btn huge" disabled title={t('comingSoon')} data-testid="phase-play">
              <span>{t('phasePlay')}</span>
              <small>{t('comingSoon')}</small>
            </button>
          </div>
          <section>
            <ProgressBar value={stats && stats.totalMoves ? stats.memorised / stats.totalMoves : 0} label={t('progress')} />
            <p className="muted">
              {t('movesLearned', { a: stats?.learned ?? 0, b: stats?.totalMoves ?? 0 })} · {t('memorised', { n: stats?.memorised ?? 0 })}
            </p>
          </section>
          <section>
            {!confirming ? (
              <button className="btn ghost danger" onClick={() => setConfirming(true)}>
                {t('remove')}
              </button>
            ) : (
              <div className="confirm">
                <span>{t('removeConfirm')}</span>
                <button
                  className="btn danger"
                  onClick={async () => {
                    await repos.openings.remove(id);
                    bump();
                    go({ name: 'home' });
                  }}
                  data-testid="confirm-remove"
                >
                  {t('removeYes')}
                </button>
                <button className="btn ghost" onClick={() => setConfirming(false)}>
                  {t('cancel')}
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </Page>
  );
}
