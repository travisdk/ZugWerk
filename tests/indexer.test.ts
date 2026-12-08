import { describe, expect, it } from 'vitest';
import { Indexer } from '../src/core/indexer';
import { LichessApi } from '../src/core/lichess';
import { CARO_STUDY_PGN } from './fixtures/pgn';
import { realCatalog } from './helpers';
import { MemoryIndexStore, MockHttp, res } from './mocks';

const LIST = (updated: number) =>
  `{"id":"AAAAAAAA","name":"Mini Caro-Kann","createdAt":1,"updatedAt":${updated}}\n{"id":"ZZZZZZZZ","name":"Empty","createdAt":1,"updatedAt":5}\n`;

function setup(opts: { updated?: number; lastModified?: () => string; rateLimitOnce?: boolean } = {}) {
  const http = new MockHttp();
  let limited = !!opts.rateLimitOnce;
  const lm = opts.lastModified ?? (() => 'Mon, 01 Jan 2026 00:00:00 GMT');
  http.routes.push((method, url) => {
    if (url.includes('/api/study/by/')) return res(200, LIST(opts.updated ?? 10));
    if (url.includes('/api/study/AAAAAAAA.pgn')) {
      if (limited && method === 'GET') {
        limited = false;
        return res(429);
      }
      return method === 'HEAD' ? res(200, '', { 'last-modified': lm() }) : res(200, CARO_STUDY_PGN, { 'last-modified': lm() });
    }
    if (url.includes('/api/study/ZZZZZZZZ.pgn')) return res(200, '[Event "x"]\n\n*\n', { 'last-modified': lm() });
    return undefined;
  });
  const store = new MemoryIndexStore();
  const sleeps: number[] = [];
  let t = 1_000_000;
  const indexer = new Indexer(new LichessApi(http), store, realCatalog(), {
    sleep: async (ms) => void sleeps.push(ms),
    now: () => t,
    delayMs: 100,
    rateLimitWaitMs: 60_000,
  });
  return { http, store, indexer, sleeps, advance: (ms: number) => (t += ms) };
}

describe('background indexer', () => {
  it('lists studies, exports each once and matches chapters to the catalog', async () => {
    const { http, store, indexer } = setup();
    await indexer.runAuthor('testauthor');
    expect(http.count('GET', '/api/study/by/')).toBe(1);
    expect(http.count('GET', 'AAAAAAAA.pgn')).toBe(1);
    const chapters = store.chapters.get('AAAAAAAA')!;
    expect(chapters).toHaveLength(3);
    const adv = chapters.find((c) => c.name === 'Advance')!;
    expect(adv).toMatchObject({ matchVia: 'tags', orientation: 'black', chapterId: 'BBBBBBBB' });
    expect(adv.matchedOpeningId).toMatch(/^B12-/);
    expect(chapters.find((c) => c.name === 'Untagged')!.matchVia).toBe('moves');
    expect(store.studies.get('AAAAAAAA')).toMatchObject({ state: 'ready', chapterCount: 3, lastModified: 'Mon, 01 Jan 2026 00:00:00 GMT' });
    // study without playable chapters is still marked done
    expect(store.studies.get('ZZZZZZZZ')!.state).toBe('ready');
    expect(store.chapters.get('ZZZZZZZZ')).toEqual([]);
  });

  it('is polite: pauses before every request', async () => {
    const { indexer, sleeps, http } = setup();
    await indexer.runAuthor('testauthor');
    expect(sleeps.filter((s) => s === 100)).toHaveLength(http.calls.length);
  });

  it('does not touch the network again when nothing changed', async () => {
    const { http, indexer, advance } = setup();
    await indexer.runAuthor('testauthor');
    const before = http.calls.length;
    await indexer.runAuthor('testauthor'); // listed recently: no requests at all
    expect(http.calls.length).toBe(before);
    advance(13 * 3600_000);
    await indexer.runAuthor('testauthor'); // relist; studies unchanged, so no exports
    expect(http.count('GET', '.pgn')).toBe(2);
    expect(http.calls.length - before).toBe(1);
  });

  it('uses HEAD to skip unchanged studies and re-exports changed ones', async () => {
    let version = 'v1';
    const { http, store, indexer, advance } = setup({ lastModified: () => version });
    await indexer.runAuthor('testauthor');
    // Lichess reports the study as updated, but export is unchanged
    http.routes.unshift((_m, url) => (url.includes('/by/') ? res(200, LIST(99)) : undefined));
    advance(13 * 3600_000);
    const gets = http.count('GET', 'AAAAAAAA.pgn');
    await indexer.runAuthor('testauthor');
    expect(http.count('HEAD', 'AAAAAAAA.pgn')).toBe(1);
    expect(http.count('GET', 'AAAAAAAA.pgn')).toBe(gets);
    expect(store.studies.get('AAAAAAAA')!.state).toBe('ready');
    // now content changes
    version = 'v2';
    advance(13 * 3600_000);
    http.routes.unshift((_m, url) => (url.includes('/by/') ? res(200, LIST(100)) : undefined));
    await indexer.runAuthor('testauthor');
    expect(http.count('GET', 'AAAAAAAA.pgn')).toBe(gets + 1);
    expect(store.studies.get('AAAAAAAA')!.lastModified).toBe('v2');
  });

  it('waits out a 429 once and carries on', async () => {
    const { indexer, sleeps, store } = setup({ rateLimitOnce: true });
    await indexer.runAuthor('testauthor');
    expect(sleeps).toContain(60_000);
    expect(store.studies.get('AAAAAAAA')!.state).toBe('ready');
  });

  it('resumes where it left off after being stopped', async () => {
    const { http, store, indexer } = setup();
    const signal = { aborted: false };
    const stoppable = new Indexer(new LichessApi(http), store, realCatalog(), {
      sleep: async () => {},
      delayMs: 0,
      signal,
      onProgress: (p) => {
        if (p.done === 1) signal.aborted = true; // stop after the first study
      },
    });
    await stoppable.runAuthor('testauthor');
    const ready = [...store.studies.values()].filter((s) => s.state === 'ready').length;
    expect(ready).toBe(1);
    const listCalls = http.count('GET', '/api/study/by/');
    await indexer.runAuthor('testauthor');
    expect([...store.studies.values()].every((s) => s.state === 'ready')).toBe(true);
    expect(http.count('GET', '/api/study/by/')).toBe(listCalls); // did not re-list
  });

  it('marks a failing study as failed without stopping the author', async () => {
    const http = new MockHttp();
    http.routes.push((_m, url) => {
      if (url.includes('/by/')) return res(200, LIST(1));
      if (url.includes('AAAAAAAA')) return res(500);
      return res(200, '[Event "x"]\n\n*\n', { 'last-modified': 'x' });
    });
    const store = new MemoryIndexStore();
    const ix = new Indexer(new LichessApi(http), store, realCatalog(), { sleep: async () => {}, delayMs: 0 });
    await ix.runAuthor('a');
    expect(store.studies.get('AAAAAAAA')!.state).toBe('failed');
    expect(store.studies.get('ZZZZZZZZ')!.state).toBe('ready');
  });
});
