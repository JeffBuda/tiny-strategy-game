import { expect, test } from '@playwright/test';
import {
  clickBattleTile,
  dismissWelcomeBannerIfPresent,
  trackPageErrors,
  waitForSavedBattleState,
} from './helpers';

const ISLAND_W = 12;
const ISLAND_H = 9;

test.describe('Real-browser tactical gameplay E2E (canvas interactions & persistence)', () => {
  test('executes select -> move -> undo -> transport load & unload -> attack -> production -> AI turn -> capture -> reload', async ({
    page,
  }) => {
    const errors = trackPageErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');

    await expect(page.getByTestId('hud-title')).toHaveText('Island Strait Skirmish');
    await expect(page.getByTestId('battle-canvas')).toBeVisible();
    await dismissWelcomeBannerIfPresent(page);
    await page.getByTestId('btn-zoom-1x').click();

    // 1. Canvas tap-to-select Rifle Squad at (2, 3) -> tap-to-move to (2, 2) -> Undo
    await clickBattleTile(page, 2, 3, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('hud-unit-card')).toContainText('Rifle Squad');
    await clickBattleTile(page, 2, 2, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('hud-unit-moved-badge')).toBeVisible();
    await expect(page.getByTestId('btn-battle-cancel')).toContainText('Undo');

    await page.getByTestId('btn-battle-cancel').click();
    await expect(page.getByTestId('hud-unit-moved-badge')).toBeHidden();

    // 2. Transport Load: select Infantry at (2, 3) -> tap friendly IFV at (2, 4)
    await clickBattleTile(page, 2, 3, ISLAND_W, ISLAND_H);
    await clickBattleTile(page, 2, 4, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('battle-status-line')).toContainText(/loaded|boarded/i);

    // 3. Transport Move & Unload: select IFV at (2, 4) -> move to (2, 0) -> Unload Rifle Squad onto neutral City (3, 0)
    await clickBattleTile(page, 2, 4, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('hud-cargo-bar')).toBeVisible();
    await clickBattleTile(page, 2, 0, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('btn-unload-p1-inf-1')).toBeEnabled();
    await page.getByTestId('btn-unload-p1-inf-1').click();
    await clickBattleTile(page, 3, 0, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('battle-status-line')).toContainText(/unloaded|deployed/i);

    // 4. Combat with forecast overlay: select Virginia Submarine (5, 4) -> forecast locks adjacent Submarine (6, 4) -> Fire
    await clickBattleTile(page, 5, 4, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('hud-unit-card')).toContainText('Submarine');
    await expect(page.getByTestId('btn-battle-fire')).toBeVisible();
    await expect(page.getByTestId('btn-battle-fire')).toContainText('Fire');
    await page.getByTestId('btn-battle-fire').click();
    await expect(page.getByTestId('btn-battle-fire')).toBeHidden();
    await expect(page.getByTestId('battle-status-line')).toContainText(/dealt|destroyed/i);

    // 5. Factory Production: tap empty Crimson Factory at (0, 3) -> build Infantry Squad
    const fundsBefore = await page.getByTestId('battle-funds-badge').textContent();
    await clickBattleTile(page, 0, 3, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('production-sheet-list')).toBeVisible();
    await page.getByTestId('btn-produce-infantry_squad').click();
    await expect(page.getByTestId('production-sheet-list')).toBeHidden();
    const fundsAfter = await page.getByTestId('battle-funds-badge').textContent();
    expect(fundsAfter).not.toBe(fundsBefore);

    // 6. End Turn -> AI turn playback (switch to 2x speed, verify AI steps, finish into Day 2 Crimson)
    await page.getByTestId('btn-battle-end-turn').click();
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 1 · Cobalt');
    await expect(page.getByTestId('battle-ai-badge')).toBeVisible();
    await page.getByTestId('btn-ai-speed').click();
    // Wait for AI turn to complete cleanly (or accelerate after observing playback)
    await expect(page.getByTestId('battle-log-panel')).toBeHidden();
    await page.getByTestId('btn-ai-skip').click();
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 2 · Crimson');

    // 7. Capture on Day 2: unloaded Infantry sits on neutral City (3, 0) -> tap -> Capture
    await clickBattleTile(page, 3, 0, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('btn-battle-capture')).toBeVisible();
    await page.getByTestId('btn-battle-capture').click();
    await expect(page.getByTestId('battle-status-line')).toContainText(/captur/i);

    // 8. Reload persistence: wait for IndexedDB commit of Day 2, reload, verify clean resume
    await waitForSavedBattleState(page, { turn: 2, mapName: 'Island Strait Skirmish' });
    await page.reload();
    await expect(page.getByTestId('hud-title')).toHaveText('Island Strait Skirmish');
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 2 · Crimson');
    await expect(page.getByTestId('battle-canvas')).toBeVisible();

    errors.assertNoErrors();
  });
});
