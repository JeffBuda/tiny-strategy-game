import { expect, test } from '@playwright/test';

test.describe('Dev menu, version info, Version Picker link, and PWA manifest', () => {
  test('shows version info, links to /versions/, toggles WIP mode, and serves manifest', async ({
    page,
  }) => {
    await page.goto('./');

    const toggle = page.getByTestId('mobile-dev-toggle');
    if (await toggle.isVisible()) {
      await toggle.click();
    }

    await page.getByRole('tab', { name: 'Dev / App' }).click();
    await expect(page.getByTestId('install-address')).toBeVisible();
    await expect(page.getByTestId('version-picker-link')).toHaveAttribute('href', /\/versions\/$/);

    await page.getByRole('switch', { name: 'Show WIP Features' }).click();
    await expect(page.getByTestId('wip-feature-badge')).toBeVisible();

    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(manifestHref).toBeTruthy();
    const manifestRes = await page.request.get(new URL(manifestHref ?? '', page.url()).href);
    expect(manifestRes.ok()).toBe(true);
    const manifestJson: unknown = await manifestRes.json();
    expect(manifestJson).toMatchObject({ display: 'standalone' });
  });
});
