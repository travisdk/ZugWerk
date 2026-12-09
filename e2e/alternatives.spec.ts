import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { chooseSide, continueAfterImport, playLearnLine, playMove, SAN_SQUARES } from './helpers';

// White plays 3.Bc4 or 3.Bb5 after 2...Nc6: both are in the repertoire, so both count as right in Drill.
const TWO_BISHOPS_PGN = `[Event "Two bishop moves"]
[Result "*"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 ( 3. Bb5 a6 4. Ba4 ) 3... Bc5 4. c3 *
`;

/** In Drill: play a move from the question on the board, then wait until the next question (or the summary) is shown. */
async function answerInDrill(page: Page, san: string) {
  const sq = SAN_SQUARES[san];
  if (!sq) throw new Error(`no squares for ${san}`);
  const before = await page.getByTestId('drill-prompt').getAttribute('data-expected');
  await playMove(page, 'drill-board', sq[0], sq[1]);
  await page.waitForFunction(
    (prev) => {
      if (document.querySelector('[data-testid="summary"]')) return true;
      const p = document.querySelector('[data-testid="drill-prompt"]');
      return !!p && (p.getAttribute('data-phase') !== 'ask' || p.getAttribute('data-expected') !== prev);
    },
    before,
    { timeout: 15_000 },
  );
  if (await page.getByTestId('summary').isVisible()) return;
  if ((await page.getByTestId('drill-prompt').getAttribute('data-phase')) === 'revealed') throw new Error(`${san} was not accepted`);
}

test('two repertoire moves in one position: both are right in Drill, and the line goes on', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-add').click();
  await page.getByTestId('add-input').fill(TWO_BISHOPS_PGN);
  await expect(page.getByTestId('add-preview')).toBeVisible();
  await chooseSide(page, 'white');
  await page.getByTestId('add-confirm').click();
  await continueAfterImport(page);

  // Learn both variations (two lines)
  await expect(page.getByTestId('learn-board')).toBeVisible();
  await playLearnLine(page);
  await expect(page.getByTestId('line-done')).toBeVisible();
  await page.getByTestId('learn-next').click();
  await playLearnLine(page);
  await expect(page.getByTestId('line-done')).toBeVisible();

  await page.getByTestId('nav-home').click();
  await page.getByTestId('train-now').click();

  // Drill: at the position after 2...Nc6 the badge says there are two moves; a right answer with the other one is accepted.
  // The Bb5 line goes on to 4.Ba4, so the note is still on the board while Black's a6 is played.
  let sawBadge = false;
  let sawOtherRight = false;
  const prompt = page.getByTestId('drill-prompt');
  for (let guard = 0; guard < 60; guard++) {
    if (await page.getByTestId('summary').isVisible()) break;
    if ((await prompt.getAttribute('data-phase')) !== 'ask') {
      await page.waitForTimeout(40);
      continue;
    }
    const expected = (await prompt.getAttribute('data-expected')) ?? '';
    if (!expected) {
      await page.waitForTimeout(40);
      continue;
    }
    if (expected === 'Bc4' || expected === 'Bb5') {
      await expect(page.getByTestId('repertoire-count')).toHaveText('You have 2 moves in your repertoire here');
      await page.screenshot({ path: 'docs/screenshots/37-drill-repertoire-count.png' });
      sawBadge = true;
      await answerInDrill(page, expected === 'Bc4' ? 'Bb5' : 'Bc4');
      // when the line ends here the summary replaces the question, so the note is only checked while it is shown
      const feedback = page.getByTestId('feedback');
      await expect(feedback).toContainText('also in your repertoire');
      await page.screenshot({ path: 'docs/screenshots/38-drill-also-in-repertoire.png' });
      sawOtherRight = true;
      continue;
    }
    await answerInDrill(page, expected);
  }
  expect(sawBadge).toBe(true);
  expect(sawOtherRight).toBe(true);
  await expect(page.getByTestId('summary')).toBeVisible({ timeout: 15_000 });
});

test('an import with two moves in one position asks which is the main move, and the answer is kept', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('nav-add').click();
  await page.getByTestId('add-input').fill(TWO_BISHOPS_PGN);
  await expect(page.getByTestId('add-preview')).toBeVisible();
  await chooseSide(page, 'white');
  await page.getByTestId('add-confirm').click();
  await continueAfterImport(page);
  await expect(page.getByTestId('learn-board')).toBeVisible();
  await playLearnLine(page);
  await page.getByTestId('learn-next').click();
  await playLearnLine(page);

  // the opening page asks about the position with two of the user's moves
  await page.getByTestId('nav-repertoire').click();
  await page.getByTestId('opening-card').first().locator('.card-main').click();
  const question = page.getByTestId('role-group').first();
  await expect(question).toHaveAttribute('data-asked', 'true');
  await expect(question).toContainText('You have 2 moves for white here: Bc4 and Bb5. Which is your main move?');
  await question.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'docs/screenshots/39-main-move-question.png' });

  // Bb5 is the main move; Bc4 is accepted but not trained
  await question.getByTestId('role-main').nth(1).check();
  await question.getByText('Accept it, but do not train it').click();
  await question.getByTestId('role-save').click();
  await expect(question).toHaveAttribute('data-asked', 'false');
  await expect(question.getByTestId('role-main').nth(1)).toBeChecked();
});
