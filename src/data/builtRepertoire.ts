import { branchNodes } from '../core/extend';
import { toOpeningTree } from '../core/repertoireBuilder';
import type { BuiltTree } from '../core/repertoireBuilder';
import { chooseMove, trainableNodeIds } from '../core/repertoireChoice';
import type { MoveNodeData, OpeningTree } from '../core/types';
import type { Repos } from './repositories';

/** The choices a repertoire was built with, kept so that gaps can later be searched at the same level. */
export interface BuildChoices {
  /** Family or variant path in the catalog, e.g. ["Ruy Lopez", "Berlin Defense"]. */
  path: string[];
  coverage: number;
  ratings: number[];
  speeds: string[];
  /** Where the user's moves started: a study chapter or one of the user's own openings. */
  base?: { kind: 'chapter' | 'opening'; id: string; name: string };
}

export function parseBuildChoices(json: string | null): BuildChoices | undefined {
  if (!json) return undefined;
  try {
    return JSON.parse(json) as BuildChoices;
  } catch {
    return undefined;
  }
}

/** Save a built repertoire as a new opening of the user's. */
export async function saveBuilt(
  repos: Repos,
  tree: BuiltTree,
  meta: { name: string; catalogOpeningId?: string | null; choices: BuildChoices },
  now: number,
): Promise<number> {
  return repos.openings.create(
    { name: meta.name, color: tree.color, catalogOpeningId: meta.catalogOpeningId ?? null, sourceKind: 'built', buildOpts: JSON.stringify(meta.choices) },
    toOpeningTree(tree),
    now,
  );
}

/** Add nodes (a filled gap) to an opening and give the user's new moves cards, so Drill asks for them. */
export async function addGapNodes(repos: Repos, openingId: number, added: MoveNodeData[], now: number): Promise<void> {
  if (added.length === 0) return;
  await repos.openings.appendNodes(openingId, added);
  await repos.cards.ensureCards(openingId, added.filter((n) => n.isUserMove).map((n) => n.id), now);
}

/**
 * "Build on from here": add a built branch below a position of an existing opening. Nothing that exists is touched
 * (cards, progress and learned lines stay as they were); the user's new moves get cards. Returns the new nodes.
 */
export async function extendOpening(repos: Repos, openingId: number, tree: OpeningTree, nodeId: number, branch: OpeningTree, now: number): Promise<MoveNodeData[]> {
  const added = branchNodes(tree, nodeId, branch);
  await addGapNodes(repos, openingId, added, now);
  return added;
}

/**
 * Choose the move the user plays in a position ("Clean up", or "Make this my move"). The others in that position are set
 * aside, not deleted, and they keep their cards. The chosen move gets a card, so Drill asks for it.
 */
export async function chooseMoveIn(repos: Repos, openingId: number, tree: OpeningTree, key: string, uci: string, now: number): Promise<void> {
  const { tree: next } = chooseMove(tree, key, uci);
  // every user move's role is written, not only the changed ones: a tree read with a repaired choice is saved as repaired
  const roles = next.nodes.filter((n) => n.isUserMove && n.parent !== null).map((n) => ({ idx: n.id, main: n.main !== false }));
  await repos.openings.setChosen(openingId, roles);
  // every user move that is now trained gets a card where it has none (the chosen line and below it)
  const trained = trainableNodeIds(next);
  await repos.cards.ensureCards(
    openingId,
    next.nodes.filter((n) => n.isUserMove && n.parent !== null && trained.has(n.id)).map((n) => n.id),
    now,
  );
}

/** Make the user's move the repertoire move in a position ("Accept my move"). */
export async function acceptUserMove(
  repos: Repos,
  openingId: number,
  nodeId: number,
  move: { san: string; uci: string; fen: string },
  now: number,
): Promise<boolean> {
  const newId = await repos.openings.replaceUserMove(openingId, nodeId, move);
  if (newId === undefined) return false;
  await repos.cards.ensureCards(openingId, [newId], now);
  return true;
}

