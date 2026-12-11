import { RELEARN_GAP, RELEARN_MAX_MISSES } from './config';

/**
 * Questions missed in a Drill session come back later in the same session, so a mistake is not only seen once.
 * A missed question returns after at least `gap` other questions have been answered (or at the end of the session,
 * if fewer are left). A question is missed at most `maxMisses` times; after the last one it is let go.
 *
 * The queue only holds what to ask again and when. It knows nothing about cards or the schedule.
 */
export class RelearnQueue<T> {
  private entries: { item: T; dueAt: number }[] = [];
  private missCount = new Map<string, number>();

  constructor(
    private readonly gap = RELEARN_GAP,
    private readonly maxMisses = RELEARN_MAX_MISSES,
  ) {}

  get size(): number {
    return this.entries.length;
  }

  /** How many times `key` has been missed so far in this session. */
  misses(key: string): number {
    return this.missCount.get(key) ?? 0;
  }

  /**
   * Record a miss on `key`, while `answered` questions are closed. The item comes back once `gap` others have been
   * closed after this one (the +1 is the missed question itself, closed after the miss). Returns false when the key
   * has used up its misses: the question is let go and nothing is queued.
   */
  miss(key: string, answered: number, item: T): boolean {
    const n = this.misses(key) + 1;
    this.missCount.set(key, n);
    if (n >= this.maxMisses) return false;
    this.entries.push({ item, dueAt: answered + this.gap + 1 });
    return true;
  }

  /** The first queued item that is due, given how many questions are closed. */
  takeDue(answered: number): T | undefined {
    const i = this.entries.findIndex((e) => e.dueAt <= answered);
    if (i < 0) return undefined;
    return this.entries.splice(i, 1)[0]!.item;
  }

  /** Everything still queued, in order: used at the end of the session, so no miss is left unasked. */
  takeAll(): T[] {
    const out = this.entries.map((e) => e.item);
    this.entries = [];
    return out;
  }
}
