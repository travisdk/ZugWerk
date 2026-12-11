import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { chooseSide, continueAfterImport, mockNetwork } from './helpers';
import { OWN_PGN_FILE } from '../tests/fixtures/masters';

test.beforeEach(async ({ page }) => {
  await mockNetwork(page);
});

const pgnFile = (name: string, text: string) => ({ name, mimeType: 'application/x-chess-pgn', buffer: Buffer.from(text) });
const manyGames = (n: number) =>
  Array.from({ length: n }, (_, i) => `[Event "E${i}"]\n[White "Player ${i}"]\n[Black "Other"]\n[Date "2020.01.01"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0\n`).join('\n');

test('Import: "Games for my game collection", a small file, "See the games" and the games in the tab', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-add').click();
  // the repertoire import is what is shown first, as before
  await expect(page.getByTestId('add-input')).toBeVisible();
  await page.getByTestId('add-kind-collection').click();
  await expect(page.getByTestId('add-input')).toHaveCount(0);

  await page.getByTestId('library-file').setInputFiles(pgnFile('club.pgn', OWN_PGN_FILE));
  await expect(page.getByTestId('library-message')).toContainText('2 games were imported');
  await page.getByTestId('library-see').click();

  await expect(page.getByTestId('games-tab-collection')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('library-imports')).toContainText('club');
  await page.getByTestId('library-player').fill('Hansen');
  await page.getByTestId('library-search-go').click();
  await expect(page.getByTestId('library-game')).toHaveCount(2);

  // only the chosen tab is shown, and the last one chosen is remembered
  await expect(page.getByTestId('game-list')).toHaveCount(0);
  await page.getByTestId('nav-home').click();
  await page.getByTestId('nav-games').click();
  await expect(page.getByTestId('games-tab-collection')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('games-tab-starred').click();
  await expect(page.getByTestId('starred-empty')).toBeVisible();
  await expect(page.getByTestId('library')).toHaveCount(0);
  await page.getByTestId('nav-home').click();
  await page.getByTestId('nav-games').click();
  await expect(page.getByTestId('games-tab-starred')).toHaveAttribute('aria-selected', 'true');
});

test('a PGN with more than 50 games under "Lines for my repertoire" is offered to the game collection', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-add').click();
  await page.getByTestId('add-file').setInputFiles(pgnFile('many.pgn', manyGames(51)));
  await expect(page.getByTestId('add-collection-hint')).toContainText('more than 50 games');
  await expect(page.getByTestId('add-preview')).toHaveCount(0);

  await page.getByTestId('add-to-collection').click();
  await expect(page.getByTestId('library-message')).toContainText('51 games were imported');
  await page.getByTestId('library-see').click();
  await expect(page.getByTestId('library-imports')).toContainText('many');
});

test('the user can still carry on with the repertoire import for a big PGN', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-add').click();
  await page.getByTestId('add-file').setInputFiles(pgnFile('many.pgn', manyGames(51)));
  await page.getByTestId('add-keep-repertoire').click();
  await expect(page.getByTestId('add-preview')).toBeVisible();
  await expect(page.getByTestId('add-collection-hint')).toHaveCount(0);
});

test('a PGN file of 5 MB or more is imported into the game collection and ends with the result message', async ({ page }) => {
  test.setTimeout(180_000);
  const names = ['Carlsen, M.', 'Nakamura, Hi', 'Æbleskiver, Östen', 'Caruana, F.'];
  const game = (i: number) =>
    `[Event "Test ${i}"]\n[Site "?"]\n[Date "2020.01.01"]\n[White "${names[i % 4]}"]\n[Black "${names[(i + 1) % 4]}"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 1-0\n\n`;
  const per = game(0).length;
  const n = Math.ceil((5 * 1024 * 1024) / per) + 10;
  const text = Array.from({ length: n }, (_, i) => game(i)).join('');
  expect(Buffer.byteLength(text)).toBeGreaterThanOrEqual(5 * 1024 * 1024);

  await page.goto('/');
  await page.getByTestId('nav-add').click();
  await page.getByTestId('add-kind-collection').click();
  await page.getByTestId('library-file').setInputFiles(pgnFile('big.pgn', text));
  await expect(page.getByTestId('library-progress')).toBeVisible();
  await expect(page.getByTestId('library-message')).toContainText(`${n} games were imported`, { timeout: 170_000 });
});

test('a packed file in a browser that cannot unpack it gets a friendly message, not silence', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { DecompressionStream?: unknown }).DecompressionStream = undefined;
  });
  await page.goto('/');
  await page.getByTestId('nav-add').click();
  await page.getByTestId('add-kind-collection').click();
  await page.getByTestId('library-file').setInputFiles({ name: 'games.pgn.gz', mimeType: 'application/gzip', buffer: gzipSync(Buffer.from(OWN_PGN_FILE)) });
  await expect(page.getByTestId('library-message')).toContainText('This file is packed');

  // the same under "Lines for my repertoire"
  await page.getByTestId('add-kind-repertoire').click();
  await page.getByTestId('add-file').setInputFiles({ name: 'games.pgn.gz', mimeType: 'application/gzip', buffer: gzipSync(Buffer.from(OWN_PGN_FILE)) });
  await expect(page.getByTestId('add-file-error')).toContainText('This file is packed');
});

test('a small PGN file chosen under "Lines for my repertoire" is read, shown, and imported as lines', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-add').click();
  await page.getByTestId('add-file').setInputFiles(pgnFile('lines.pgn', '[Event "Lines"]\n[Result "*"]\n\n1. d4 e5 *\n'));
  await expect(page.getByTestId('add-preview')).toBeVisible();
  await expect(page.getByTestId('add-input')).toHaveValue(/1\. d4 e5/);
  await chooseSide(page, 'white');
  await page.getByTestId('add-confirm').click();
  await continueAfterImport(page);
  await expect(page.getByTestId('learn-board')).toBeVisible();
});
