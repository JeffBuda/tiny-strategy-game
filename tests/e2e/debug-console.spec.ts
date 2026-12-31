import { expect, test } from '@playwright/test';

test.describe('Debug command console', () => {
  test('runs tactical & engine text commands and mutates deterministic state', async ({ page }) => {
    await page.goto('./');

    // Open Debug drawer tab on Battle screen
    await page.getByTestId('drawer-tab-debug').click();

    const input = page.getByTestId('debug-console-input');
    await expect(input).toBeVisible();

    await input.fill('weather snow');
    await page.getByTestId('debug-console-run').click();
    await expect(page.getByTestId('battle-weather-badge')).toContainText('Snow');

    await input.fill('fow on');
    await page.getByTestId('debug-console-run').click();
    await expect(page.getByTestId('battle-fow-badge')).toBeVisible();

    await input.fill('inc 10');
    await page.getByTestId('debug-console-run').click();

    await input.fill('state counter');
    await page.getByTestId('debug-console-run').click();
    await expect(page.getByTestId('debug-console-tab')).toContainText('10');

    await input.fill('version');
    await page.getByTestId('debug-console-run').click();
    await expect(page.getByTestId('debug-console-tab')).toContainText('v');
  });
});
