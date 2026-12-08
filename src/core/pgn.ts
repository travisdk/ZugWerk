import { parsePgn, parseComment, startingPosition } from 'chessops/pgn';
import type { Game, PgnNodeData, Node } from 'chessops/pgn';
import { parseSan } from 'chessops/san';
import { makeFen } from 'chessops/fen';
import { makeSquare, makeUci } from 'chessops/util';
import type { Position } from 'chessops/chess';
import type { ChapterMeta, Color, MoveNodeData, OpeningTree, Shape } from './types';

export interface ParsedChapter {
  meta: ChapterMeta;
  game: Game<PgnNodeData>;
  /** Raw PGN text of just this game. */
  pgn: string;
  /** False for variants other than standard chess; these can't be trained. */
  supported: boolean;
}

/** Split concatenated PGN into games, preserving each game's text. */
export function splitPgnGames(text: string): string[] {
  const games: string[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let cur: string[] = [];
  let inMoves = false;
  for (const line of lines) {
    const isHeader = /^\[\w+\s+".*"\]\s*$/.test(line);
    if (isHeader && inMoves) {
      games.push(cur.join('\n').trim());
      cur = [];
      inMoves = false;
    }
    if (!isHeader && line.trim() !== '') inMoves = true;
    cur.push(line);
  }
  const last = cur.join('\n').trim();
  if (last) games.push(last);
  return games.filter((g) => g.length > 0);
}

function metaFrom(headers: Map<string, string>): ChapterMeta {
  const orientation = headers.get('Orientation')?.toLowerCase();
  const url = headers.get('ChapterURL') ?? headers.get('Site') ?? '';
  const m = url.match(/study\/([A-Za-z0-9]{8})\/([A-Za-z0-9]{8})/);
  const annotator = headers.get('Annotator')?.match(/@\/([A-Za-z0-9_-]+)/)?.[1];
  const name = headers.get('ChapterName') ?? headers.get('Event') ?? 'Untitled';
  return {
    name,
    eco: headers.get('ECO') && headers.get('ECO') !== '?' ? headers.get('ECO') : undefined,
    opening: headers.get('Opening') && headers.get('Opening') !== '?' ? headers.get('Opening') : undefined,
    orientation: orientation === 'black' ? 'black' : orientation === 'white' ? 'white' : undefined,
    studyId: m?.[1],
    chapterId: m?.[2],
    annotator,
    studyName: headers.get('StudyName') || undefined,
  };
}

/** Parse PGN text (one or many games, with variations and comments) into chapters. */
export function parseChapters(text: string): ParsedChapter[] {
  const out: ParsedChapter[] = [];
  for (const chunk of splitPgnGames(text)) {
    let games: Game<PgnNodeData>[];
    try {
      games = parsePgn(chunk);
    } catch {
      continue;
    }
    const game = games[0];
    if (!game) continue;
    const variant = (game.headers.get('Variant') ?? 'Standard').toLowerCase();
    const supported = variant === 'standard' || variant === 'chess' || variant === 'from position';
    out.push({ meta: metaFrom(game.headers), game, pgn: chunk, supported });
  }
  return out;
}

function commentOf(parts: string[] | undefined): { text: string; shapes: Shape[] } {
  const texts: string[] = [];
  const shapes: Shape[] = [];
  for (const raw of parts ?? []) {
    const c = parseComment(raw);
    if (c.text.trim()) texts.push(c.text.trim());
    for (const s of c.shapes) {
      shapes.push({
        orig: makeSquare(s.from),
        dest: s.from === s.to ? undefined : makeSquare(s.to),
        color: s.color,
      });
    }
  }
  return { text: texts.join('\n\n'), shapes };
}

/** Build the move tree (main line first, then variations) from a parsed game. */
export function buildTree(game: Game<PgnNodeData>, color: Color): OpeningTree | undefined {
  const start = startingPosition(game.headers);
  if (start.isErr) return undefined;
  const startPos = start.value;
  const startFen = makeFen(startPos.toSetup());
  const rootComment = commentOf(game.comments);
  const nodes: MoveNodeData[] = [
    {
      id: 0,
      parent: null,
      ply: 0,
      san: '',
      uci: '',
      fen: startFen,
      fenBefore: startFen,
      comment: rootComment.text,
      shapes: rootComment.shapes,
      isUserMove: false,
      children: [],
    },
  ];

  const visit = (node: Node<PgnNodeData>, pos: Position, parentId: number) => {
    for (const child of node.children) {
      const move = parseSan(pos, child.data.san);
      if (!move) continue; // broken branch: drop it, keep the rest
      const mover = pos.turn;
      const fenBefore = makeFen(pos.toSetup());
      const next = pos.clone();
      const uci = makeUci(move);
      next.play(move);
      const before = commentOf(child.data.startingComments);
      const after = commentOf(child.data.comments);
      const id = nodes.length;
      nodes.push({
        id,
        parent: parentId,
        ply: nodes[parentId]!.ply + 1,
        san: child.data.san.replace(/[?!]+$/, ''),
        uci,
        fen: makeFen(next.toSetup()),
        fenBefore,
        comment: [before.text, after.text].filter(Boolean).join('\n\n'),
        shapes: [...before.shapes, ...after.shapes],
        isUserMove: mover === color,
        children: [],
      });
      nodes[parentId]!.children.push(id);
      visit(child, next, id);
    }
  };
  visit(game.moves, startPos, 0);
  return { color, startFen, nodes };
}

/** Parse a single PGN text straight to a tree (first game). */
export function treeFromPgn(text: string, color: Color): OpeningTree | undefined {
  const ch = parseChapters(text)[0];
  return ch ? buildTree(ch.game, color) : undefined;
}

/** Merge several trees (same colour, same start) into one by following equal SAN moves. */
export function mergeTrees(trees: OpeningTree[]): OpeningTree | undefined {
  const first = trees[0];
  if (!first) return undefined;
  const nodes: MoveNodeData[] = [{ ...structuredClone(first.nodes[0]!), children: [] }];
  const addFrom = (tree: OpeningTree, srcId: number, dstId: number) => {
    for (const cid of tree.nodes[srcId]!.children) {
      const c = tree.nodes[cid]!;
      let target = nodes[dstId]!.children.map((i) => nodes[i]!).find((n) => n.san === c.san);
      if (!target) {
        target = { ...structuredClone(c), id: nodes.length, parent: dstId, children: [] };
        nodes.push(target);
        nodes[dstId]!.children.push(target.id);
      } else if (!target.comment && c.comment) {
        target.comment = c.comment;
        target.shapes = c.shapes;
      }
      addFrom(tree, cid, target.id);
    }
  };
  addFrom(first, 0, 0);
  for (const t of trees.slice(1)) {
    if (t.color !== first.color || t.startFen !== first.startFen) continue;
    if (!nodes[0]!.comment && t.nodes[0]!.comment) nodes[0]!.comment = t.nodes[0]!.comment;
    addFrom(t, 0, 0);
  }
  return { color: first.color, startFen: first.startFen, nodes };
}
