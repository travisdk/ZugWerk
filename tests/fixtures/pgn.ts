/** Small hand-written fixtures; no third-party content. */
export const CARO_STUDY_PGN = `[Event "Mini Caro-Kann: Advance"]
[White "?"]
[Black "?"]
[Result "*"]
[Variant "Standard"]
[ECO "B12"]
[Opening "Caro-Kann Defense: Advance Variation"]
[StudyName "Mini Caro-Kann"]
[ChapterName "Advance"]
[ChapterURL "https://lichess.org/study/AAAAAAAA/BBBBBBBB"]
[Annotator "https://lichess.org/@/testauthor"]
[Orientation "black"]

{ Intro to the Advance. [%cal Gc6c5] } 1. e4 c6 { The Caro-Kann. Prepares ...d5 with a solid pawn. } 2. d4 d5 { Strikes at the centre. } 3. e5 { White gains space. } ( 3. exd5 cxd5 { Exchange. } ) 3... Bf5 { Develop the bishop before ...e6. [%csl Gf5] } 4. Nf3 e6 { Solid. } ( 4... c5 5. dxc5 ) 5. Be2 *

[Event "Mini Caro-Kann: Exchange"]
[Result "*"]
[ChapterName "Exchange"]
[ChapterURL "https://lichess.org/study/AAAAAAAA/CCCCCCCC"]
[Orientation "black"]

1. e4 c6 2. d4 d5 3. exd5 cxd5 4. c4 Nf6 { Challenge the centre. } *

[Event "No tags: Italian"]
[Result "*"]
[ChapterName "Untagged"]
[Orientation "white"]

1. e4 e5 { Open game. } 2. Nf3 Nc6 3. Bc4 Bc5 { Giuoco Piano } 4. c3 Nf6 5. d4 *
`;

export const SIMPLE_WHITE_PGN = `[Event "Italian"]
[Result "*"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 { Develops and eyes f7. } 3... Bc5 ( 3... Nf6 4. Ng5 d5 5. exd5 ) 4. c3 Nf6 5. d4 exd4 *
`;

export const CUSTOM_START_PGN = `[Event "From position"]
[Variant "From Position"]
[FEN "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"]
[SetUp "1"]

1... c6 2. d4 d5 *
`;

export const CRAZYHOUSE_PGN = `[Event "x"]
[Variant "Crazyhouse"]

1. e4 e5 *
`;

export const BROKEN_BRANCH_PGN = `[Event "Broken"]

1. e4 e5 2. Nf3 ( 2. Qh5 Nc6 3. Bc4 Qxf7?? ) ( 2. Bxx9 ) 2... Nc6 *
`;
