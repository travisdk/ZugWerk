import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';

/** One explanatory text from Wikibooks' "Chess Opening Theory" (CC BY-SA 4.0), keyed by position. */
export interface WikiPosition {
  /** Position key: board, turn, castling, en passant (no move counters). */
  fen: string;
  /** The moves of the page's path, e.g. "1. e4 c6 2. d4". */
  path: string;
  /** Shortened, cleaned prose. */
  text: string;
  /** Page title on Wikibooks. */
  title: string;
  url: string;
  /** Revision of the page the text was taken from. */
  rev: number;
}

export const WIKIBOOKS_BOOK = 'Chess Opening Theory';
export const WIKIBOOKS_WIKI = 'https://en.wikibooks.org/wiki/';

/** FEN without the halfmove and fullmove counters. */
export function stripCounters(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

/** "Chess Opening Theory/1. e4/1...c6" -> its path segments, or undefined if it is not under the book. */
export function pathSegments(title: string): string[] | undefined {
  const parts = title.split('/').map((p) => p.trim());
  if (parts[0] !== WIKIBOOKS_BOOK || parts.length < 2) return undefined;
  return parts.slice(1);
}

/**
 * Play the moves a Wikibooks page title spells out ("…/1. e4/1...c6/2. d4") and return the position.
 * Returns undefined for pages that are not a move path (manual of style, contributors…), for
 * illegal moves, and for numbering that does not match the side to move.
 */
export function wikiPathToPosition(title: string): { fen: string; path: string; sans: string[] } | undefined {
  const segs = pathSegments(title);
  if (!segs) return undefined;
  const pos = Chess.default();
  const sans: string[] = [];
  for (let i = 0; i < segs.length; i++) {
    const m = /^(\d+)(\.{1,3})\s*(.+)$/.exec(segs[i]!);
    if (!m) return undefined;
    const number = Number(m[1]);
    const white = i % 2 === 0;
    if (number !== Math.floor(i / 2) + 1) return undefined;
    if ((m[2] === '.') !== white) return undefined;
    const san = m[3]!.replace(/[!?]+$/, '').replace(/\s+/g, '');
    const move = parseSan(pos, san);
    if (!move) return undefined;
    sans.push(makeSan(pos, move));
    pos.play(move);
  }
  const path = sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(' ');
  return { fen: stripCounters(makeFen(pos.toSetup())), path, sans };
}

export function wikiUrl(title: string): string {
  return WIKIBOOKS_WIKI + encodeURI(title.replace(/ /g, '_')).replace(/\?/g, '%3F');
}

export type WikiIndex = Map<string, WikiPosition>;

export function buildWikiIndex(positions: readonly WikiPosition[]): WikiIndex {
  const out: WikiIndex = new Map();
  for (const p of positions) out.set(stripCounters(p.fen), p);
  return out;
}

/** Look up by position, so a transposition finds the text as well. Accepts a full FEN or a position key. */
export function lookupWiki(index: WikiIndex, fen: string): WikiPosition | undefined {
  return index.get(stripCounters(fen));
}
