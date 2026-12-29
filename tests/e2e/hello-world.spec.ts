import { expect, test } from '@playwright/test';

test.describe('Tiny Strategy Game tactical skirmish & preserved starter flows', () => {
  test('renders integer-scaled canvas, runs combat & turns, and preserves Diagnostics Hub + Minigame', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(page.getByTestId('hud-title')).toHaveText('Island Strait Skirmish');
    await expect(page.getByTestId('battle-canvas')).toBeVisible();
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 1 · Crimson');

    // Toggle integer zoom scales
    await page.getByTestId('btn-zoom-1x').click();
    await expect(page.getByTestId('battle-canvas')).toHaveAttribute('width', '384');
    await page.getByTestId('btn-zoom-2x').click();
    await expect(page.getByTestId('battle-canvas')).toHaveAttribute('width', '768');

    // End turn switches active faction
    await page.getByTestId('btn-battle-end-turn').click();
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 1 · Cobalt');

    // Open Diagnostics Hub and test deterministic counter + minigame + reload persistence
    await page.getByTestId('btn-open-diagnostics').click();
    await expect(page.getByTestId('hello-greeting')).toHaveText('Hello, World!');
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
