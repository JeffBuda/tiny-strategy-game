import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Layout geometry & accessibility (mobile + desktop)', () => {
  test('has no horizontal overflow and passes axe on mobile viewport (collapsed & drawer open)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./');

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);

    const collapsedResults = await new AxeBuilder({ page }).analyze();
    expect(collapsedResults.violations).toEqual([]);

    // Slide open bottom drawer over the map and verify a11y + no overflow
    await page.getByTestId('drawer-tab-units').click();
    await expect(page.getByTestId('battle-drawer-sheet')).toBeVisible();

    const drawerOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(drawerOverflow).toBe(false);

    const expandedResults = await new AxeBuilder({ page }).analyze();
    expect(expandedResults.violations).toEqual([]);
  });

  test('renders unified viewport-locked desktop layout cleanly and passes axe', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');

    await expect(page.getByTestId('battle-shell')).toBeVisible();
    await expect(page.getByTestId('battle-drawer-bar')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);

    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);

    // Verify Debug drawer tab opens smoothly over the map on desktop too
    await page.getByTestId('drawer-tab-debug').click();
    await expect(page.getByTestId('debug-console-input')).toBeVisible();

    const debugResults = await new AxeBuilder({ page }).analyze();
    expect(debugResults.violations).toEqual([]);
  });
});
