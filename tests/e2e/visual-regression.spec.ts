import { expect, test, type Page } from '@playwright/test';
import { clickBattleTile, dismissWelcomeBannerIfPresent, trackPageErrors } from './helpers';

const ISLAND_W = 12;
const ISLAND_H = 9;

async function freezeCanvasAnimationTime(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const nativeRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb: FrameRequestCallback) => nativeRaf(() => cb(1000));
  });
}

async function waitForCanvasRendered(page: Page): Promise<void> {
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="battle-canvas"]');
        if (!canvas || canvas.width === 0 || canvas.height === 0) return false;
        const ctx = canvas.getContext('2d');
        if (!ctx) return false;
        const sample = ctx.getImageData(
          Math.floor(canvas.width / 2),
          Math.floor(canvas.height / 2),
          1,
          1
        ).data;
        return sample[3] > 0;
      })
    )
    .toBe(true);
}

test.describe('Canvas & Sprite Atlas Visual Regression Snapshots', () => {
  test('matches deterministic snapshots for Turn-1 board, combat forecast, Fog of War mask, and Sprite Roster', async ({
    page,
  }) => {
    const errors = trackPageErrors(page);
    await freezeCanvasAnimationTime(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');

    await dismissWelcomeBannerIfPresent(page);
    await page.getByTestId('btn-zoom-1x').click();
    await waitForCanvasRendered(page);

    const canvas = page.getByTestId('battle-canvas');

    // 1. Deterministic seeded Turn-1 board
    await expect(canvas).toHaveScreenshot('turn1-board.png', {
      maxDiffPixelRatio: 0.01,
    });

    // 2. Combat forecast overlay: selecting Virginia Submarine (5, 4) locks forecast onto adjacent enemy Submarine (6, 4)
    await clickBattleTile(page, 5, 4, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('btn-battle-fire')).toBeVisible();
    await expect(canvas).toHaveScreenshot('combat-forecast-overlay.png', {
      maxDiffPixelRatio: 0.01,
    });
    await page.getByTestId('btn-battle-cancel').click();

    // 3. Fog of War mask via Debug Console (`fow on`)
    await page.getByTestId('drawer-tab-debug').click();
    await page.getByTestId('debug-console-input').fill('fow on');
    await page.getByTestId('debug-console-input').press('Enter');
    await page.getByTestId('btn-drawer-collapse').click();
    await expect(page.getByTestId('battle-fow-badge')).toBeVisible();
    await expect(canvas).toHaveScreenshot('fow-mask-board.png', {
      maxDiffPixelRatio: 0.01,
    });

    // 4. Sprite Roster Gallery (frame 1, paused, crimson faction)
    await page.getByTestId('drawer-tab-units').click();
    await page.getByTestId('btn-open-roster').click();
    const roster = page.getByTestId('sprite-roster-gallery');
    await expect(roster).toBeVisible();
    await page.getByTestId('roster-scale-1x').click();
    await expect(roster).toHaveScreenshot('sprite-roster-gallery.png', {
      maxDiffPixelRatio: 0.01,
    });

    errors.assertNoErrors();
  });
});
