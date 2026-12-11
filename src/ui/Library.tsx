import { useEffect, useRef, useState } from 'react';
import { ImportCancelled, PackedNotSupported, importPgnFile, readPgnParts } from '../core/libraryImport';
import type { ImportProgress } from '../core/libraryImport';
import type { LibraryGame, LibrarySearch } from '../data/repositories';
import { useApp } from './app';
import { useAsync } from './hooks';

/** What an import can start from: a file, or text that was pasted. */
export type ImportSource = { file: File } | { text: string };

/**
 * Import PGN games into the game collection: pick a file, give it a name, follow the progress, and cancel. It reads the
 * file in parts, so a big file (and a .pgn.gz) is fine. `start` begins an import at once (a file the user already picked).
 */
export function LibraryImport({ start }: { start?: ImportSource }) {
  const { repos, t, bump, go, setSetting } = useApp();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<ImportProgress | undefined>();
  const [message, setMessage] = useState('');
  const [imported, setImported] = useState(0);
  const cancel = useRef({ aborted: false });
  const fileRef = useRef<HTMLInputElement>(null);
  const started = useRef(false);

  async function importSource(source: ImportSource) {
    cancel.current = { aborted: false };
    setMessage('');
    setImported(0);
    setBusy({ done: 0 });
    const label = 'file' in source ? source.file.name.replace(/\.gz$/i, '').replace(/\.pgn$/i, '') : t('libraryPastedName');
    try {
      const parts = 'file' in source ? readPgnParts(source.file) : source.text;
      const report = await importPgnFile(repos.library, name.trim() || label, parts, {
        now: Date.now,
        onProgress: (p) => setBusy(p),
        signal: cancel.current,
      });
      if (report.imported === 0) setMessage(t('libraryNoGames'));
      else {
        setImported(report.imported);
        setMessage(report.skipped > 0 ? `${t('libraryImported', { n: report.imported })} ${t('librarySkipped', { n: report.skipped })}` : t('libraryImported', { n: report.imported }));
      }
    } catch (e) {
      if (!(e instanceof ImportCancelled)) console.error('Import of a PGN file failed', e);
      setMessage(e instanceof ImportCancelled ? t('libraryCancelled') : e instanceof PackedNotSupported ? t('libraryPackedUnsupported') : t('libraryFailed'));
    } finally {
      setBusy(undefined);
      if (fileRef.current) fileRef.current.value = '';
      bump();
    }
  }

  useEffect(() => {
    if (start && !started.current) {
      started.current = true;
      void importSource(start);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const seeGames = () => {
    void setSetting('gamesTab', 'collection');
    go({ name: 'games', tab: 'collection' });
  };

  return (
    <section className="library-import" aria-labelledby="library-h" data-testid="library-import">
      <h2 id="library-h">{t('libraryTitle')}</h2>
      <p className="muted">{t('libraryIntro')}</p>
      {busy ? (
        <div className="row-actions" role="status" data-testid="library-progress">
          <span>{busy.done === 0 ? t('libraryReading') : t('libraryImporting', { done: busy.done })}</span>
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
              accept=".pgn,.gz,application/x-chess-pgn,application/gzip,text/plain"
              className="sr-only"
              data-testid="library-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importSource({ file: f });
              }}
            />
          </label>
        </div>
      )}
      <p className="muted small" data-testid="library-help">
        {t('libraryHelp')}
      </p>
      {message && (
        <p className="muted small" role="status" data-testid="library-message">
          {message}
        </p>
      )}
      {imported > 0 && !busy && (
        <p>
          <button className="btn primary" onClick={seeGames} data-testid="library-see">
            {t('librarySee')}
          </button>
        </p>
      )}
    </section>
  );
}

/** The game collection: search it, see what was imported and remove it, and a button to import more. */
export function LibrarySection() {
  const { repos, t, version, bump, go } = useApp();
  const imports = useAsync(() => repos.library.imports(), [version]);
  return (
    <section className="library" aria-label={t('gamesTabCollection')} data-testid="library">
      <p className="muted">{t('libraryIntro')}</p>
      <p>
        <button className="btn primary" onClick={() => go({ name: 'add', kind: 'collection' })} data-testid="library-import-open">
          {t('gamesImportButton')}
        </button>
      </p>
      {imports.data && imports.data.length === 0 && (
        <p className="muted small" data-testid="library-empty">
          {t('libraryNoneYet')}
        </p>
      )}
      {imports.data && imports.data.length > 0 && <LibrarySearchBox />}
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
      <h2 id="starred-h" className="sr-only">{t('mastersStarredTitle')}</h2>
      {starred.data && starred.data.length === 0 && <p className="muted" data-testid="starred-empty">{t('mastersStarredNone')}</p>}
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
