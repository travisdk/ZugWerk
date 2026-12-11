import { LIBRARY_CHUNK, summarizeGame } from './masters';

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
  /** Games read so far (readable or not). The file is read in parts, so the total is not known in advance. */
  done: number;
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
const GAME_START = /(^|\n)\[Event\s/g;
/** The longest text that can begin a game start ('\\n[Event ') when it is split between two parts. */
const GAME_START_LENGTH = 8;

/** Text in, one PGN game at a time. Chunks may break anywhere; a game is given only when the next one has started. */
export async function* pgnGames(source: AsyncIterable<string> | string): AsyncGenerator<string> {
  const chunks: AsyncIterable<string> = typeof source === 'string' ? (async function* () { yield source; })() : source;
  let buf = '';
  for await (const chunk of chunks) {
    buf += chunk;
    // every line that starts a game; all but the last one are complete games
    const starts: number[] = [];
    GAME_START.lastIndex = 0;
    for (let m = GAME_START.exec(buf); m; m = GAME_START.exec(buf)) starts.push(m.index + m[1]!.length);
    for (let i = 0; i + 1 < starts.length; i++) {
      const game = buf.slice(starts[i], starts[i + 1]).trim();
      if (game) yield game;
    }
    // keep the unfinished game; with no game start yet, only the end that could still be the start of one
    if (starts.length > 0) buf = buf.slice(starts[starts.length - 1]!);
    else buf = buf.slice(-GAME_START_LENGTH);
  }
  const rest = buf.trim();
  if (rest && /^\[Event\s/.test(rest)) yield rest;
}

/**
 * Import the games of one PGN source in steps. Only finished imports are ever searched: when the import is cancelled
 * or fails half way, everything it wrote is removed again.
 */
export async function importPgnFile(store: ImportStore, name: string, source: AsyncIterable<string> | string, opts: ImportOptions = {}): Promise<ImportReport> {
  const now = opts.now ?? Date.now;
  const yieldFn = opts.yieldFn ?? nextTick;
  const importId = await store.startImport(name, now());
  let imported = 0;
  let skipped = 0;
  let read = 0;
  try {
    let batch: string[] = [];
    const flush = async () => {
      const rows = [];
      for (const pgn of batch) {
        const s = summarizeGame(pgn);
        if (s) rows.push({ pgn, white: s.white, black: s.black, year: s.year, result: s.result, opening: s.opening, positions: s.positions });
        else skipped++;
      }
      batch = [];
      if (rows.length) await store.addGames(importId, rows);
      imported += rows.length;
      opts.onProgress?.({ done: read });
      await yieldFn();
    };
    for await (const game of pgnGames(source)) {
      if (opts.signal?.aborted) throw new ImportCancelled();
      batch.push(game);
      read++;
      if (batch.length >= LIBRARY_CHUNK) await flush();
    }
    if (batch.length) await flush();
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

/** The bytes of a file are read this many at a time. */
export const READ_CHUNK_BYTES = 1 << 20;

/** A gzip-packed file was chosen, but this browser cannot unpack it. */
export class PackedNotSupported extends Error {
  constructor() {
    super('gzip is not supported here');
  }
}

/** The bytes of a blob in slices, so a big file is never in memory as a whole. Works wherever Blob.slice does. */
async function* byteChunks(file: Blob): AsyncGenerator<Uint8Array> {
  for (let at = 0; at < file.size; at += READ_CHUNK_BYTES) {
    yield new Uint8Array(await file.slice(at, at + READ_CHUNK_BYTES).arrayBuffer());
  }
}

/** The same bytes, unpacked. Needs DecompressionStream; without it the caller gets `PackedNotSupported`. */
async function* unpacked(chunks: AsyncGenerator<Uint8Array>): AsyncGenerator<Uint8Array> {
  if (typeof DecompressionStream === 'undefined' || typeof ReadableStream === 'undefined') throw new PackedNotSupported();
  const source = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await chunks.next();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
  });
  const reader = source.pipeThrough(new DecompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    yield value;
  }
}

/**
 * Read a file in parts as text, using only Blob.slice, arrayBuffer and TextDecoder (with `stream: true`, so a character
 * cut between two parts stays whole): this works in every browser, WebKitGTK included. A gzip-packed file (`.pgn.gz`)
 * is unpacked on the way when the browser can do that, otherwise `PackedNotSupported` is thrown.
 */
export async function* readPgnParts(file: Blob): AsyncGenerator<string> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const packed = head[0] === 0x1f && head[1] === 0x8b;
  const decoder = new TextDecoder('utf-8');
  const bytes = packed ? unpacked(byteChunks(file)) : byteChunks(file);
  for await (const chunk of bytes) {
    const text = decoder.decode(chunk, { stream: true });
    if (text) yield text;
  }
  const rest = decoder.decode();
  if (rest) yield rest;
}
