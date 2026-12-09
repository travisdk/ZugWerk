/**
 * The move list is shown as rows: move number, White's move, Black's move. These functions only decide the
 * arrangement; the screen (src/ui/MoveList.tsx) draws it.
 */

export interface MoveRow<T> {
  /** Full-move number of the row (1, 2, ...). */
  no: number;
  /** White's cell; null when the row starts with Black's move (an empty cell is shown). */
  white: T | null;
  /** Black's cell; null when the game stops after White's move. */
  black: T | null;
}

/**
 * Pair the moves into rows. `startFen` says who moves first and what the move number is, so a game that
 * starts with Black's move gets a row whose White cell is empty.
 */
export function pairMoves<T>(items: readonly T[], startFen: string): MoveRow<T>[] {
  const fields = startFen.split(' ');
  const blackFirst = fields[1] === 'b';
  const firstNo = Number(fields[5] ?? 1) || 1;
  const rows: MoveRow<T>[] = [];
  items.forEach((item, i) => {
    // index of the half-move in the game, counted from the start position
    const half = i + (blackFirst ? 1 : 0);
    const no = firstNo + Math.floor(half / 2);
    const isWhite = half % 2 === 0;
    if (isWhite) rows.push({ no, white: item, black: null });
    else if (rows.length && rows[rows.length - 1]!.black === null && rows[rows.length - 1]!.no === no) rows[rows.length - 1]!.black = item;
    else rows.push({ no, white: null, black: item });
  });
  return rows;
}

export interface MoveLayoutInput {
  rows: number;
  /** Height the list may use (the height of the board); undefined when it is not known yet. */
  height?: number;
  /** Width the list has. */
  width: number;
  /** Height of one row, px. */
  rowPx: number;
  /** Width of one column group (number, White, Black), px. */
  colPx: number;
  /** Space between column groups, px. */
  gapPx: number;
}

export interface MoveLayout {
  /** How many rows each column holds (the last column may hold fewer). */
  perColumn: number;
  /** Number of column groups. */
  columns: number;
  /** True when the rows do not fit even in the widest arrangement: the list then scrolls up and down. */
  scrolls: boolean;
}

/**
 * How the rows fill the space: down the height first, then into the next column group, as many as the width
 * allows. When they do not all fit, the list scrolls instead.
 */
export function layoutMoves(i: MoveLayoutInput): MoveLayout {
  if (i.rows <= 0) return { perColumn: 0, columns: 1, scrolls: false };
  const fitRows = i.height === undefined ? Infinity : Math.max(1, Math.floor(i.height / i.rowPx));
  const fitCols = Math.max(1, Math.floor((i.width + i.gapPx) / (i.colPx + i.gapPx)));
  const needCols = Number.isFinite(fitRows) ? Math.ceil(i.rows / fitRows) : 1;
  if (needCols <= fitCols) {
    const perColumn = Number.isFinite(fitRows) ? Math.min(fitRows, i.rows) : i.rows;
    return { perColumn, columns: Math.ceil(i.rows / perColumn), scrolls: false };
  }
  // too many for the width: the columns are as full as they can be and the list scrolls
  return { perColumn: Math.ceil(i.rows / fitCols), columns: fitCols, scrolls: true };
}

/** Cut the rows into the column groups of a layout. */
export function splitColumns<T>(rows: readonly T[], layout: MoveLayout): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += Math.max(1, layout.perColumn)) out.push(rows.slice(i, i + Math.max(1, layout.perColumn)));
  return out.length ? out : [];
}
