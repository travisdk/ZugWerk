import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { layoutMoves, splitColumns } from '../core/moveRows';
import type { MoveRow } from '../core/moveRows';

/** Sizes in pixels, matching the stylesheet (rem at the usual 16 px root size). */
export const ROW_PX = 32;
export const COL_PX = 240;
export const GAP_PX = 12;
/** Padding and border of the list box, subtracted from the height it is given. */
const CHROME_PX = 18;

/**
 * The one move list of the app: move number, White's move and Black's move in rows. It fills down to the height of
 * the board, goes on in the next column group, and scrolls when the width does not allow another group. The move
 * marked with `data-current="true"` is kept in view.
 */
export function MoveList({ rows, height, label, testId, empty }: { rows: MoveRow<ReactNode>[]; height?: number; label: string; testId: string; empty?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const width = useElementWidth(box);
  const inner = height === undefined ? undefined : Math.max(ROW_PX, height - CHROME_PX);
  const layout = layoutMoves({ rows: rows.length, height: inner, width, rowPx: ROW_PX, colPx: COL_PX, gapPx: GAP_PX });
  const columns = splitColumns(rows, layout);

  // the latest move (or the one shown) stays in view when the list scrolls
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !layout.scrolls) return;
    const cur = el.querySelector<HTMLElement>('[data-current="true"]');
    if (!cur) return;
    const top = cur.offsetTop;
    const bottom = top + cur.offsetHeight;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight;
  });

  // one element for the whole list (empty or not), so the width is measured on the same element all the time
  return (
    <div
      ref={box}
      className={`movelist ${layout.scrolls ? 'scrolls' : ''} ${rows.length === 0 ? 'empty' : ''}`}
      style={inner === undefined ? undefined : { maxHeight: height }}
      data-testid={testId}
      data-columns={layout.columns}
      data-per-column={layout.perColumn}
      role="group"
      aria-label={label}
    >
      {rows.length === 0 ? (
        empty
      ) : (
        <div className="ml-cols">
          {columns.map((col, ci) => (
            <div className="ml-col" key={ci}>
              {col.map((r) => (
                <div className="ml-row" key={r.no}>
                  <span className="ml-no">{r.no}.</span>
                  <span className="ml-cell">{r.white ?? (r.black ? <span className="ml-empty" aria-hidden>…</span> : null)}</span>
                  <span className="ml-cell">{r.black}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** The height of the board the list sits next to (undefined until it is on the screen). */
export function useBoardHeight(ref: RefObject<HTMLElement | null>): number | undefined {
  const [h, setH] = useState<number>();
  const observed = useRef<{ el: HTMLElement; ro: ResizeObserver }>(undefined);
  useEffect(() => {
    const el = ref.current;
    if (!el || observed.current?.el === el) return;
    observed.current?.ro.disconnect();
    const measure = () => {
      const board = el.querySelector<HTMLElement>('.board');
      const v = board?.getBoundingClientRect().height ?? 0;
      setH(v > 0 ? v : undefined);
    };
    // Measure in the next frame so the state update is not made inside the observer callback.
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    ro.observe(el);
    measure();
    observed.current = { el, ro };
  });
  useEffect(() => () => observed.current?.ro.disconnect(), []);
  return h;
}

function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}
