import type { Catalog } from './catalog';
import {
  INDEXER_DELAY_MS,
  INDEXER_MAX_CHAPTERS_PER_STUDY,
  INDEXER_MAX_STUDIES_PER_AUTHOR,
  INDEXER_RATE_LIMIT_WAIT_MS,
} from './config';
import { isRateLimited } from './lichess';
import type { LichessApi, StudyMeta } from './lichess';
import { matchChapter } from './matching';
import { buildTree, parseChapters } from './pgn';

export interface StudyRow {
  id: string;
  author: string;
  title: string;
  /** Lichess' own updatedAt (ms). */
  updatedAt: number;
  /** HTTP Last-Modified of the last export we cached; null = never exported. */
  lastModified: string | null;
  /** 'pending' = needs (re)export check. */
  state: 'pending' | 'ready' | 'failed';
  chapterCount: number;
}

export interface ChapterRow {
  id: string;
  studyId: string;
  chapterId: string;
  name: string;
  eco: string | null;
  opening: string | null;
  orientation: 'white' | 'black' | null;
  pgn: string;
  matchedOpeningId: string | null;
  matchVia: 'tags' | 'moves' | 'none';
  plies: number;
}

/** What the indexer needs from storage. Implemented by the SQLite repositories. */
export interface IndexStore {
  getStudy(id: string): Promise<StudyRow | undefined>;
  putStudy(row: StudyRow): Promise<void>;
  /** Studies of this author waiting to be checked or exported. */
  pendingStudies(author: string): Promise<StudyRow[]>;
  replaceChapters(studyId: string, chapters: ChapterRow[]): Promise<void>;
  getAuthorListedAt(author: string): Promise<number | null>;
  setAuthorListedAt(author: string, at: number): Promise<void>;
}

export interface IndexProgress {
  author: string;
  done: number;
  total: number;
  /** What happened last, for subtle UI text. */
  title?: string;
}

export interface IndexerOptions {
  delayMs?: number;
  rateLimitWaitMs?: number;
  maxStudies?: number;
  /** Re-list an author's studies at most this often. */
  relistAfterMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  onProgress?: (p: IndexProgress) => void;
  signal?: { aborted: boolean };
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class Indexer {
  private readonly o: Required<Omit<IndexerOptions, 'onProgress' | 'signal'>> & Pick<IndexerOptions, 'onProgress' | 'signal'>;
  /** Count of HTTP requests made; useful for tests and for staying friendly. */
  requests = 0;

  constructor(
    private readonly api: LichessApi,
    private readonly store: IndexStore,
    private readonly catalog: Catalog,
    opts: IndexerOptions = {},
  ) {
    this.o = {
      delayMs: opts.delayMs ?? INDEXER_DELAY_MS,
      rateLimitWaitMs: opts.rateLimitWaitMs ?? INDEXER_RATE_LIMIT_WAIT_MS,
      maxStudies: opts.maxStudies ?? INDEXER_MAX_STUDIES_PER_AUTHOR,
      relistAfterMs: opts.relistAfterMs ?? 12 * 3600_000,
      sleep: opts.sleep ?? defaultSleep,
      now: opts.now ?? Date.now,
      onProgress: opts.onProgress,
      signal: opts.signal,
    };
  }

  private get aborted() {
    return this.o.signal?.aborted === true;
  }

  /** One polite request: pause first, wait out a rate limit once, then give up on this call. */
  private async call<T>(fn: () => Promise<T>): Promise<T> {
    await this.o.sleep(this.o.delayMs);
    this.requests++;
    try {
      return await fn();
    } catch (e) {
      if (!isRateLimited(e)) throw e;
      await this.o.sleep(this.o.rateLimitWaitMs);
      this.requests++;
      return await fn();
    }
  }

  async runAll(authors: string[]): Promise<void> {
    for (const a of authors) {
      if (this.aborted) return;
      try {
        await this.runAuthor(a);
      } catch (e) {
        if (isRateLimited(e)) return; // stop for now; resume on next start
        // other errors: skip this author, keep going
      }
    }
  }

  /** Refresh one author's study list, then export what is new or changed. Resumable. */
  async runAuthor(author: string): Promise<void> {
    const listedAt = await this.store.getAuthorListedAt(author);
    if (listedAt === null || this.o.now() - listedAt > this.o.relistAfterMs) {
      const list = await this.call(() => this.api.listStudies(author));
      await this.syncList(author, list.slice(0, this.o.maxStudies));
      await this.store.setAuthorListedAt(author, this.o.now());
    }
    const pending = await this.store.pendingStudies(author);
    let done = 0;
    for (const s of pending) {
      if (this.aborted) return;
      this.o.onProgress?.({ author, done, total: pending.length, title: s.title });
      if (this.aborted) return;
      try {
        await this.indexStudy(s);
      } catch (e) {
        if (isRateLimited(e)) throw e;
        await this.store.putStudy({ ...s, state: 'failed' });
      }
      done++;
    }
    this.o.onProgress?.({ author, done, total: pending.length });
  }

  private async syncList(author: string, list: StudyMeta[]) {
    for (const meta of list) {
      const row = await this.store.getStudy(meta.id);
      if (!row) {
        await this.store.putStudy({
          id: meta.id,
          author,
          title: meta.name,
          updatedAt: meta.updatedAt,
          lastModified: null,
          state: 'pending',
          chapterCount: 0,
        });
      } else if (row.updatedAt !== meta.updatedAt || row.state === 'failed') {
        await this.store.putStudy({ ...row, title: meta.name, updatedAt: meta.updatedAt, state: 'pending' });
      }
    }
  }

  /** HEAD first (cheap); export only when the study is new or its Last-Modified changed. */
  async indexStudy(row: StudyRow): Promise<void> {
    if (row.lastModified) {
      const lm = await this.call(() => this.api.studyLastModified(row.id));
      if (lm && lm === row.lastModified) {
        await this.store.putStudy({ ...row, state: 'ready' });
        return;
      }
    }
    const { pgn, lastModified } = await this.call(() => this.api.exportStudy(row.id));
    const chapters = this.toChapters(row.id, pgn);
    await this.store.replaceChapters(row.id, chapters);
    await this.store.putStudy({ ...row, lastModified, state: 'ready', chapterCount: chapters.length });
  }

  toChapters(studyId: string, pgn: string): ChapterRow[] {
    const out: ChapterRow[] = [];
    const parsed = parseChapters(pgn).slice(0, INDEXER_MAX_CHAPTERS_PER_STUDY);
    parsed.forEach((ch, i) => {
      if (!ch.supported) return;
      const tree = buildTree(ch.game, ch.meta.orientation ?? 'white');
      if (!tree || tree.nodes.length < 3) return; // nothing to learn from
      const match = matchChapter(this.catalog, ch.meta, tree);
      const chapterId = ch.meta.chapterId ?? `n${i}`;
      out.push({
        id: `${studyId}/${chapterId}`,
        studyId,
        chapterId,
        name: ch.meta.name,
        eco: ch.meta.eco ?? null,
        opening: ch.meta.opening ?? null,
        orientation: ch.meta.orientation ?? null,
        pgn: ch.pgn,
        matchedOpeningId: match.opening?.id ?? null,
        matchVia: match.via,
        plies: tree.nodes.length - 1,
      });
    });
    return out;
  }
}
