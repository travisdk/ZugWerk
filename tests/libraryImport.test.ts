import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gzipSync } from 'node:zlib';
import { ImportCancelled, PackedNotSupported, READ_CHUNK_BYTES, importPgnFile, pgnGames, readPgnParts } from '../src/core/libraryImport';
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

describe('reading a file in parts', () => {
  async function* parts(text: string, size: number) {
    for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
  }
  async function collect(src: AsyncIterable<string>) {
    const out: string[] = [];
    for await (const g of pgnGames(src)) out.push(g);
    return out;
  }

  it('the games are the same however the text is cut into parts', async () => {
    const whole = splitPgnGames(OWN_PGN_FILE);
    for (let size = 1; size < 40; size += 3) {
      expect(await collect(parts(OWN_PGN_FILE, size))).toEqual(whole);
    }
  });

  it('a game start split between two parts is still found once', async () => {
    const text = '[Event "A"]\n[White "X"]\n\n1. e4 *\n\n[Event "B"]\n[White "Y"]\n\n1. d4 *\n';
    for (let cut = 1; cut < text.length; cut++) {
      expect(await collect(parts(text, cut))).toHaveLength(2);
    }
  });

  it('a chunk that ends inside "[Event " does not lose or split a game', async () => {
    const text = '[Event "A"]\n[White "X"]\n\n1. e4 *\n\n[Event "B"]\n[White "Y"]\n\n1. d4 *\n';
    const at = text.indexOf('[Event "B"]');
    for (const inside of [1, 2, 4, 6, 7]) {
      const cut = at + inside;
      async function* two() {
        yield text.slice(0, cut);
        yield text.slice(cut);
      }
      const games = await collect(two());
      expect(games).toHaveLength(2);
      expect(games[1]).toContain('[Event "B"]');
    }
  });

  it('Windows line endings (\\r\\n) give the same games', async () => {
    const crlf = OWN_PGN_FILE.replace(/\r?\n/g, '\r\n');
    expect(await collect(parts(crlf, 5))).toHaveLength(splitPgnGames(OWN_PGN_FILE).length);
    const report = await importPgnFile(repos.library, 'Crlf', parts(crlf, 13), { now: () => NOW, yieldFn: noYield });
    expect(report.imported).toBe(2);
  });

  it('a file with one game gives that game, and an empty file gives none', async () => {
    const one = '[Event "Only"]\n[White "X"]\n\n1. e4 *\n';
    expect(await collect(parts(one, 3))).toEqual([one.trim()]);
    expect(await collect(parts('', 3))).toEqual([]);
    expect(await collect((async function* () {})())).toEqual([]);
    expect(await collect(parts('   \n\n', 2))).toEqual([]);
  });

  it('text before the first game is ignored', async () => {
    const text = 'Some notes about the file\n% a comment line\n\n[Event "A"]\n[White "X"]\n\n1. e4 *\n\n[Event "B"]\n\n1. d4 *\n';
    const games = await collect(parts(text, 7));
    expect(games).toHaveLength(2);
    expect(games[0]!.startsWith('[Event "A"]')).toBe(true);
  });

  it('games that cannot be read are counted as skipped, and progress counts them too', async () => {
    const text = `${bigFile(3)}\n[Event "Broken"]\n[White "Z"]\n\n1. e4 e5 2. Qh8 *\n`;
    const steps: number[] = [];
    const report = await importPgnFile(repos.library, 'Mixed', parts(text, 11), { now: () => NOW, yieldFn: noYield, onProgress: (p) => steps.push(p.done) });
    expect(report.imported).toBe(3);
    expect(report.skipped).toBe(1);
    expect(steps.at(-1)).toBe(4);
  });

  it('a stream of 20,000 short games is imported without the whole text ever being in one string', async () => {
    const n = 20_000;
    let produced = 0;
    let longest = 0;
    async function* stream() {
      for (let i = 0; i < n; i += 50) {
        const chunk = bigFile(50).replace(/E\d+/g, () => `E${produced++}`);
        longest = Math.max(longest, chunk.length);
        yield chunk;
      }
    }
    let progress = 0;
    const report = await importPgnFile(repos.library, 'Stream', stream(), { now: () => NOW, yieldFn: noYield, onProgress: (p) => (progress = p.done) });
    expect(report.imported).toBe(n);
    expect(report.skipped).toBe(0);
    expect(progress).toBe(n);
    expect(longest).toBeLessThan(50_000); // each part is a small slice; the full text would be about 100x that
    expect((await repos.library.imports())[0]!.games).toBe(n);
  }, 120_000);

  it('an import from parts gives the same collection as from the whole text', async () => {
    const big = bigFile(LIBRARY_CHUNK * 2 + 3);
    const report = await importPgnFile(repos.library, 'Parts', parts(big, 17), { now: () => NOW, yieldFn: noYield });
    expect(report.imported).toBe(LIBRARY_CHUNK * 2 + 3);
    expect((await repos.library.imports())[0]!.games).toBe(LIBRARY_CHUNK * 2 + 3);
  });

  it('a plain text file is read as it is', async () => {
    const file = new Blob([OWN_PGN_FILE]);
    let text = '';
    for await (const p of readPgnParts(file)) text += p;
    expect(text).toBe(OWN_PGN_FILE);
  });

  it('a gzip-packed file (.pgn.gz) is unpacked on the way and imports the same games', async () => {
    const packed = new Blob([new Uint8Array(gzipSync(Buffer.from(OWN_PGN_FILE, 'utf8')))]);
    const report = await importPgnFile(repos.library, 'Packed', readPgnParts(packed), { now: () => NOW, yieldFn: noYield });
    expect(report.imported).toBe(2);
    expect((await repos.library.search({ player: 'Hansen' })).length).toBe(2);
  });
});

describe('reading a file in a browser without the stream helpers (as in an older WebKitGTK)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const without = (...names: string[]) => names.forEach((n) => vi.stubGlobal(n, undefined));
  const read = async (file: Blob) => {
    const parts: string[] = [];
    for await (const p of readPgnParts(file)) parts.push(p);
    return parts;
  };
  const gz = (text: string) => new Blob([new Uint8Array(gzipSync(Buffer.from(text, 'utf8')))]);

  it('a plain file is read in slices without TextDecoderStream and DecompressionStream', async () => {
    without('TextDecoderStream', 'DecompressionStream');
    expect((await read(new Blob([OWN_PGN_FILE]))).join('')).toBe(OWN_PGN_FILE);
    expect(await read(new Blob([]))).toEqual([]);
  });

  it('a file bigger than one slice comes in several parts and is whole again', async () => {
    without('TextDecoderStream', 'DecompressionStream');
    const text = bigFile(LIBRARY_CHUNK * 12);
    const parts = await read(new Blob([text.repeat(Math.ceil((READ_CHUNK_BYTES * 2.5) / text.length))]));
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.join('').length).toBeGreaterThan(READ_CHUNK_BYTES * 2);
  });

  it('a multi-byte character cut between two slices stays whole (æ and ö)', async () => {
    without('TextDecoderStream', 'DecompressionStream');
    for (const ch of ['æ', 'ö', '€', '𝄞']) {
      const bytes = Buffer.from(ch, 'utf8').length;
      for (let cut = 1; cut < bytes; cut++) {
        // the character starts `cut` bytes before the end of the first slice, so the slice ends inside it
        const text = 'a'.repeat(READ_CHUNK_BYTES - cut) + ch + 'zz';
        const parts = await read(new Blob([text]));
        expect(parts.length).toBe(2);
        expect(parts.join('')).toBe(text);
        expect(parts.join('')).not.toContain('\uFFFD');
      }
    }
  });

  it('a player name with æ and ö arrives intact through an import', async () => {
    without('TextDecoderStream', 'DecompressionStream');
    const pad = ' '.repeat(READ_CHUNK_BYTES - 120);
    const text = `${pad}\n[Event "A"]\n[White "Bjørn Æble"]\n[Black "Östen"]\n[Result "1-0"]\n\n1. e4 e5 1-0\n`;
    const report = await importPgnFile(repos.library, 'Names', readPgnParts(new Blob([text])), { now: () => NOW, yieldFn: noYield });
    expect(report.imported).toBe(1);
    expect((await repos.library.search({ player: 'Östen' })).length).toBe(1);
    expect((await repos.library.search({ player: 'Æble' })).length).toBe(1);
  });

  it('a gzip file without DecompressionStream gives a clear error, not a silent failure', async () => {
    without('TextDecoderStream', 'DecompressionStream');
    await expect(read(gz(OWN_PGN_FILE))).rejects.toBeInstanceOf(PackedNotSupported);
    await expect(importPgnFile(repos.library, 'Packed', readPgnParts(gz(OWN_PGN_FILE)), { now: () => NOW, yieldFn: noYield })).rejects.toBeInstanceOf(PackedNotSupported);
    expect(await repos.library.imports()).toEqual([]);
  });

  it('a gzip file is unpacked when DecompressionStream exists, even without TextDecoderStream', async () => {
    without('TextDecoderStream');
    expect((await read(gz(OWN_PGN_FILE))).join('')).toBe(OWN_PGN_FILE);
    const report = await importPgnFile(repos.library, 'Packed', readPgnParts(gz(OWN_PGN_FILE)), { now: () => NOW, yieldFn: noYield });
    expect(report.imported).toBe(2);
  });

  it('a gzip file with a multi-byte character cut between two parts is unpacked whole', async () => {
    without('TextDecoderStream');
    const text = 'a'.repeat(READ_CHUNK_BYTES - 1) + 'æ' + 'zz';
    const parts = await read(gz(text));
    expect(parts.join('')).toBe(text);
  });
});
