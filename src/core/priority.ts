/** Which pending studies to index first: those whose title looks like the opening the user is viewing. */

const STOP = new Set(['defense', 'defence', 'opening', 'game', 'variation', 'system', 'attack', 'the', 'a', 'of', 'and', 'for', 'vs']);

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function nameTokens(name: string): string[] {
  return norm(name)
    .split(' ')
    .filter((t) => t && !STOP.has(t));
}

/**
 * 0 = unrelated. Each element of the opening's path (family, then variations) that all appears in the title adds
 * its depth, so a study about the exact variation outranks one about the whole family.
 */
export function studyMatchScore(title: string, path: string[]): number {
  const words = new Set(norm(title).split(' '));
  const compact = norm(title).replace(/ /g, ''); // "CaroKann" and "Caro-Kann" are the same study
  let score = 0;
  path.forEach((element, i) => {
    const tokens = nameTokens(element);
    if (tokens.length === 0) return;
    if (tokens.every((t) => words.has(t) || (t.length >= 4 && compact.includes(t)))) score += i + 1;
  });
  return score;
}

/** The pending study to do next: best match for the opening in focus, otherwise the given order. */
export function pickNext<T extends { title: string }>(pending: T[], focus: string[] | undefined): T | undefined {
  if (!focus || focus.length === 0) return pending[0];
  let best: T | undefined;
  let bestScore = 0;
  for (const s of pending) {
    const sc = studyMatchScore(s.title, focus);
    if (sc > bestScore) {
      best = s;
      bestScore = sc;
    }
  }
  return best ?? pending[0];
}

export interface SearchProgress {
  /** Studies waiting to be indexed. 'failed' ones do not count: as far as the UI is concerned they are done. */
  pending: number;
  /** All known studies. */
  total: number;
}
/** waiting = scheduled but not started (startup delay); running = working right now; settled = finished or given up for this session. */
export type IndexPhase = 'waiting' | 'running' | 'settled';

/**
 * "Still looking for studies" shows only while the indexer is working, or is about to and has something to do
 * (queued studies, or nothing indexed yet at all). Once it has settled, leftover pending or failed studies are ignored.
 */
export function isStillSearching(phase: IndexPhase, progress: SearchProgress | undefined): boolean {
  if (phase === 'running') return true;
  if (phase === 'settled') return false;
  return !progress || progress.pending > 0 || progress.total === 0;
}
