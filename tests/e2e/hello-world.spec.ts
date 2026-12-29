import { expect, test } from '@playwright/test';

test.describe('Hello World blank-canvas starter & deterministic engine', () => {
  test('updates engine state, runs sample minigame, and persists across reload', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(page.getByTestId('hello-greeting')).toHaveText('Hello, World!');
    await expect(page.getByTestId('stat-counter')).toHaveText('0');

    await page.getByTestId('btn-increment').click();
    await page.getByTestId('btn-increment').click();
    await expect(page.getByTestId('stat-counter')).toHaveText('2');

    await page.getByTestId('btn-roll').click();
    const firstRoll = await page.getByTestId('stat-roll').textContent();
    expect(Number(firstRoll)).toBeGreaterThanOrEqual(1);
    expect(Number(firstRoll)).toBeLessThanOrEqual(100);

    await page.reload();
    await expect(page.getByTestId('stat-counter')).toHaveText('2');
    await expect(page.getByTestId('stat-roll')).toHaveText(firstRoll ?? '');

    await page.getByTestId('btn-launch-minigame').click();
    await expect(page.getByRole('heading', { name: 'Tap Counter' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('hello-greeting')).toBeVisible();
  });
});
