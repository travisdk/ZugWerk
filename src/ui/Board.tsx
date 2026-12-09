import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import type { DrawShape } from 'chessground/draw';
import { useLayoutEffect, useRef } from 'react';
import { destsOf, turnOf } from '../core/chessutil';
import type { Shape } from '../core/types';

export interface BoardProps {
  fen: string;
  orientation: 'white' | 'black';
  /** [from, to] of the last move, highlighted. */
  lastMove?: [string, string];
  shapes?: Shape[];
  /** Arrow drawn on top (e.g. the correct move). */
  arrow?: { orig: string; dest: string; color?: 'green' | 'red' | 'yellow' | 'blue' };
  /** When set, the user can move this colour's pieces; called with the board squares. */
  interactive?: { color: 'white' | 'black' | 'both'; onMove: (orig: string, dest: string) => void } | null;
  animate?: boolean;
  className?: string;
  /** Static preview, no interaction and no coordinates. */
  mini?: boolean;
  testId?: string;
  /** Change to force the board back to `fen` (e.g. after a rejected move). */
  nonce?: number;
  /** Mark the king of the side to move when it is in check. */
  check?: boolean;
}

const BRUSH: Record<string, string> = { green: 'green', red: 'red', yellow: 'yellow', blue: 'blue' };

/** Thin React wrapper around chessground. */
export function Board({ fen, orientation, lastMove, shapes, arrow, interactive, animate = true, className, mini, testId, nonce, check }: BoardProps) {
  const host = useRef<HTMLDivElement>(null);
  const cg = useRef<Api | null>(null);
  const lastNonce = useRef(nonce);
  const onMove = useRef(interactive?.onMove);
  onMove.current = interactive?.onMove;

  // Layout effect, declared before the one that applies the props: the board exists when the first props are applied
  // (as an effect it would be created after them, and a board whose props never change would stay unconfigured).
  useLayoutEffect(() => {
    if (!host.current) return;
    const api = Chessground(host.current, {
      fen,
      orientation,
      coordinates: !mini,
      viewOnly: !!mini,
      animation: { enabled: animate && !mini, duration: 160 },
      highlight: { lastMove: true, check: true },
      draggable: { enabled: !mini },
      selectable: { enabled: !mini },
      premovable: { enabled: false },
      movable: {
        free: false,
        showDests: true,
        events: { after: (o: Key, d: Key) => onMove.current?.(o, d) },
      },
      drawable: { enabled: false, visible: true },
    });
    cg.current = api;
    // Redraw after the layout has settled: redrawing inside the observer callback can trigger
    // "ResizeObserver loop completed with undelivered notifications".
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => api.redrawAll());
    });
    ro.observe(host.current);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      api.destroy();
      cg.current = null;
    };
    // The board is created once per mount; later changes go through api.set below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Layout effect: the board is up to date in the same commit that shows the new question, so a fast click never meets a stale board.
  useLayoutEffect(() => {
    const api = cg.current;
    if (!api) return;
    const auto: DrawShape[] = (shapes ?? []).map((s) => ({
      orig: s.orig as Key,
      dest: s.dest as Key | undefined,
      brush: BRUSH[s.color],
    }));
    if (arrow) auto.push({ orig: arrow.orig as Key, dest: arrow.dest as Key, brush: BRUSH[arrow.color ?? 'green'] });
    let dests: Map<Key, Key[]> | undefined;
    if (interactive) {
      try {
        dests = destsOf(fen) as Map<Key, Key[]>;
      } catch {
        dests = undefined;
      }
    }
    api.set({
      fen,
      orientation,
      turnColor: turnOf(fen),
      lastMove: lastMove as Key[] | undefined,
      check: check ? true : undefined,
      viewOnly: !!mini,
      movable: {
        color: interactive?.color,
        dests: dests ?? new Map(),
      },
      drawable: { autoShapes: auto },
    });
    // After a rejected move the piece snaps back; forget the selection so the next click starts fresh.
    if (nonce !== lastNonce.current) {
      lastNonce.current = nonce;
      api.cancelMove();
      api.selectSquare(null);
    }
  }, [fen, orientation, lastMove, shapes, arrow, interactive, mini, nonce, check]);

  return <div ref={host} className={`board ${className ?? ''}`} data-testid={testId} data-fen={fen} />;
}
