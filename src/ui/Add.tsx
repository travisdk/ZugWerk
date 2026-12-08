import { useEffect, useRef, useState } from 'react';
import { isAuthRequired, isRateLimited, parseStudyUrl } from '../core/lichess';
import { parseChapters } from '../core/pgn';
import { importCandidates, prepareCandidates } from '../data/importer';
import type { ImportCandidate } from '../data/importer';
import { useApp } from './app';
import { Page } from './components';

interface Loaded {
  candidates: ImportCandidate[];
  kind: 'study' | 'chapter' | 'pgn';
  studyId?: string;
  studyTitle?: string;
  author?: string;
}

export function AddPage({ prefill }: { prefill?: string }) {
  const { catalog, repos, api, t, go, bump, reindex } = useApp();
  const [text, setText] = useState(prefill ?? '');
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState<Loaded | undefined>();
  const [name, setName] = useState('');
  const [followAsk, setFollowAsk] = useState<{ author: string; next: number } | undefined>();
  const seq = useRef(0);

  useEffect(() => {
    const value = text.trim();
    const my = ++seq.current;
    setLoaded(undefined);
    setError('');
    if (!value) {
      setStatus('idle');
      return;
    }
    const ref = parseStudyUrl(value);
    const looksLikePgn = /(^|\s)1\.\s?\S/.test(value) || /^\[\w+\s+"/.test(value);
    if (!ref && !looksLikePgn) {
      setStatus('idle');
      return;
    }
    setStatus('loading');
    const timer = setTimeout(async () => {
      try {
        let pgn = value;
        let kind: Loaded['kind'] = 'pgn';
        if (ref) {
          kind = ref.chapterId ? 'chapter' : 'study';
          pgn = ref.chapterId ? await api.exportChapter(ref.studyId, ref.chapterId) : (await api.exportStudy(ref.studyId)).pgn;
        }
        const chapters = parseChapters(pgn);
        if (chapters.length === 0) throw new Error('empty');
        if (my !== seq.current) return;
        const candidates = prepareCandidates(catalog, chapters);
        const first = chapters[0]!.meta;
        setLoaded({
          candidates,
          kind,
          studyId: ref?.studyId ?? first.studyId,
          studyTitle: first.studyName,
          author: first.annotator,
        });
        setName('');
        setStatus('idle');
      } catch (e) {
        if (my !== seq.current) return;
        setStatus('error');
        setError(isRateLimited(e) ? t('errRate') : isAuthRequired(e) ? t('errPrivate') : ref ? t('errStudy') : t('errPgn'));
      }
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const update = (i: number, patch: Partial<ImportCandidate>) =>
    setLoaded((l) => l && { ...l, candidates: l.candidates.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  const chosen = loaded?.candidates.filter((c) => c.include) ?? [];

  async function add() {
    if (!loaded || chosen.length === 0) return;
    const { ids } = await importCandidates(
      repos,
      loaded.candidates,
      { kind: loaded.kind, studyId: loaded.studyId, studyTitle: loaded.studyTitle, author: loaded.author, name: name || undefined },
      Date.now(),
    );
    bump();
    const next = ids[0];
    if (next === undefined) return;
    if (loaded.author && !(await repos.authors.isFollowed(loaded.author))) {
      setFollowAsk({ author: loaded.author, next });
    } else {
      go({ name: 'learn', id: next });
    }
  }

  if (followAsk) {
    return (
      <Page title={t('followTitle')}>
        <div className="panel narrow" data-testid="follow-ask">
          <p className="lead">{t('followQuestion', { author: followAsk.author })}</p>
          <p className="muted">{t('followExplain')}</p>
          <div className="row">
            <button
              className="btn primary huge"
              onClick={async () => {
                await repos.authors.follow(followAsk.author, Date.now());
                reindex();
                go({ name: 'learn', id: followAsk.next });
              }}
              data-testid="follow-yes"
            >
              {t('followYes')}
            </button>
            <button className="btn huge" onClick={() => go({ name: 'learn', id: followAsk.next })} data-testid="follow-no">
              {t('followNo')}
            </button>
          </div>
        </div>
      </Page>
    );
  }

  return (
    <Page title={t('addTitle')} subtitle={t('addSubtitle')}>
      <div className="panel">
        <textarea
          className="paste"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('addPlaceholder')}
          aria-label={t('addPlaceholder')}
          rows={6}
          data-testid="add-input"
          autoFocus
        />
        {status === 'loading' && <p className="muted" data-testid="add-loading">{t('loading')}</p>}
        {status === 'error' && (
          <p className="error" role="alert" data-testid="add-error">
            {error}
          </p>
        )}
        {status === 'idle' && !loaded && text.trim() && <p className="muted">{t('addNotRecognised')}</p>}
      </div>

      {loaded && (
        <section className="panel" data-testid="add-preview" aria-labelledby="chapters-h">
          <h2 id="chapters-h">{loaded.studyTitle ?? t('chaptersFound')}</h2>
          {loaded.author && <p className="muted">{t('by', { author: loaded.author })}</p>}
          <ul className="import-list">
            {loaded.candidates.map((c, i) => (
              <li key={i} className={`import-row ${c.include ? '' : 'off'}`}>
                <label className="check">
                  <input type="checkbox" checked={c.include} onChange={(e) => update(i, { include: e.target.checked })} />
                  <span>
                    <span className="chapter-title">{c.chapter.meta.name}</span>
                    {c.matched && <span className="muted small"> · {c.matched.name}</span>}
                  </span>
                </label>
                <div className="segmented" role="group" aria-label={t('yourColour')}>
                  <button className={c.color === 'white' ? 'on' : ''} onClick={() => update(i, { color: 'white' })} aria-pressed={c.color === 'white'}>
                    {t('white')}
                  </button>
                  <button className={c.color === 'black' ? 'on' : ''} onClick={() => update(i, { color: 'black' })} aria-pressed={c.color === 'black'}>
                    {t('black')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <p className="muted small">{t('colourSuggested')}</p>
          {chosen.length > 0 && (
            <label className="field">
              <span>{t('nameOptional')}</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={chosen.length === 1 ? (chosen[0]!.matched?.name ?? chosen[0]!.chapter.meta.name) : (loaded.studyTitle ?? '')} />
            </label>
          )}
          <button className="btn primary huge" disabled={chosen.length === 0} onClick={() => void add()} data-testid="add-confirm">
            {t('addToMine')}
          </button>
        </section>
      )}
    </Page>
  );
}
