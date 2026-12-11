export type Color = 'white' | 'black';

export interface CatalogOpening {
  /** Stable id: `${eco}|${name}` */
  id: string;
  eco: string;
  name: string;
  family: string;
  variant?: string;
  subvariant?: string;
  pgn: string;
  /** SAN moves of the opening line. */
  moves: string[];
  /** FEN of the final position. */
  fen: string;
  /** Position key (first four FEN fields) of the final position. */
  epd: string;
}

export interface FamilyInfo {
  name: string;
  /** Opening that is exactly the family (no variant), if the catalog has one. */
  root?: CatalogOpening;
  /** Variant name -> openings (the variant itself first, then its sub-variants). */
  variants: Map<string, CatalogOpening[]>;
  /** Number of catalog entries in the family. */
  size: number;
}

/** Where a move of a built repertoire comes from. */
export type MoveSource = 'study' | 'masters' | 'lichess' | 'user' | 'engine' | 'opening';

export interface MoveNodeData {
  /** Index in tree.nodes. Root is 0. */
  id: number;
  parent: number | null;
  ply: number;
  san: string;
  uci: string;
  /** FEN after this move. */
  fen: string;
  /** FEN before this move. */
  fenBefore: string;
  comment: string;
  /** Shapes (arrows/circles) from [%cal]/[%csl] on this move, for display. */
  shapes: Shape[];
  isUserMove: boolean;
  children: number[];
  /** Set on moves of repertoires the app built; absent on imported ones. */
  source?: MoveSource;
  /** Of the user's moves in one position exactly one is chosen; false = set aside, kept but not trained (default true). */
  main?: boolean;
  /** Trained: chosen, and not below a set-aside move (default true). */
  trained?: boolean;
  /** Kept for stored data; no question is asked any more (default true). */
  decided?: boolean;
}

export interface Shape {
  orig: string;
  dest?: string;
  color: 'green' | 'red' | 'yellow' | 'blue';
}

export interface OpeningTree {
  color: Color;
  startFen: string;
  nodes: MoveNodeData[];
}

export interface ChapterMeta {
  name: string;
  eco?: string;
  opening?: string;
  orientation?: Color;
  chapterId?: string;
  studyId?: string;
  annotator?: string;
  studyName?: string;
}
