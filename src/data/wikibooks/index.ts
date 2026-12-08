import { buildWikiIndex } from '../../core/wikibooks';
import type { WikiIndex, WikiPosition } from '../../core/wikibooks';

let index: Promise<WikiIndex> | undefined;

/** The Wikibooks explanations, keyed by position. Loaded once, on first use, so start-up stays quick. */
export function loadWikiIndex(): Promise<WikiIndex> {
  index ??= import('./positions.json').then((m) => buildWikiIndex(m.default as unknown as WikiPosition[]));
  return index;
}
