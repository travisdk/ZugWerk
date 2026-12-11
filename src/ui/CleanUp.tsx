import { useApp } from './app';
import { Empty, MiniBoard, Page } from './components';
import { useAsync } from './hooks';
import { findConflicts } from '../core/repertoireChoice';
import type { Conflict } from '../core/repertoireChoice';
import type { OpeningTree } from '../core/types';
import { chooseMoveIn } from '../data/builtRepertoire';
import type { UserOpeningRow } from '../data/repositories';

interface Item {
  row: UserOpeningRow;
  tree: OpeningTree;
  conflict: Conflict;
}

/**
 * "Clean up": every position where the user has more than one move, with a board and the moves. One click chooses a
 * move; the others are set aside, not deleted. One opening (`id`) or all of them.
 */
export function CleanUpPage({ id }: { id?: number }) {
  const { repos, t, go, bump, version } = useApp();
  const { data } = useAsync<Item[]>(async () => {
    const rows = (await repos.openings.list()).filter((r) => id === undefined || r.id === id);
    const items: Item[] = [];
    for (const row of rows) {
      const tree = await repos.openings.getTree(row.id, row.color);
      if (!tree) continue;
      for (const conflict of findConflicts(tree)) items.push({ row, tree, conflict });
    }
    return items;
  }, [version, id]);
  if (!data) return <main className="page" />;

  const choose = async (item: Item, uci: string) => {
    await chooseMoveIn(repos, item.row.id, item.tree, item.conflict.key, uci, Date.now());
    bump();
  };

  return (
    <Page title={t('cleanupTitle')} subtitle={t('cleanupSubtitle')} actions={<button className="btn" onClick={() => go({ name: 'repertoire' })}>{t('back')}</button>}>
      {data.length === 0 ? (
        <Empty>{t('cleanupNone')}</Empty>
      ) : (
        <div className="cleanup-list" data-testid="cleanup-list">
          {data.map((item) => (
            <section key={`${item.row.id}|${item.conflict.key}`} className="panel cleanup-item" data-testid="cleanup-item">
              <h3>{item.row.name}</h3>
              <div className="cleanup-body">
                <MiniBoard fen={item.conflict.fen} orientation={item.row.color} />
                <ul className="cleanup-options">
                  {item.conflict.options.map((o) => (
                    <li key={o.uci}>
                      <strong>{o.san}</strong>{' '}
                      {o.chosen ? (
                        <span className="pill mine" data-testid="cleanup-chosen">
                          {t('cleanupChosen')}
                        </span>
                      ) : (
                        <button className="btn" onClick={() => void choose(item, o.uci)} data-testid="cleanup-make-mine">
                          {t('makeMine')}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          ))}
        </div>
      )}
    </Page>
  );
}

/** On an opening's page: how many positions have more than one move, and the way to clean them up. */
export function OpeningConflicts({ id, tree }: { id: number; tree: OpeningTree }) {
  const { t, go } = useApp();
  const n = findConflicts(tree).length;
  if (n === 0) return null;
  return (
    <section className="panel" data-testid="opening-conflicts">
      <p className="lead">{n === 1 ? t('cleanupCountOne') : t('cleanupCountMany', { n })}</p>
      <p className="muted">{t('cleanupExplain')}</p>
      <button className="btn" onClick={() => go({ name: 'cleanup', id })} data-testid="cleanup-open">
        {t('cleanupButton')}
      </button>
    </section>
  );
}
