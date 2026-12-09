# Calibration of the play levels

Made with `pnpm calibrate` (the real Stockfish 19 lite, WebAssembly, in Node). Every level played 8 games against the next level
and against the level two steps up; colours alternate, the first two moves are drawn from a short list of sound openings, and a game
that is not over after 140 plies is decided by a full-strength look (a lead of 2 pawns or more wins, otherwise a draw).
The run took 247 seconds.

| Lower level | Higher level | Games | Higher wins | Draws | Lower wins | Score of the higher level |
|---|---|---|---|---|---|---|
| 400 | 600 | 8 | 6 | 0 | 2 | 75 % |
| 400 | 800 | 8 | 6 | 0 | 2 | 75 % |
| 600 | 800 | 8 | 3 | 1 | 4 | 44 % |
| 600 | 1000 | 8 | 7 | 1 | 0 | 94 % |
| 800 | 1000 | 8 | 7 | 0 | 1 | 88 % |
| 800 | 1200 | 8 | 8 | 0 | 0 | 100 % |
| 1000 | 1200 | 8 | 6 | 1 | 1 | 81 % |
| 1000 | 1400 | 8 | 7 | 1 | 0 | 94 % |
| 1200 | 1400 | 8 | 3 | 3 | 2 | 56 % |
| 1200 | 1600 | 8 | 8 | 0 | 0 | 100 % |
| 1400 | 1600 | 8 | 5 | 1 | 2 | 69 % |
| 1400 | 1800 | 8 | 8 | 0 | 0 | 100 % |
| 1600 | 1800 | 8 | 3 | 4 | 1 | 63 % |
| 1600 | 2000 | 8 | 8 | 0 | 0 | 100 % |
| 1800 | 2000 | 8 | 5 | 2 | 1 | 75 % |
| 1800 | 2200 | 8 | 6 | 2 | 0 | 88 % |
| 2000 | 2200 | 8 | 1 | 6 | 1 | 50 % |
| 2000 | 2500 | 8 | 1 | 7 | 0 | 56 % |
| 2200 | 2500 | 8 | 1 | 7 | 0 | 56 % |
| 2200 | 3000 | 8 | 2 | 4 | 2 | 50 % |
| 2500 | 3000 | 8 | 0 | 8 | 0 | 50 % |

Across all pairs the higher level won 101 games and lost 19 of 168.

Score of each level against all the levels it met (the share of the points):

| Level | Score |
|---|---|
| 400 | 25 % |
| 600 | 46 % |
| 800 | 33 % |
| 1000 | 52 % |
| 1200 | 56 % |
| 1400 | 45 % |
| 1600 | 52 % |
| 1800 | 50 % |
| 2000 | 67 % |
| 2200 | 58 % |
| 2500 | 54 % |
| 3000 | 50 % |

## Reading the result

- Up to about 2000 a higher level clearly wins over a lower one (usually 75–100 % of the points; two steps up is almost always a win).
- 600 against 800 came out 44 % for the higher level: with 8 games that is within chance, but the two lowest steps are the closest together.
- From 2000 up the games are mostly drawn: the engine's own limiter (`UCI_Elo`) plays very accurately there and the games are cut at 140 plies, so the difference between 2200, 2500 and 3000 is small in these short games. These levels are meant as "strong opponent", not as separate rungs.
- The second table is a share of points against the levels each one happened to meet (not the same opponents for everyone), so it is not a ranking; use the pair table.
