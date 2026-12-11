/** Masters explorer answer for the position after 1. e4 (abbreviated, as Lichess returns it). */
export const MASTERS_E4_JSON = JSON.stringify({
  white: 431551,
  draws: 610338,
  black: 326236,
  moves: [{ uci: 'c7c5', san: 'c5', averageRating: 2396, white: 194269, draws: 273851, black: 159166, game: null }],
  topGames: [
    { uci: 'd7d6', id: 'zEaZZlau', winner: 'black', black: { name: 'Carlsen, M.', rating: 2839 }, white: { name: 'Nakamura, Hi', rating: 2816 }, year: 2025, month: '2025-10' },
    { uci: 'e7e5', id: 'bjSF8DMw', winner: null, black: { name: 'Carlsen, M.', rating: 2839 }, white: { name: 'Nakamura, Hi', rating: 2816 }, year: 2025, month: '2025-10' },
    { uci: 'c7c5', id: 'fdEBFvQj', winner: 'white', black: { name: 'Nakamura, Hi', rating: 2816 }, white: { name: 'Carlsen, M.', rating: 2839 }, year: 2025, month: '2025-10' },
  ],
  opening: { eco: 'B00', name: "King's Pawn Game" },
});

export const MASTER_GAME_PGN = `[Event "Clutch Chess: Champions"]
[Site "Saint Louis USA"]
[Date "2025.10.28"]
[White "Nakamura, Hi"]
[Black "Carlsen, M."]
[Result "0-1"]
[WhiteElo "2816"]
[BlackElo "2839"]
[ECO "B00"]
[Opening "Pirc Defense"]

1. e4 d6 2. d4 Nf6 3. Nc3 e5 0-1
`;

/** Two small games of a user's own file, one with a broken start that must be left out. */
export const OWN_PGN_FILE = `[Event "Club"]
[White "Hansen, Anna"]
[Black "Olsen, Bo"]
[Date "2018.03.02"]
[Result "1-0"]
[Opening "Italian Game"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 1-0

[Event "Club"]
[White "Petersen, Carl"]
[Black "Hansen, Anna"]
[Date "2021.11.20"]
[Result "0-1"]
[Opening "Sicilian Defense"]

1. e4 c5 2. Nf3 d6 0-1
`;
