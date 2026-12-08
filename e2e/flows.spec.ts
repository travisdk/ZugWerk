import { expect, test } from '@playwright/test';
import { SIMPLE_WHITE_PGN } from '../tests/fixtures/pgn';
import { SAN_SQUARES, mockNetwork, playMove } from './helpers';

test.beforeEach(async ({ page }) => {
  await mockNetwork(page);
});

test('search finds Caro-Kann from a partial word and a typo', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('search').fill('caro');
  await expect(page.getByTestId('search-results').locator('button').first()).toContainText('Caro-Kann Defense');
  await page.getByTestId('search').fill('sicilan');
  await expect(page.getByTestId('search-results').locator('button').first()).toContainText('Sicilian Defense');
});

test('family page shows variations and "you are in"; variant page offers Lichess search', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('featured').getByText('Caro-Kann Defense', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Caro-Kann Defense' })).toBeVisible();
  await expect(page.getByTestId('you-are-in')).toContainText('Caro-Kann Defense');
  await expect(page.getByTestId('variants').locator('.card').first()).toBeVisible();
  await page.getByTestId('variants').getByText('Advance Variation', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Caro-Kann Defense: Advance Variation' })).toBeVisible();
  await expect(page.getByTestId('you-are-in')).toContainText('Advance Variation');
  await expect(page.getByTestId('find-more')).toBeVisible();
  // explorer needs a token on current Lichess: shown as a quiet hint, not an error
  await expect(page.getByTestId('explorer-hint')).toBeVisible();
});

test('explorer statistics appear when available', async ({ page }) => {
  const mocks = { explorer: 'ok' as const, requests: [] as string[] };
  await page.unrouteAll();
  await mockNetwork(page, mocks);
  await page.goto('/');
  await page.getByTestId('featured').getByText('Caro-Kann Defense', { exact: true }).click();
  await expect(page.getByTestId('explorer')).toContainText('e5');
  expect(mocks.requests.some((u) => u.includes('explorer.lichess.ovh/lichess?'))).toBe(true);
});

test('background index offers study chapters on the variant page and Learn this works', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('search').fill('caro kann advance');
  await page.getByTestId('search-results').getByText('Caro-Kann Defense: Advance Variation', { exact: true }).first().click();
  const chapters = page.getByTestId('chapters');
  await expect(chapters).toContainText('Advance', { timeout: 20_000 });
  await expect(chapters).toContainText('Shreksify');
  await expect(chapters.getByRole('link', { name: 'View on Lichess' }).first()).toBeVisible();
  await chapters.getByTestId('learn-this').first().click();
  await expect(page.getByTestId('learn-board')).toBeVisible();
  await expect(page.getByTestId('comment')).toBeVisible();
});

test('add a pasted PGN, learn it, then drill it with a right and a wrong answer', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-add').click();
  await page.getByTestId('add-input').fill(SIMPLE_WHITE_PGN);
  await expect(page.getByTestId('add-preview')).toBeVisible();
  await page.getByTestId('add-confirm').click();

  // Learn: step through each line; comments are shown; cards appear at the end of a line
  await expect(page.getByTestId('learn-board')).toBeVisible();
  await expect(page.getByTestId('you-are-in')).toContainText('Beyond');
  let sawComment = false;
  for (let line = 0; line < 2; line++) {
    for (let i = 0; i < 20 && !(await page.getByTestId('line-done').isVisible()); i++) {
      await page.keyboard.press('ArrowRight');
      if ((await page.getByTestId('comment').textContent())?.includes('Develops and eyes f7.')) sawComment = true;
    }
    await expect(page.getByTestId('line-done')).toBeVisible();
    await expect(page.getByTestId('you-are-in')).toContainText('Italian Game');
    if (line === 0) await page.keyboard.press('ArrowRight'); // next line
  }
  expect(sawComment).toBe(true);
  await expect(page.getByTestId('start-drill')).toBeVisible();

  // Home shows what is due
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('today-count')).toHaveText('7');
  await page.getByTestId('train-now').click();

  // Drill: first question is 1.e4 – answer wrong, get the arrow, play it for me, then answer the rest correctly.
  const board = 'drill-board';
  await expect(page.getByTestId('drill-prompt')).toHaveAttribute('data-phase', 'ask');
  await playMove(page, board, 'a2', 'a3');
  await expect(page.getByTestId('feedback')).toContainText('e4');
  await expect(page.getByTestId('drill-prompt')).toHaveAttribute('data-phase', 'revealed');
  await page.keyboard.press('Enter'); // "play it for me"

  const sequence = ['Nf3', 'Bc4', 'c3', 'd4', 'Ng5', 'exd5'];
  for (const [i, san] of sequence.entries()) {
    await expect(page.getByTestId('drill-progress')).toHaveText(`${i + 1} of 7`, { timeout: 15_000 });
    await expect(page.getByTestId('drill-prompt')).toHaveAttribute('data-phase', 'ask', { timeout: 15_000 });
    const [from, to] = SAN_SQUARES[san]!;
    await playMove(page, board, from, to);
  }
  await expect(page.getByTestId('summary')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('summary')).toContainText('6 of 7');
  await page.getByTestId('summary-done').click();
  // nothing left today
  await expect(page.getByTestId('train-now')).toBeDisabled();
  await expect(page.getByTestId('today-count')).toHaveText('0');
});

test('importing a Lichess chapter link offers to follow its author', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-add').click();
  await page.getByTestId('add-input').fill('https://lichess.org/study/AAAAAAAA/BBBBBBBB');
  await expect(page.getByTestId('add-preview')).toContainText('Advance');
  await expect(page.getByTestId('add-preview')).toContainText('testauthor');
  await expect(page.getByRole('button', { name: 'Black', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('add-confirm').click();
  await expect(page.getByTestId('follow-ask')).toContainText('testauthor');
  await page.getByTestId('follow-yes').click();
  await expect(page.getByTestId('learn-board')).toBeVisible();
  await page.getByTestId('nav-settings').click();
  await expect(page.getByTestId('authors')).toContainText('testauthor');
});

test('unreadable input and failing links show friendly errors', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-add').click();
  await page.getByTestId('add-input').fill('https://lichess.org/study/ZZZZZZZZ');
  await expect(page.getByTestId('add-error')).toBeVisible();
  await page.getByTestId('add-input').fill('hello there');
  await expect(page.getByTestId('add-preview')).toHaveCount(0);
});

test('settings: switch language to Danish', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('language').selectOption('da');
  await page.getByTestId('nav-home').click();
  await expect(page.getByRole('heading', { name: 'Hvad vil du lære i dag?' })).toBeVisible();
});

test('problem children list and review in Learn', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-add').click();
  await page.getByTestId('add-input').fill(SIMPLE_WHITE_PGN);
  await page.getByTestId('add-confirm').click();
  await expect(page.getByTestId('learn-board')).toBeVisible();
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('line-done')).toBeVisible();
  await page.getByTestId('nav-home').click();
  await page.evaluate(async () => {
    const z = (window as unknown as { __zugwerk: { repos: { db: { execute(sql: string): Promise<unknown> } }; bump(): void } }).__zugwerk;
    await z.repos.db.execute('UPDATE review_card SET fails = 4 WHERE node_idx = 1');
    z.bump();
  });
  await expect(page.getByRole('button', { name: '1 problem moves' })).toBeVisible();
  await page.getByTestId('nav-problems').click();
  await expect(page.getByTestId('problems')).toContainText('e4');
  await page.getByTestId('problem-learn').click();
  await expect(page.getByTestId('learn-board')).toBeVisible();
});
