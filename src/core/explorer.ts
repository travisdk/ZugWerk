import { isAuthRequired, isRateLimited, parseExplorer } from './lichess';
import type { ExplorerQuery, ExplorerResult } from './lichess';

/** Answers are kept this long (days). */
export const EXPLORER_CACHE_DAYS = 30;
/** Pause between two requests to Lichess: they ask for one request at a time, and no hammering. */
export const EXPLORER_DELAY_MS = 800;
/** After a "too many requests" answer, wait this long (a minute) and carry on. */
export const EXPLORER_RATE_LIMIT_WAIT_MS = 60_000;
/** Give up after this many rate-limit waits in a row for one position. */
export const EXPLORER_MAX_RATE_LIMIT_ROUNDS = 10;

const DAY_MS = 86_400_000;

export interface ExplorerFetcher {
  explorerRaw(q: ExplorerQuery): Promise<string>;
}
export interface ExplorerStore {
  get(key: string): Promise<{ body: string; fetchedAt: number } | undefined>;
  put(key: string, body: string, now: number): Promise<void>;
}

/** The first four FEN fields: where the pieces stand, whose turn, castling, en passant. */
export const positionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

export function cacheKey(q: ExplorerQuery): string {
  return [q.source, positionKey(q.fen), q.source === 'lichess' ? (q.ratings ?? []).join(',') : '', q.source === 'lichess' ? (q.speeds ?? []).join(',') : '', q.moves ?? 12, q.topGames ?? 0].join('|');
}

export class Cancelled extends Error {
  constructor() {
    super('Cancelled');
  }
}

/** Thrown instead of asking Lichess when the client may only use what is already stored. */
export class NotCached extends Error {
  constructor() {
    super('Not cached');
  }
}

export interface ExplorerOptions {
  /** Never ask Lichess: answer from the stored answers only (used when the user is not signed in). */
  cacheOnly?: boolean;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  delayMs?: number;
  rateLimitWaitMs?: number;
  /** Told when the client is waiting out a rate limit (milliseconds), and again with 0 when it carries on. */
  onWait?: (ms: number) => void;
  /** Checked before every request; throw `Cancelled` when the user cancelled. */
  signal?: { aborted: boolean };
}

/**
 * Opening explorer answers with a cache in front, one request at a time, a pause between requests,
 * and a patient wait when Lichess says "too many requests".
 */
export class ExplorerClient {
  readonly stats = { network: 0, cached: 0, rateLimited: 0 };
  private chain: Promise<unknown> = Promise.resolve();
  private lastRequestAt = 0;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(
    private readonly fetcher: ExplorerFetcher,
    private readonly store: ExplorerStore,
    private readonly opts: ExplorerOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  query(q: ExplorerQuery): Promise<ExplorerResult> {
    const run = this.chain.then(() => this.run(q));
    this.chain = run.catch(() => undefined);
    return run;
  }

  private check() {
    if (this.opts.signal?.aborted) throw new Cancelled();
  }

  private async run(q: ExplorerQuery): Promise<ExplorerResult> {
    this.check();
    const key = cacheKey(q);
    const hit = await this.store.get(key);
    if (hit && this.now() - hit.fetchedAt < EXPLORER_CACHE_DAYS * DAY_MS) {
      this.stats.cached++;
      return parseExplorer(hit.body);
    }
    if (this.opts.cacheOnly) throw new NotCached();
    for (let round = 0; ; round++) {
      this.check();
      const wait = (this.opts.delayMs ?? EXPLORER_DELAY_MS) - (this.now() - this.lastRequestAt);
      if (this.lastRequestAt > 0 && wait > 0) await this.sleep(wait);
      this.check();
      try {
        this.lastRequestAt = this.now();
        this.stats.network++;
        const body = await this.fetcher.explorerRaw(q);
        await this.store.put(key, body, this.now());
        return parseExplorer(body);
      } catch (e) {
        if (isRateLimited(e) && round < EXPLORER_MAX_RATE_LIMIT_ROUNDS) {
          this.stats.rateLimited++;
          const ms = this.opts.rateLimitWaitMs ?? EXPLORER_RATE_LIMIT_WAIT_MS;
          this.opts.onWait?.(ms);
          await this.sleep(ms);
          this.opts.onWait?.(0);
          continue;
        }
        throw e;
      }
    }
  }
}

export { isAuthRequired };
