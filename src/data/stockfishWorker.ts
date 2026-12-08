import type { Engine, UciTransport } from '../core/engine';
import { UciEngine } from '../core/engine';

/** Stockfish 19, lite single-threaded WebAssembly build, shipped with the app (see public/stockfish/README.txt). */
export const STOCKFISH_URL = `${import.meta.env.BASE_URL}stockfish/stockfish-19-lite-single.js`;

/** Runs the engine in a Web Worker so the screen never freezes while it thinks. */
export class WorkerTransport implements UciTransport {
  private worker: Worker;
  constructor(url: string = STOCKFISH_URL) {
    this.worker = new Worker(url);
  }
  send(command: string): void {
    this.worker.postMessage(command);
  }
  onLine(handler: (line: string) => void): void {
    this.worker.onmessage = (e: MessageEvent) => handler(String(e.data));
  }
  onError(handler: (message: string) => void): void {
    this.worker.onerror = (e: ErrorEvent) => handler(e.message || 'The chess engine could not start');
  }
  close(): void {
    this.worker.terminate();
  }
}

let shared: Engine | undefined;

/** The one engine of the app, started the first time something needs it. */
export function sharedEngine(): Engine {
  shared ??= new UciEngine(new WorkerTransport());
  return shared;
}
