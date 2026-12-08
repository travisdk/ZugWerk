import { useState } from 'react';
import { resolveFeatured } from '../core/featured';
import { pathKey } from '../core/catalog';
import { searchCatalog } from '../core/search';
import { featuredEntries } from '../core/featured';
import { useApp } from './app';
import { MiniBoard, ProgressBar } from './components';
import { useAsync } from './hooks';

export function Home() {
  const { repos, catalog, settings, t, go, version } = useApp();
  const [query, setQuery] = useState('');

  const { data } = useAsync(async () => {
    const now = Date.now();
    const [rows, stats, newToday, problems] = await Promise.all([
      repos.openings.list(),
      repos.openings.stats(now),
      repos.cards.newStartedToday(now),
      repos.cards.problemCount(),
    ]);
    return { rows, stats, newToday, problems };
  }, [version]);

  const featured = resolveFeatured(catalog);
  const boost = new Set(featuredEntries.map((e) => pathKey(e.path)));
  const hits = query.trim().length >= 2 ? searchCatalog(catalog, query, 10, boost) : [];

  const newAllowance = Math.max(0, settings.newPerDay - (data?.newToday ?? 0));
  let due = 0;
  let fresh = 0;
  for (const s of data?.stats.values() ?? []) {
    due += s.dueToday;
    fresh += s.newCards;
  }
  const todays = due + Math.min(fresh, newAllowance);
  const hasOpenings = (data?.rows.length ?? 0) > 0;

  const explore = (
    <section className="explore" aria-labelledby="explore-h">
      <h2 id="explore-h">{hasOpenings ? t('exploreMore') : t('pickOpening')}</h2>
      <div className="search">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchPlaceholder')}
          data-testid="search"
          autoFocus={!hasOpenings && data !== undefined}
        />
        {query.trim().length >= 2 && (
          <ul className="search-results" data-testid="search-results">
            {hits.length === 0 && <li className="muted">{t('noResults')}</li>}
            {hits.map((h) => (
              <li key={h.group.key}>
                <button className="result" onClick={() => go({ name: 'group', path: h.group.path })}>
                  <span>{h.group.title}</span>
                  <span className="eco">{h.group.opening.eco}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="card-grid featured" data-testid="featured">
        {featured.map((f) => (
          <button key={f.title} className="card family-card" onClick={() => go({ name: 'group', path: f.path })}>
            <MiniBoard fen={f.group.opening.fen} orientation={f.color} />
            <div className="card-body">
              <div className="card-title">{f.title}</div>
              <div className="card-sub">{f.blurb}</div>
              <span className={`pill ${f.color}`}>{f.color === 'white' ? t('asWhite') : t('asBlack')}</span>
            </div>
          </button>
        ))}
      </div>
      <p className="addlink">
        <button className="link-button" onClick={() => go({ name: 'add' })}>
          {t('addYourOwn')}
        </button>
      </p>
    </section>
  );

  if (data === undefined) return <main className="page" />;

  return (
    <main className="page">
      <h1 className="hero-title">{t('homeTitle')}</h1>
      {hasOpenings && (
        <>
          <section className="train-hero">
            <div>
              <div className="big-number" data-testid="today-count">
                {todays}
              </div>
              <div className="muted">{todays === 1 ? t('moveToday') : t('movesToday')}</div>
            </div>
            <button className="btn primary huge" disabled={todays === 0} onClick={() => go({ name: 'drill' })} data-testid="train-now">
              {t('trainNow')}
            </button>
            {todays === 0 && <div className="muted hint">{t('nothingDue')}</div>}
            {data.problems > 0 && (
              <button className="btn ghost" onClick={() => go({ name: 'problems' })}>
                {t('problemsLink', { n: data.problems })}
              </button>
            )}
          </section>
          <section aria-labelledby="mine-h">
            <h2 id="mine-h">{t('myOpenings')}</h2>
            <div className="card-grid mine" data-testid="my-openings">
              {data.rows.map((o) => {
                const s = data.stats.get(o.id);
                const trainable = (s?.dueToday ?? 0) + Math.min(s?.newCards ?? 0, newAllowance);
                return (
                  <div key={o.id} className="card opening-card" data-testid="opening-card">
                    <button className="card-main" onClick={() => go({ name: 'opening', id: o.id })} aria-label={o.name}>
                      <div className="card-title">
                        <span className={`dot ${o.color}`} title={o.color === 'white' ? t('asWhite') : t('asBlack')} />
                        {o.name}
                      </div>
                      {o.author && <div className="card-sub">{t('by', { author: o.author })}</div>}
                      <ProgressBar value={s && s.totalMoves ? s.memorised / s.totalMoves : 0} label={t('progress')} />
                      <div className="card-meta">
                        <span>{t('movesLearned', { a: s?.learned ?? 0, b: s?.totalMoves ?? 0 })}</span>
                        <span className={trainable ? 'due' : 'muted'}>{t('dueCount', { n: trainable })}</span>
                      </div>
                    </button>
                    <div className="card-actions">
                      {(s?.learned ?? 0) === 0 ? (
                        <button className="btn primary" onClick={() => go({ name: 'learn', id: o.id })}>
                          {t('learn')}
                        </button>
                      ) : (
                        <button className="btn primary" disabled={trainable === 0} onClick={() => go({ name: 'drill', ids: [o.id] })}>
                          {t('train')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
      {explore}
    </main>
  );
}
