import { parseCuratedAuthors } from '../core/authors';
import type { CuratedList } from '../core/authors';
import bundledAuthors from './curated-authors.json';

/** The author list that came with the app. Used until the user fetches a newer one (Settings). */
export const bundledCurated: CuratedList = parseCuratedAuthors(JSON.stringify(bundledAuthors)) ?? { version: 0, authors: [] };
