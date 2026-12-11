/**
 * Mixing a Drill plan: lines come in a shuffled order, so questions from different lines are mixed, and some lines
 * start in the middle, at a position the user reaches on the way. Due repetitions still come before new moves.
 * Randomness is injected (a seeded generator), so the mix can be tested.
 */
import type { DrillItem, DrillPlan } from './drill';
import type { OpeningTree } from './types';

/** Share of lines that start in the middle, when there is a line to start in. */
export const DRILL_MID_START_CHANCE = 0.4;

/** A small seeded generator (mulberry32): the same seed gives the same sequence, values in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(xs: readonly T[], rng: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Where a line starts: at its first move, or (sometimes) at a later move, as long as no question of the line comes
 * before it. The moves before the start are shown as context instead of being asked.
 */
function pickStart(item: DrillItem, rng: () => number, midStart: number): number {
  const first = item.nodes.findIndex((n) => item.ask.has(n));
  if (first <= 0) return 0;
  if (rng() >= midStart) return 0;
  return 1 + Math.floor(rng() * first); // 1..first
}

/**
 * Mix a plan: the repetitions in one shuffled group, the new moves in another (repetitions first), and each line may
 * start in the middle. Counts are unchanged.
 */
export function blendPlan(plan: DrillPlan, rng: () => number, midStart = DRILL_MID_START_CHANCE): DrillPlan {
  const reviews = shuffled(
    plan.items.filter((it) => it.reviews > 0),
    rng,
  );
  const fresh = shuffled(
    plan.items.filter((it) => it.reviews === 0),
    rng,
  );
  const items = [...reviews, ...fresh].map((it) => ({ ...it, start: pickStart(it, rng, midStart) }));
  return { ...plan, items };
}

/**
 * The moves of a path as text, with move numbers: "1. e4 e5 2. Nf3". `fenBefore` tells the number and the side, so a
 * path that starts with Black's move reads "1... e5".
 */
export function movesText(tree: OpeningTree, ids: readonly number[]): string {
  return ids
    .map((id, i) => {
      const n = tree.nodes[id]!;
      const [, side = 'w', , , , fullmove = '1'] = n.fenBefore.split(' ');
      if (side === 'w') return `${fullmove}. ${n.san}`;
      return i === 0 ? `${fullmove}... ${n.san}` : n.san;
    })
    .join(' ');
}
