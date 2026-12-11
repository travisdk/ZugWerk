import { useRef, useState } from 'react';
import { ImportCancelled, importPgnFile } from '../core/libraryImport';
import type { ImportProgress } from '../core/libraryImport';
import type { LibraryGame, LibrarySearch } from '../data/repositories';
import { useApp } from './app';
import { useAsync } from './hooks';

/** The user's own PGN collections: import a file in steps (cancellable), search it, and remove it. */
export function LibrarySection() {
  const { repos, t, version, bump } = useApp();
  const imports = useAsync(() => repos.library.imports(), [version]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<ImportProgress | undefined>();
  const [message, setMessage] = useState('');
  const cancel = useRef({ aborted: false });
  const fileRef = useRef<HTMLInputElement>(null);

  async function importFile(file: File) {
    cancel.current = { aborted: false };
    setMessage('');
    setBusy({ done: 0, total: 0 });
    try {
      const text = await file.text();
      const report = await importPgnFile(repos.library, name.trim() || file.name.replace(/\.pgn$/i, ''), text, {
        now: Date.now,
        onProgress: (p) => setBusy(p),
        signal: cancel.current,
      });
      if (report.imported === 0) setMessage(t('libraryNoGames'));
      else setMessage(report.skipped > 0 ? `${t('libraryImported', { n: report.imported })} ${t('librarySkipped', { n: report.skipped })}` : t('libraryImported', { n: report.imported }));
    } catch (e) {
      setMessage(e instanceof ImportCancelled ? t('libraryCancelled') : t('libraryFailed'));
    } finally {
      setBusy(undefined);
      if (fileRef.current) fileRef.current.value = '';
      bump();
    }
  }

  return (
    <section className="library" aria-labelledby="library-h" data-testid="library">
      <h2 id="library-h">{t('libraryTitle')}</h2>
      <p className="muted">{t('libraryIntro')}</p>
      {busy ? (
        <div className="row-actions" role="status" data-testid="library-progress">
          <span>{t('libraryImporting', { done: busy.done, total: busy.total })}</span>
          <button className="btn ghost small" onClick={() => (cancel.current.aborted = true)} data-testid="library-cancel">
            {t('libraryCancel')}
          </button>
        </div>
      ) : (
        <div className="row-actions">
          <label>
            {t('libraryName')}
            <input value={name} onChange={(e) => setName(e.target.value)} data-testid="library-name" />
          </label>
          <label className="btn ghost small">
            {t('libraryPick')}
            <input
              ref={fileRef}
              type="file"
              accept=".pgn,application/x-chess-pgn,text/plain"
              className="sr-only"
              data-testid="library-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importFile(f);
              }}
            />
          </label>
        </div>
      )}
      {message && (
        <p className="muted small" role="status" data-testid="library-message">
          {message}
        </p>
      )}
      <LibrarySearchBox />
      {imports.data && imports.data.length > 0 && (
        <ul className="library-imports" data-testid="library-imports">
          {imports.data.map((i) => (
            <li key={i.id} className="row-actions">
              <span>
                {i.name} · {t('libraryGames', { n: i.games })}
              </span>
              <button className="btn ghost small" onClick={() => void repos.library.removeImport(i.id).then(bump)} data-testid="library-remove">
                {t('libraryRemove')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {imports.data && imports.data.length === 0 && !busy && (
        <p className="muted small" data-testid="library-empty">
          {t('libraryNoneYet')}
        </p>
      )}
    </section>
  );
}

function LibrarySearchBox() {
  const { repos, t, go } = useApp();
  const [q, setQ] = useState({ player: '', opening: '', year: '' });
  const [found, setFound] = useState<LibraryGame[] | undefined>();
  async function search() {
    const year = Number(q.year);
    const query: LibrarySearch = { player: q.player, opening: q.opening, year: Number.isInteger(year) && year > 0 ? year : undefined };
    setFound(await repos.library.search(query));
  }
  const set = (patch: Partial<typeof q>) => setQ((s) => ({ ...s, ...patch }));
  return (
    <div className="library-search" data-testid="library-search">
      <div className="row-actions">
        <label>
          {t('libraryPlayer')}
          <input value={q.player} onChange={(e) => set({ player: e.target.value })} data-testid="library-player" />
        </label>
        <label>
          {t('libraryOpening')}
          <input value={q.opening} onChange={(e) => set({ opening: e.target.value })} data-testid="library-opening" />
        </label>
        <label>
          {t('libraryYear')}
          <input inputMode="numeric" value={q.year} onChange={(e) => set({ year: e.target.value })} data-testid="library-year" />
        </label>
        <button className="btn small" onClick={() => void search()} data-testid="library-search-go">
          {t('librarySearch')}
        </button>
      </div>
      {found && found.length === 0 && (
        <p className="muted small" data-testid="library-nothing">
          {t('libraryEmpty')}
        </p>
      )}
      {found && found.length > 0 && (
        <ul className="library-results" data-testid="library-results">
          {found.map((g) => (
            <li key={g.id}>
              <button className="btn ghost small" onClick={() => go({ name: 'libraryGame', id: g.id })} data-testid="library-game">
                {g.white} – {g.black}
                {g.year ? ` · ${g.year}` : ''} · {g.result}
                {g.opening ? ` · ${g.opening}` : ''}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Saved master games, listed apart from the user's own games. */
export function StarredMastersSection() {
  const { repos, t, go, version } = useApp();
  const starred = useAsync(() => repos.starredMasters.list(), [version]);
  return (
    <section className="starred-masters" aria-labelledby="starred-h" data-testid="starred-masters">
      <h2 id="starred-h">{t('mastersStarredTitle')}</h2>
      {starred.data && starred.data.length === 0 && <p className="muted small">{t('mastersStarredNone')}</p>}
      {starred.data && starred.data.length > 0 && (
        <ul>
          {starred.data.map((s) => (
            <li key={s.id}>
              <button className="btn ghost small" onClick={() => go({ name: 'masterGame', id: s.id })} data-testid="starred-master">
                {s.white} ({s.whiteRating ?? '–'}) – {s.black} ({s.blackRating ?? '–'}) · {s.year ?? '–'} · {s.result}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
