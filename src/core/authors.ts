import type { HttpClient } from './lichess';

export interface CuratedAuthor {
  username: string;
  /** Short, human reason this author is on the list. */
  reason: string;
  /** Catalog families the author is known for (informational). */
  topics?: string[];
}

export interface CuratedList {
  version: number;
  updated?: string;
  authors: CuratedAuthor[];
}

const USERNAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,28}$/;

/** Validate and normalise curated-authors.json; bad entries are dropped, not fatal. */
export function parseCuratedAuthors(json: string): CuratedList | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as { version?: unknown; updated?: unknown; authors?: unknown };
  if (!Array.isArray(obj.authors)) return undefined;
  const seen = new Set<string>();
  const authors: CuratedAuthor[] = [];
  for (const a of obj.authors) {
    if (!a || typeof a !== 'object') continue;
    const { username, reason, topics } = a as { username?: unknown; reason?: unknown; topics?: unknown };
    if (typeof username !== 'string' || !USERNAME.test(username)) continue;
    const key = username.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    authors.push({
      username,
      reason: typeof reason === 'string' ? reason : '',
      topics: Array.isArray(topics) ? topics.filter((t): t is string => typeof t === 'string') : undefined,
    });
  }
  return {
    version: typeof obj.version === 'number' ? obj.version : 1,
    updated: typeof obj.updated === 'string' ? obj.updated : undefined,
    authors,
  };
}

/** Settings keys for the copy of the list the user has fetched, and when it was fetched (ms since epoch). */
export const CURATED_RAW_KEY = 'curatedAuthorsRaw';
export const CURATED_FETCHED_KEY = 'curatedAuthorsFetchedAt';

/**
 * The list the app uses: the copy the user fetched earlier, if it is still valid, else the bundled copy. A stored copy
 * that does not parse is ignored, so it can never take the working list away.
 */
export async function storedCuratedList(store: { getRaw(key: string): Promise<unknown> }, bundled: CuratedList): Promise<CuratedList> {
  const raw = await store.getRaw(CURATED_RAW_KEY);
  if (typeof raw === 'string') {
    const parsed = parseCuratedAuthors(raw);
    if (parsed && parsed.authors.length > 0) return parsed;
  }
  return bundled;
}

export type CuratedCheck =
  | { kind: 'updated'; raw: string; list: CuratedList }
  | { kind: 'same'; raw: string }
  | { kind: 'failed' };

/**
 * Fetch the list when the user asks for it. Offline, a repository or tag that does not exist (404), a bad status, an
 * unreadable file or an empty list all give 'failed': nothing is changed, and nothing about the error is shown.
 */
export async function checkCuratedAuthors(http: HttpClient, url: string, current: CuratedList): Promise<CuratedCheck> {
  let raw: string;
  try {
    const res = await http.request('GET', url);
    if (res.status !== 200) return { kind: 'failed' };
    raw = await res.text();
  } catch {
    return { kind: 'failed' };
  }
  const list = parseCuratedAuthors(raw);
  if (!list || list.authors.length === 0) return { kind: 'failed' };
  const same = JSON.stringify([list.version, list.updated, list.authors]) === JSON.stringify([current.version, current.updated, current.authors]);
  return same ? { kind: 'same', raw } : { kind: 'updated', raw, list };
}
