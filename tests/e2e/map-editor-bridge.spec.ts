import { expect, test } from '@playwright/test';
import { dismissWelcomeBannerIfPresent, trackPageErrors, waitForSavedBattleState } from './helpers';

test.describe('Map Editor -> Playable Match E2E bridge & reload persistence', () => {
  test('creates, validates, saves, launches custom map, plays 2 full turns, reloads, and resumes cleanly', async ({
    page,
  }) => {
    const errors = trackPageErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');
    await dismissWelcomeBannerIfPresent(page);

    // 1. Open Map Editor from Game drawer tab
    await page.getByTestId('drawer-tab-game').click();
    await page.getByTestId('btn-open-map-editor').click();
    await expect(page.getByTestId('map-editor-screen')).toBeVisible();
    await expect(page.getByTestId('editor-validation-ok')).toBeVisible();

    // 2. Customize map name (Map drawer tab), paint terrain (Palette drawer tab), validate, and save to IndexedDB library
    const customName = 'Iron Harbor';
    await page.getByTestId('editor-drawer-tab-map').click();
    await page.getByTestId('input-editor-map-name').fill(customName);
    await page.getByTestId('editor-drawer-tab-palette').click();
    await page.getByTestId('btn-terrain-forest').click();
    await page.getByTestId('map-editor-canvas').click({ position: { x: 100, y: 100 } });
    await expect(page.getByTestId('editor-validation-ok')).toBeVisible();

    await page.getByTestId('btn-editor-save').click();
    await expect(page.getByTestId('editor-notice')).toContainText(`Saved "${customName}"`);

    // 3. Launch live skirmish on the custom map
    await page.getByTestId('btn-editor-play').click();
    await expect(page.getByTestId('hud-title')).toHaveText(customName);
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 1 · Crimson');
    await expect(page.getByTestId('battle-canvas')).toBeVisible();

    // 4. Play Turn 1: End Turn -> Cobalt AI completes -> Day 2 Crimson
    await page.getByTestId('btn-battle-end-turn').click();
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 1 · Cobalt');
    await page.getByTestId('btn-ai-skip').click();
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 2 · Crimson');

    // 5. Play Turn 2: End Turn -> Cobalt AI completes -> Day 3 Crimson
    await page.getByTestId('btn-battle-end-turn').click();
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 2 · Cobalt');
    await page.getByTestId('btn-ai-skip').click();
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 3 · Crimson');

    // 6. Wait for IndexedDB persistence commit, reload page, and verify clean resume
    await waitForSavedBattleState(page, { turn: 3, mapName: customName });
    await page.reload();

    await expect(page.getByTestId('hud-title')).toHaveText(customName);
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 3 · Crimson');
    await expect(page.getByTestId('battle-canvas')).toBeVisible();

    // Verify match remains interactive after reload
    await page.getByTestId('btn-battle-end-turn').click();
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 3 · Cobalt');

    errors.assertNoErrors();
  });
});
