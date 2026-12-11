import { beforeEach, describe, expect, it } from 'vitest';
import { ImportCancelled, importPgnFile } from '../src/core/libraryImport';
import { LIBRARY_CHUNK, splitPgnGames, startNodeFor } from '../src/core/masters';
import { parseViewGame } from '../src/core/gameViewer';
import { Repos } from '../src/data/repositories';
import { OWN_PGN_FILE } from './fixtures/masters';
import { memoryDb } from './nodeDriver';

const NOW = 1_700_000_000_000;
let repos: Repos;
beforeEach(async () => {
  repos = new Repos(await memoryDb());
});

const noYield = async () => undefined;
/** A file with n games; every game is the same short opening, so their positions overlap. */
const bigFile = (n: number) =>
  Array.from({ length: n }, (_, i) => `[Event "E${i}"]\n[White "Player ${i}"]\n[Black "Other"]\n[Date "${2000 + (i % 20)}.01.01"]\n[Result "1-0"]\n[Opening "Test ${i % 3}"]\n\n1. e4 e5 2. Nf3 Nc6 1-0\n`).join('\n');

describe('importing a PGN file', () => {
  it('imports every readable game, and leaves out the broken one', async () => {
    const report = await importPgnFile(repos.library, 'Club', OWN_PGN_FILE + '\n[Event "Broken"]\n[White "Nobody"]\n\n1. Qz9 *\n', { now: () => NOW, yieldFn: noYield });
    expect(report).toMatchObject({ imported: 2, skipped: 1 });
    const [imp] = await repos.library.imports();
    expect(imp).toMatchObject({ name: 'Club', status: 'done', games: 2 });
  });

  it('the games can be searched by player, opening and year', async () => {
    await importPgnFile(repos.library, 'Club', OWN_PGN_FILE, { now: () => NOW, yieldFn: noYield });
    expect((await repos.library.search({ player: 'hansen' })).map((g) => g.white)).toEqual(['Petersen, Carl', 'Hansen, Anna']);
    expect((await repos.library.search({ opening: 'Italian' })).map((g) => g.white)).toEqual(['Hansen, Anna']);
    expect((await repos.library.search({ year: 2021 })).map((g) => g.white)).toEqual(['Petersen, Carl']);
    expect(await repos.library.search({ year: 1999 })).toEqual([]);
  });

  it('finds the games that reached a position, from the indexed positions', async () => {
    await importPgnFile(repos.library, 'Club', OWN_PGN_FILE, { now: () => NOW, yieldFn: noYield });
    const game = parseViewGame(splitPgnGames(OWN_PGN_FILE)[0]!)!;
    const key = game.nodes[1]!.fen.split(' ').slice(0, 4).join(' ');
    const found = await repos.library.gamesAtPosition(key);
    expect(found.map((g) => g.white)).toContain('Hansen, Anna');
    expect(found.length).toBe(2); // both games start with 1. e4
  });

  it('the stored game can be opened at a position in the replay', async () => {
    await importPgnFile(repos.library, 'Club', OWN_PGN_FILE, { now: () => NOW, yieldFn: noYield });
    const [g] = await repos.library.search({ player: 'Hansen, Anna' });
    const pgn = (await repos.library.gamePgn(g!.id))!;
    const game = parseViewGame(pgn)!;
    expect(startNodeFor(game, game.nodes[3]!.fen)).toBe(3);
  });

  it('a file with no games imports nothing and keeps no collection', async () => {
    const report = await importPgnFile(repos.library, 'Empty', 'just some text', { now: () => NOW, yieldFn: noYield });
    expect(report.imported).toBe(0);
    expect(await repos.library.imports()).toEqual([]);
  });

  it('a big file is imported in steps, with progress, and is complete at the end', async () => {
    const n = LIBRARY_CHUNK * 3 + 4;
    const steps: number[] = [];
    const report = await importPgnFile(repos.library, 'Big', bigFile(n), { now: () => NOW, yieldFn: noYield, onProgress: (p) => steps.push(p.done) });
    expect(report.imported).toBe(n);
    expect(steps.length).toBe(4);
    expect(steps.at(-1)).toBe(n);
    expect((await repos.library.imports())[0]!.games).toBe(n);
  });

  it('cancelling half way removes everything the import wrote, and nothing is searchable', async () => {
    const signal = { aborted: false };
    const n = LIBRARY_CHUNK * 3;
    const err = await importPgnFile(repos.library, 'Half', bigFile(n), {
      now: () => NOW,
      yieldFn: noYield,
      signal,
      onProgress: (p) => {
        if (p.done >= LIBRARY_CHUNK) signal.aborted = true;
      },
    }).catch((e) => e);
    expect(err).toBeInstanceOf(ImportCancelled);
    expect(await repos.library.imports()).toEqual([]);
    expect(await repos.library.search({})).toEqual([]);
    expect(await repos.library.gamesAtPosition('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -')).toEqual([]);
  });

  it('a failure half way (the store breaks) removes what was written, and the error is passed on', async () => {
    let writes = 0;
    const flaky = {
      startImport: (name: string, now: number) => repos.library.startImport(name, now),
      addGames: async (id: number, games: Parameters<Repos['library']['addGames']>[1]) => {
        if (++writes === 2) throw new Error('disk full');
        return repos.library.addGames(id, games);
      },
      finishImport: (id: number) => repos.library.finishImport(id),
      removeImport: (id: number) => repos.library.removeImport(id),
    };
    await expect(importPgnFile(flaky, 'Fails', bigFile(LIBRARY_CHUNK * 2 + 1), { now: () => NOW, yieldFn: noYield })).rejects.toThrow('disk full');
    expect(await repos.library.imports()).toEqual([]);
    expect(await repos.library.search({})).toEqual([]);
  });

  it('an import the app was closed in is removed completely at the next start', async () => {
    const id = await repos.library.startImport('Interrupted', NOW);
    await repos.library.addGames(id, [{ pgn: OWN_PGN_FILE, white: 'X', black: 'Y', result: '*', opening: '', positions: ['abc w - -'] }]);
    await repos.library.dropUnfinished();
    expect(await repos.library.search({})).toEqual([]);
    expect(await repos.library.gamePgn(1)).toBeUndefined();
  });

  it('a finished import can be removed, and its games go with it', async () => {
    await importPgnFile(repos.library, 'Club', OWN_PGN_FILE, { now: () => NOW, yieldFn: noYield });
    const [imp] = await repos.library.imports();
    await repos.library.removeImport(imp!.id);
    expect(await repos.library.imports()).toEqual([]);
    expect(await repos.library.search({})).toEqual([]);
  });
});
