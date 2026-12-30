import { expect, test } from '@playwright/test';

test.describe('Debug logging & console buffer persistence', () => {
  test('captures structured debug logs and persists console warnings across reload', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('drawer-tab-debug').click();
    await page.getByRole('tab', { name: 'Dev / App' }).click();
    await page.getByTestId('btn-open-diagnostics').click();

    await page.getByTestId('btn-emit-debug').click();
    await page.getByTestId('btn-emit-warn').click();

    const toggle = page.getByTestId('mobile-dev-toggle');
    if (await toggle.isVisible()) {
      await toggle.click();
    }

    await page.getByRole('tab', { name: 'Logs' }).click();
    await expect(page.getByTestId('debug-log')).toContainText('Demo debug log clicked');
    await expect(page.getByTestId('log-tab')).toContainText('Demo warning from Hello World');

    await page.reload();
    await expect(page.getByTestId('hello-greeting')).toBeVisible();
    const welcomeContinue = page.getByRole('button', { name: 'Continue' });
    if (await welcomeContinue.isVisible()) {
      await welcomeContinue.click();
    }
    if (await toggle.isVisible()) {
      await toggle.click();
    }
    await page.getByRole('tab', { name: 'Logs' }).click();
    await expect(page.getByTestId('log-tab')).toContainText('[previous page load]');
  });
});
