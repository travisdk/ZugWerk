import { normalizeMove } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import { positionFromFen } from './chessutil';

/**
 * A small, engine-agnostic interface. The rest of the app asks for an analysis of a position and
 * never sees UCI, workers or WebAssembly. Tests use a mock that implements `Engine`.
 */

/** Evaluation from the point of view of the side to move: centipawns, or moves to mate (negative: being mated). */
export interface EngineScore {
  cp?: number;
  mate?: number;
}

export interface EngineLine {
  /** Best move of this line, UCI (castling as the king's two-square move). */
  move: string;
  score: EngineScore;
  /** Principal variation in UCI, starting with `move`. */
  pv: string[];
  depth: number;
  /** 1 for the best line, 2 for the second best, and so on. */
  rank: number;
}

export interface Analysis {
  /** Lines in rank order; the first is the best one. Empty when the side to move has no legal move. */
  lines: EngineLine[];
}

export interface AnalyseOptions {
  /** Search depth in plies. */
  depth?: number;
  /** Or: think this long (milliseconds). When both are given, whichever ends first. */
  movetimeMs?: number;
  /** How many best lines to report (default 1). */
  multipv?: number;
  /** Only consider these moves (UCI): used to evaluate one candidate in a position. */
  searchMoves?: string[];
  /** Or: stop after this many positions have been searched (a steady way to weaken the engine). */
  nodes?: number;
  /** Playing strength; absent means full strength. */
  strength?: Strength;
  /** Background work (live analysis): a job without this flag stops it and goes first. */
  background?: boolean;
  /** Called with the lines found so far every time the engine reports deeper ones. */
  onInfo?: (lines: EngineLine[]) => void;
}

/** How the engine is held back. `limitElo` uses its own limiter (about 1320 and up), `skill` is 0..20. */
export interface Strength {
  limitElo?: number;
  skill?: number;
}

export interface Engine {
  analyse(fen: string, opts?: AnalyseOptions): Promise<Analysis>;
  /** Stop thinking now; the pending analysis ends with what it has. */
  stop(): void;
  dispose(): void;
}

export class EngineError extends Error {}

// ---------------------------------------------------------------- scores

const MATE_CP = 100_000;

/** One number for a score so that moves can be compared; mates are worth more than any material. */
export function scoreValue(s: EngineScore): number {
  if (s.mate !== undefined) return s.mate > 0 ? MATE_CP - s.mate : -MATE_CP - s.mate;
  return s.cp ?? 0;
}

/** The score seen from White (the engine reports it for the side to move). */
export function whiteScore(fen: string, s: EngineScore): EngineScore {
  const flip = fen.split(' ')[1] === 'b';
  if (!flip) return s;
  return { cp: s.cp === undefined ? undefined : -s.cp, mate: s.mate === undefined ? undefined : -s.mate };
}

/** Share of the bar given to White, 0..1 (a gentle curve: +3 pawns is clearly winning but not full). */
export function whiteShare(white: EngineScore): number {
  if (white.mate !== undefined) return white.mate > 0 ? 1 : white.mate < 0 ? 0 : 0.5;
  const cp = white.cp ?? 0;
  return 1 / (1 + Math.exp(-cp / 220));
}

// ---------------------------------------------------------------- UCI parsing

export interface InfoLine {
  depth: number;
  rank: number;
  score: EngineScore;
  pv: string[];
}

/** Parse an `info ...` line. Returns undefined for lines that carry no usable evaluation and variation. */
export function parseInfo(line: string): InfoLine | undefined {
  if (!line.startsWith('info ')) return undefined;
  const t = line.trim().split(/\s+/);
  let depth = 0;
  let rank = 1;
  let score: EngineScore | undefined;
  let pv: string[] = [];
  for (let i = 1; i < t.length; i++) {
    const k = t[i];
    if (k === 'depth') depth = Number(t[++i]);
    else if (k === 'multipv') rank = Number(t[++i]);
    else if (k === 'score') {
      const kind = t[++i];
      const v = Number(t[++i]);
      if (!Number.isFinite(v)) return undefined;
      score = kind === 'mate' ? { mate: v } : kind === 'cp' ? { cp: v } : undefined;
      // `lowerbound` / `upperbound` follow the number: the value is not final yet
      if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') return undefined;
    } else if (k === 'pv') {
      pv = t.slice(i + 1);
      break;
    }
  }
  if (!score || pv.length === 0 || !depth) return undefined;
  return { depth, rank, score, pv };
}

/** The move in a `bestmove` line, `null` for `bestmove (none)`, undefined when the line is something else. */
export function parseBestMove(line: string): string | null | undefined {
  const m = /^bestmove\s+(\S+)/.exec(line.trim());
  if (!m) return undefined;
  return m[1] === '(none)' || m[1] === '0000' ? null : m[1];
}

// ---------------------------------------------------------------- UCI engine over a transport

/** Whatever carries text lines to and from an engine: a Web Worker, a child process, a test double. */
export interface UciTransport {
  send(command: string): void;
  onLine(handler: (line: string) => void): void;
  /** Called when the engine cannot run at all (the worker failed to load, the process died). */
  onError?(handler: (message: string) => void): void;
  close(): void;
}

export const ENGINE_START_TIMEOUT_MS = 20_000;
export const ENGINE_SEARCH_TIMEOUT_MS = 60_000;
export const ENGINE_DEFAULT_DEPTH = 12;

interface Pending {
  fen: string;
  opts: AnalyseOptions;
  resolve: (a: Analysis) => void;
  reject: (e: Error) => void;
  /** A more important job arrived while this background one was starting. */
  preempted?: boolean;
}

export class UciEngine implements Engine {
  private ready?: Promise<void>;
  private waiters: ((line: string) => void)[] = [];
  private failers = new Set<(e: Error) => void>();
  private broken?: EngineError;
  private queue: Pending[] = [];
  private busy = false;
  private multipv = 1;
  private strengthKey = '';
  private current?: Pending;
  private disposed = false;

  constructor(private readonly transport: UciTransport) {
    transport.onLine((line) => {
      for (const w of [...this.waiters]) w(line);
    });
    transport.onError?.((message) => {
      this.broken = new EngineError(message);
      for (const f of [...this.failers]) f(this.broken);
    });
  }

  private waitFor<T>(pick: (line: string) => T | undefined, timeoutMs: number, what: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        this.waiters = this.waiters.filter((w) => w !== waiter);
        this.failers.delete(fail);
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new EngineError(`The chess engine did not answer (${what})`));
      }, timeoutMs);
      const fail = (e: Error) => {
        cleanup();
        reject(e);
      };
      const waiter = (line: string) => {
        const v = pick(line);
        if (v === undefined) return;
        cleanup();
        resolve(v);
      };
      this.waiters.push(waiter);
      this.failers.add(fail);
      if (this.broken) fail(this.broken);
    });
  }

  private start(): Promise<void> {
    this.ready ??= (async () => {
      const uciok = this.waitFor((l) => (l.trim() === 'uciok' ? true : undefined), ENGINE_START_TIMEOUT_MS, 'start');
      this.transport.send('uci');
      await uciok;
      this.transport.send('setoption name Hash value 16');
      const readyok = this.waitFor((l) => (l.trim() === 'readyok' ? true : undefined), ENGINE_START_TIMEOUT_MS, 'ready');
      this.transport.send('isready');
      await readyok;
    })();
    return this.ready;
  }

  analyse(fen: string, opts: AnalyseOptions = {}): Promise<Analysis> {
    if (this.disposed) return Promise.reject(new EngineError('The chess engine was closed'));
    return new Promise<Analysis>((resolve, reject) => {
      const job = { fen, opts, resolve, reject };
      // a job that is not background work goes before waiting background jobs, and stops a background search that runs
      if (opts.background) this.queue.push(job);
      else {
        const at = this.queue.findIndex((j) => j.opts.background);
        this.queue.splice(at < 0 ? this.queue.length : at, 0, job);
        if (this.current?.opts.background) {
          this.current.preempted = true;
          this.stop();
        }
      }
      void this.pump();
    });
  }

  stop(): void {
    if (this.busy) this.transport.send('stop');
  }

  dispose(): void {
    this.disposed = true;
    for (const p of this.queue.splice(0)) p.reject(new EngineError('The chess engine was closed'));
    try {
      this.transport.send('quit');
    } catch {
      /* already gone */
    }
    this.transport.close();
  }

  private async pump(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      for (let job = this.queue.shift(); job; job = this.queue.shift()) {
        try {
          job.resolve(await this.run(job));
        } catch (e) {
          job.reject(e instanceof Error ? e : new EngineError(String(e)));
        }
      }
    } finally {
      this.busy = false;
    }
  }

  /** Send the options that differ from what the engine has now (so a full-strength search after a weak one resets it). */
  private applyStrength(s: Strength | undefined) {
    const key = s?.limitElo !== undefined ? `elo${s.limitElo}` : s?.skill !== undefined ? `skill${s.skill}` : 'full';
    if (key === this.strengthKey) return;
    this.strengthKey = key;
    const limit = s?.limitElo !== undefined;
    this.transport.send(`setoption name UCI_LimitStrength value ${limit}`);
    if (limit) this.transport.send(`setoption name UCI_Elo value ${Math.round(s!.limitElo!)}`);
    this.transport.send(`setoption name Skill Level value ${s?.skill ?? 20}`);
  }

  private async run(job: Pending): Promise<Analysis> {
    const { fen, opts } = job;
    this.current = job;
    try {
      return await this.search(fen, opts);
    } finally {
      this.current = undefined;
    }
  }

  private async search(fen: string, opts: AnalyseOptions): Promise<Analysis> {
    await this.start();
    this.applyStrength(opts.strength);
    const want = Math.max(1, opts.multipv ?? 1);
    if (want !== this.multipv) {
      this.transport.send(`setoption name MultiPV value ${want}`);
      this.multipv = want;
    }
    const best = new Map<number, InfoLine>();
    const collect = (l: string) => {
      const info = parseInfo(l);
      if (info && info.depth >= (best.get(info.rank)?.depth ?? 0)) {
        best.set(info.rank, info);
        if (opts.onInfo) opts.onInfo(toLines(best));
      }
    };
    this.waiters.push(collect);
    const done = this.waitFor<string | null>((l) => parseBestMove(l), ENGINE_SEARCH_TIMEOUT_MS, 'search');
    this.transport.send(`position fen ${fen}`);
    const parts = ['go'];
    if (opts.depth !== undefined) parts.push('depth', String(opts.depth));
    if (opts.movetimeMs !== undefined) parts.push('movetime', String(opts.movetimeMs));
    if (opts.nodes !== undefined) parts.push('nodes', String(opts.nodes));
    if (opts.depth === undefined && opts.movetimeMs === undefined && opts.nodes === undefined) parts.push('depth', String(ENGINE_DEFAULT_DEPTH));
    if (opts.searchMoves?.length) parts.push('searchmoves', ...opts.searchMoves);
    this.transport.send(parts.join(' '));
    if (this.current?.preempted) this.transport.send('stop');
    let bestMove: string | null;
    try {
      bestMove = await done;
    } catch (e) {
      this.transport.send('stop');
      throw e;
    } finally {
      this.waiters = this.waiters.filter((w) => w !== collect);
    }
    const lines = toLines(best);
    if (lines.length === 0 && bestMove) {
      // a search so short that no info line was printed
      lines.push({ move: bestMove, score: { cp: 0 }, pv: [bestMove], depth: 0, rank: 1 });
    }
    return { lines };
  }
}

function toLines(best: Map<number, InfoLine>): EngineLine[] {
  return [...best.values()]
    .sort((a, b) => a.rank - b.rank)
    .map((i) => ({ move: i.pv[0]!, score: i.score, pv: i.pv, depth: i.depth, rank: i.rank }));
}

// ---------------------------------------------------------------- helpers on moves

export interface PlayedUci {
  san: string;
  uci: string;
  fen: string;
}

/** Play a UCI move (castling as the king's two-square move) and describe the result, or undefined if it is illegal. */
export function playUci(fen: string, uci: string): PlayedUci | undefined {
  const pos = positionFromFen(fen);
  const parsed = parseUci(uci);
  if (!parsed || !('from' in parsed)) return undefined;
  const move = normalizeMove(pos, parsed);
  if (!pos.isLegal(move)) return undefined;
  const san = makeSan(pos, move);
  const out = makeUci(parsed);
  pos.play(move);
  return { san, uci: out, fen: makeFen(pos.toSetup()) };
}

/** A line of UCI moves played from a position: SAN and the position after each move (stops at an illegal move). */
export function playLine(fen: string, ucis: string[]): { sans: string[]; fens: string[]; ucis: string[] } {
  const sans: string[] = [];
  const fens: string[] = [];
  const played: string[] = [];
  let cur = fen;
  for (const u of ucis) {
    const p = playUci(cur, u);
    if (!p) break;
    sans.push(p.san);
    fens.push(p.fen);
    played.push(p.uci);
    cur = p.fen;
  }
  return { sans, fens, ucis: played };
}
