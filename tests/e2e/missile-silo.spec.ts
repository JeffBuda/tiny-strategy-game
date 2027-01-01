import { expect, test } from '@playwright/test';
import { clickBattleTile, dismissWelcomeBannerIfPresent, trackPageErrors } from './helpers';

const ISLAND_W = 12;
const ISLAND_H = 9;

test.describe('Missile Silo (real-browser human flow)', () => {
  test('Rifle Squad steps onto the west silo, aims at Cobalt lines, and the blast is non-lethal, radius-limited and one-shot', async ({
    page,
  }) => {
    const errors = trackPageErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('./');

    await expect(page.getByTestId('hud-title')).toHaveText('Island Strait Skirmish');
    await dismissWelcomeBannerIfPresent(page);
    await page.getByTestId('btn-zoom-1x').click();

    // No capturer is on a silo yet, so the launch control must not be offered.
    await expect(page.getByTestId('btn-battle-silo')).toBeHidden();

    // 1. Crimson Rifle Squad (2, 3) moves onto the unspent west silo (3, 3) -> Fire Silo appears.
    await clickBattleTile(page, 2, 3, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('hud-unit-card')).toContainText('Rifle Squad');
    await clickBattleTile(page, 3, 3, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('hud-unit-moved-badge')).toBeVisible();
    await expect(page.getByTestId('btn-battle-silo')).toBeVisible();

    // 2. Arm the strike and aim at Cobalt's tank (8, 2): the blast preview confirm button shows up.
    await page.getByTestId('btn-battle-silo').click();
    await expect(page.getByTestId('battle-status-line')).toContainText(/Missile Silo strike/i);
    await clickBattleTile(page, 8, 2, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('battle-status-line')).toContainText('Silo target set to (8, 2)');
    await expect(page.getByTestId('btn-battle-confirm-silo')).toBeVisible();

    // 3. Confirm launch.
    await page.getByTestId('btn-battle-confirm-silo').click();
    await expect(page.getByTestId('battle-status-line')).toContainText(
      'Missile Silo detonated at (8, 2)!'
    );
    await expect(page.getByTestId('btn-battle-confirm-silo')).toBeHidden();
    await expect(page.getByTestId('btn-battle-silo')).toBeHidden();

    // 4. Units inside the radius-2 diamond lose 30% HP (10 -> 7 bars)...
    await clickBattleTile(page, 8, 2, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('hud-unit-card')).toContainText('HP7');
    await clickBattleTile(page, 8, 1, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('hud-unit-card')).toContainText('HP7');
    // The HUD also spells out current/max fuel and ammo for the inspected jet.
    await expect(page.getByTestId('hud-unit-card')).toContainText('F99/99 · A9/9');
    await clickBattleTile(page, 9, 3, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('hud-unit-card')).toContainText('HP7');

    // ...while a unit three tiles from ground zero at (9, 4) is untouched.
    await clickBattleTile(page, 9, 4, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('hud-unit-card')).toContainText('HP10');

    // 5. The silo is spent: the Rifle Squad has acted and the launch control stays hidden.
    await clickBattleTile(page, 3, 3, ISLAND_W, ISLAND_H);
    await expect(page.getByTestId('btn-battle-silo')).toBeHidden();

    errors.assertNoErrors();
  });
});
