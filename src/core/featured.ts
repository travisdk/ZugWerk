import type { Catalog, CatalogGroup } from './catalog';
import { getGroup } from './catalog';
import featuredJson from '../data/featured-families.json';

export interface FeaturedEntry {
  /** Display title. */
  title: string;
  /** Catalog hierarchy path the card points to. */
  path: string[];
  /** Who typically plays it, for a small hint on the card. */
  color: 'white' | 'black';
  /** One-line, beginner friendly description. */
  blurb: string;
}

export const featuredEntries: FeaturedEntry[] = featuredJson as FeaturedEntry[];

export interface ResolvedFeatured extends FeaturedEntry {
  group: CatalogGroup;
}

export function resolveFeatured(catalog: Catalog, entries: FeaturedEntry[] = featuredEntries): ResolvedFeatured[] {
  const out: ResolvedFeatured[] = [];
  for (const e of entries) {
    const group = getGroup(catalog, e.path);
    if (group) out.push({ ...e, group });
  }
  return out;
}
