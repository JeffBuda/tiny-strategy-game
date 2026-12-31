import { expect, test } from '@playwright/test';

test.describe('Debug logging & console buffer persistence', () => {
  test('captures structured debug logs and persists console warnings across reload', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('drawer-tab-debug').click();

    const input = page.getByTestId('debug-console-input');
    await input.fill('log ui "Demo debug log clicked"');
    await page.getByTestId('debug-console-run').click();

    await page.evaluate(() => {
      console.warn('Demo warning from Battle');
    });

    await page.getByTestId('drawer-tab-log').click();
    await page.getByRole('tab', { name: 'Diagnostics' }).click();
    await expect(page.getByTestId('debug-log')).toContainText('Demo debug log clicked');
    await expect(page.getByTestId('log-tab')).toContainText('Demo warning from Battle');

    await page.reload();
    await expect(page.getByTestId('battle-canvas')).toBeVisible();
    const welcomeContinue = page.getByRole('button', { name: 'Continue' });
    if (await welcomeContinue.isVisible()) {
      await welcomeContinue.click();
    }
    await page.getByTestId('drawer-tab-log').click();
    await page.getByRole('tab', { name: 'Diagnostics' }).click();
    await expect(page.getByTestId('log-tab')).toContainText('[previous page load]');
  });
});
