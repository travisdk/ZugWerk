export interface Candidate {
  id: string;
  fen: string;
  moves: string;
  rating: number;
  game: string;
  popularity: number;
  plays: number;
  /** Colour of the player who solves the puzzle. */
  color: 'white' | 'black';
  /** Catalog group key of the deepest opening tag. */
  group: string;
  path: string[];
}

export interface Caps {
  perVariant: number;
  perFamily: number;
}

/** Rating bands the picks are spread over. */
export const BANDS = [800, 1100, 1400, 1700, 2000, 2300, Infinity];
export const band = (r: number) => BANDS.findIndex((b) => r < b);
const score = (a: Candidate, b: Candidate) => b.popularity - a.popularity || b.plays - a.plays || a.id.localeCompare(b.id);

/**
 * Choose puzzles per opening group, spread over rating bands and both colours (round robin over the
 * most popular of each), at most `perVariant` per group and `perFamily` per family.
 * Returns the picks by family name; within a family the groups share the cap by taking turns.
 */
export function selectPuzzles(all: Candidate[], caps: Caps): Map<string, Candidate[]> {
  const byGroup = new Map<string, Candidate[]>();
  for (const c of all) {
    let l = byGroup.get(c.group);
    if (!l) byGroup.set(c.group, (l = []));
    l.push(c);
  }
  const perFamily = new Map<string, { c: Candidate; rank: number }[]>();
  for (const list of byGroup.values()) {
    // one queue per (band, colour), best first
    const queues = new Map<string, Candidate[]>();
    for (const c of [...list].sort(score)) {
      const k = `${band(c.rating)}-${c.color}`;
      let q = queues.get(k);
      if (!q) queues.set(k, (q = []));
      q.push(c);
    }
    const order = [...queues.keys()].sort();
    const picks: Candidate[] = [];
    for (let round = 0; picks.length < caps.perVariant; round++) {
      let any = false;
      for (const k of order) {
        const c = queues.get(k)![round];
        if (!c) continue;
        any = true;
        if (picks.length < caps.perVariant) picks.push(c);
      }
      if (!any) break;
    }
    const family = list[0]!.path[0]!;
    let fl = perFamily.get(family);
    if (!fl) perFamily.set(family, (fl = []));
    picks.forEach((c, rank) => fl!.push({ c, rank }));
  }
  const out = new Map<string, Candidate[]>();
  for (const [family, items] of perFamily) {
    items.sort((a, b) => a.rank - b.rank || score(a.c, b.c));
    const chosen = items.slice(0, caps.perFamily).map((x) => x.c);
    chosen.sort((a, b) => a.rating - b.rating || a.id.localeCompare(b.id));
    out.set(family, chosen);
  }
  return out;
}
