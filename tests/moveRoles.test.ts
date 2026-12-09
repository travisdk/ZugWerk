import { beforeEach, describe, expect, it } from 'vitest';
import { treeFromPgn } from '../src/core/pgn';
import { moveGroups, undecidedGroups } from '../src/core/repertoireRoles';
import { userMoves } from '../src/core/tree';
import { applyRoles } from '../src/data/builtRepertoire';
import { Repos } from '../src/data/repositories';
import { memoryDb } from './nodeDriver';

const NOW = new Date('2026-03-10T10:00:00').getTime();
// after 2...Nc6 White can play 3.Bc4 or 3.Bb5
const PGN = `[Event "t"]
[Result "*"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 ( 3. Bb5 a6 4. Ba4 ) 3... Bc5 4. c3 *
`;

let repos: Repos;
beforeEach(async () => {
  repos = new Repos(await memoryDb());
});

async function addTwoBishops() {
  const tree = treeFromPgn(PGN, 'white')!;
  const id = await repos.openings.create({ name: 'Two bishops', color: 'white', sourceKind: 'pgn' }, tree, NOW);
  const loaded = (await repos.openings.getTree(id, 'white'))!;
  return { id, loaded };
}

describe('moves of one position', () => {
  it('groups the user moves that share a position, and nothing else', () => {
    const tree = treeFromPgn(PGN, 'white')!;
    const groups = moveGroups(tree);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.nodes.map((n) => n.san)).toEqual(['Bc4', 'Bb5']);
  });

  it('an import with variations asks about the position; the first move is the main one', async () => {
    const { loaded } = await addTwoBishops();
    const [first, second] = moveGroups(loaded)[0]!.nodes;
    expect(first!.main).toBe(true);
    expect(second!.main).toBe(false);
    expect(first!.decided).toBe(false);
    expect(second!.decided).toBe(false);
    expect(undecidedGroups(loaded)).toHaveLength(1);
  });

  it('answering the question sets main and training, and drops the cards of moves not trained', async () => {
    const { id, loaded } = await addTwoBishops();
    const bc4 = loaded.nodes.find((n) => n.san === 'Bc4')!.id;
    const bb5 = loaded.nodes.find((n) => n.san === 'Bb5')!.id;
    await repos.cards.ensureCards(id, [bc4, bb5], NOW);
    await applyRoles(repos, id, [
      { idx: bb5, main: true, trained: true },
      { idx: bc4, main: false, trained: false },
    ], NOW);
    const after = (await repos.openings.getTree(id, 'white'))!;
    expect(after.nodes.find((n) => n.id === bb5)).toMatchObject({ main: true, trained: true, decided: true });
    expect(after.nodes.find((n) => n.id === bc4)).toMatchObject({ main: false, trained: false, decided: true });
    expect(undecidedGroups(after)).toHaveLength(0);
    const cards = await repos.db.select<{ node_idx: number }>(`SELECT node_idx FROM review_card WHERE user_opening_id = ?`, [id]);
    expect(cards.map((c) => c.node_idx)).toEqual([bb5]);
  });

  it('a move that is not trained gets no card when cards are made later', async () => {
    const { id, loaded } = await addTwoBishops();
    const bc4 = loaded.nodes.find((n) => n.san === 'Bc4')!.id;
    const bb5 = loaded.nodes.find((n) => n.san === 'Bb5')!.id;
    await applyRoles(repos, id, [
      { idx: bb5, main: true, trained: true },
      { idx: bc4, main: false, trained: false },
    ], NOW);
    // Bb5 got its card in applyRoles; Bc4 is not trained; the other user moves get one each
    expect(await repos.cards.ensureCards(id, userMoves(loaded).map((n) => n.id), NOW)).toBe(userMoves(loaded).length - 2);
    const cards = await repos.db.select<{ node_idx: number }>(`SELECT node_idx FROM review_card WHERE user_opening_id = ?`, [id]);
    expect(cards.map((c) => c.node_idx)).not.toContain(bc4);
  });
});
