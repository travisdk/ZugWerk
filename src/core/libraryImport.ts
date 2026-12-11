import { LIBRARY_CHUNK, splitPgnGames, summarizeGame } from './masters';

/** What the import needs from storage. */
export interface ImportStore {
  startImport(name: string, now: number): Promise<number>;
  addGames(importId: number, games: { pgn: string; white: string; black: string; year?: number; result: string; opening: string; positions: string[] }[]): Promise<void>;
  finishImport(importId: number): Promise<void>;
  removeImport(importId: number): Promise<void>;
}

export class ImportCancelled extends Error {
  constructor() {
    super('Cancelled');
  }
}

export interface ImportProgress {
  /** Games read so far (readable or not). */
  done: number;
  total: number;
}

export interface ImportOptions {
  now?: () => number;
  /** A pause between steps, so the page can draw. */
  yieldFn?: () => Promise<void>;
  onProgress?: (p: ImportProgress) => void;
  /** Checked between steps; when it turns true the import is removed completely and `ImportCancelled` is thrown. */
  signal?: { aborted: boolean };
}

export interface ImportReport {
  importId: number;
  imported: number;
  skipped: number;
}

const nextTick = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Import the games of one PGN file in steps. Only finished imports are ever searched: when the import is cancelled
 * or fails half way, everything it wrote is removed again.
 */
export async function importPgnFile(store: ImportStore, name: string, text: string, opts: ImportOptions = {}): Promise<ImportReport> {
  const now = opts.now ?? Date.now;
  const yieldFn = opts.yieldFn ?? nextTick;
  const games = splitPgnGames(text);
  const importId = await store.startImport(name, now());
  let imported = 0;
  let skipped = 0;
  try {
    for (let i = 0; i < games.length; i += LIBRARY_CHUNK) {
      if (opts.signal?.aborted) throw new ImportCancelled();
      const rows = [];
      for (const pgn of games.slice(i, i + LIBRARY_CHUNK)) {
        const s = summarizeGame(pgn);
        if (s) rows.push({ pgn, white: s.white, black: s.black, year: s.year, result: s.result, opening: s.opening, positions: s.positions });
        else skipped++;
      }
      if (rows.length) await store.addGames(importId, rows);
      imported += rows.length;
      opts.onProgress?.({ done: Math.min(i + LIBRARY_CHUNK, games.length), total: games.length });
      await yieldFn();
    }
    if (opts.signal?.aborted) throw new ImportCancelled();
    // a file with no readable game keeps no collection at all
    if (imported === 0) {
      await store.removeImport(importId);
      return { importId, imported, skipped };
    }
    await store.finishImport(importId);
    return { importId, imported, skipped };
  } catch (e) {
    await store.removeImport(importId);
    throw e;
  }
}
