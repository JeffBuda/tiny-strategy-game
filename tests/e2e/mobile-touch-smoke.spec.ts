import { expect, test } from '@playwright/test';
import { clickBattleTile, dismissWelcomeBannerIfPresent, trackPageErrors } from './helpers';

const ISLAND_W = 12;
const ISLAND_H = 9;

const MOBILE_VIEWPORTS = [
  { label: 'iPhone SE portrait', width: 375, height: 667 },
  { label: 'iPhone 15 portrait', width: 390, height: 844 },
  { label: 'iPhone 15 landscape', width: 844, height: 390 },
] as const;

test.describe('Mobile touch, safe-area geometry & zoom hit-testing smoke tests', () => {
  for (const vp of MOBILE_VIEWPORTS) {
    test(`no clipped buttons, accurate 1x/2x/3x canvas hit-testing, and zero errors on ${vp.label} (${vp.width}×${vp.height})`, async ({
      page,
    }) => {
      const errors = trackPageErrors(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('./');

      await expect(page.getByTestId('battle-canvas')).toBeVisible();
      await dismissWelcomeBannerIfPresent(page);

      // 1. Zero horizontal document overflow
      const hasHorizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(hasHorizontalOverflow).toBe(false);

      // 2. Every visible HUD, zoom, and drawer button fits completely inside the viewport
      const clippedButtons = await page.evaluate(() => {
        const containers = [
          '[data-testid="top-hud-bar"]',
          '[data-testid="battle-hud-bar"]',
          '[data-testid="battle-drawer-bar"]',
          '[data-testid="map-zoom-controls"]',
        ];
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const problems: string[] = [];

        for (const sel of containers) {
          const root = document.querySelector(sel);
          if (!root) {
            problems.push(`Missing container ${sel}`);
            continue;
          }
          const buttons = root.querySelectorAll<HTMLButtonElement>('button');
          for (const btn of buttons) {
            const rect = btn.getBoundingClientRect();
            if (rect.width === 0 && rect.height === 0) continue;
            const id =
              btn.dataset.testid ?? btn.getAttribute('aria-label') ?? (btn.textContent || 'button');
            if (rect.width < 24 || rect.height < 24) {
              problems.push(
                `${id}: undersized (${rect.width.toFixed(1)}×${rect.height.toFixed(1)})`
              );
            }
            if (rect.left < -1 || rect.right > vw + 1 || rect.top < -1 || rect.bottom > vh + 1) {
              problems.push(
                `${id}: clipped rect=[${rect.left.toFixed(1)},${rect.top.toFixed(1)},${rect.right.toFixed(1)},${rect.bottom.toFixed(1)}] viewport=${vw}×${vh}`
              );
            }
          }
        }
        return problems;
      });
      expect(clippedButtons).toEqual([]);

      // 3. Canvas hit-testing accuracy across 1x, 2x, and 3x zoom levels
      for (const scale of [1, 2, 3] as const) {
        await page.getByTestId(`btn-zoom-${scale}x`).click();
        await expect(page.getByTestId('battle-canvas')).toHaveAttribute(
          'width',
          String(ISLAND_W * 64 * scale)
        );

        // Tap Rifle Squad at (2, 3) -> verify unit & terrain HUD cards match exact tile
        await clickBattleTile(page, 2, 3, ISLAND_W, ISLAND_H);
        await expect(page.getByTestId('hud-unit-card')).toContainText('Rifle Squad');
        await expect(page.getByTestId('hud-terrain-card')).toContainText('Plains');
        await page.getByTestId('btn-battle-cancel').click();

        // Tap Crimson HQ at (0, 4) -> verify HQ terrain card (empty tile, no unit selected)
        await clickBattleTile(page, 0, 4, ISLAND_W, ISLAND_H);
        await expect(page.getByTestId('hud-terrain-card')).toContainText('HQ');

        // Tap Arleigh Burke Destroyer at (5, 5) -> verify Destroyer unit card
        await clickBattleTile(page, 5, 5, ISLAND_W, ISLAND_H);
        await expect(page.getByTestId('hud-unit-card')).toContainText('Destroyer');
        await page.getByTestId('btn-battle-cancel').click();
      }

      errors.assertNoErrors();
    });
  }
});
