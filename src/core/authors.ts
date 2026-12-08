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

/** Fetch the list from the project repository; fall back to the bundled copy on any failure. */
export async function loadCuratedAuthors(http: HttpClient, url: string, bundled: CuratedList): Promise<CuratedList> {
  try {
    const res = await http.request('GET', url);
    if (res.status === 200) {
      const parsed = parseCuratedAuthors(await res.text());
      if (parsed && parsed.authors.length > 0) return parsed;
    }
  } catch {
    /* offline or repo not published yet */
  }
  return bundled;
}
