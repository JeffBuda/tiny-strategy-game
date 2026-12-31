import { expect, test } from '@playwright/test';
import appConfig from '../../app.config.json' with { type: 'json' };

test.describe('Tiny Strategy Game tactical skirmish, persistence, tutorial & map editor flows', () => {
  test('renders Top HUD stats, floating zoom canvas, unit focus controls, and bottom drawer tabs', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(page.getByTestId('hud-title')).toHaveText('Island Strait Skirmish');
    await expect(page.getByTestId('battle-canvas')).toBeVisible();
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 1 · Crimson');
    await expect(page.getByTestId('battle-funds-badge')).toBeVisible();
    await expect(page.getByTestId('battle-income-badge')).toBeVisible();
    await expect(page.getByTestId('battle-units-badge')).toBeVisible();
    await expect(page.getByTestId('battle-properties-badge')).toBeVisible();

    // Toggle integer zoom scales via floating controls (64px native art backing width: 12 * 64 * scale)
    await page.getByTestId('btn-zoom-1x').click();
    await expect(page.getByTestId('battle-canvas')).toHaveAttribute('width', '768');
    await page.getByTestId('btn-zoom-2x').click();
    await expect(page.getByTestId('battle-canvas')).toHaveAttribute('width', '1536');

    // Next Unit / Prev Unit focus navigation in Battle HUD
    await expect(page.getByTestId('btn-prev-unit')).toBeDisabled();
    await expect(page.getByTestId('btn-next-unit')).toBeEnabled();
    await page.getByTestId('btn-next-unit').click();
    await expect(page.getByTestId('btn-battle-wait')).toBeVisible();
    await page.getByTestId('btn-battle-wait').click();
    await expect(page.getByTestId('btn-prev-unit')).toBeEnabled();
    await page.getByTestId('btn-next-unit').click();
    await expect(page.getByTestId('btn-battle-wait')).toBeVisible();
    await page.getByTestId('btn-prev-unit').click();
    await expect(page.getByTestId('battle-status-line')).toContainText(
      'Focused previously assigned'
    );

    // End turn switches active faction and records Battle Log entry; skip AI turn to settle back to Crimson
    await page.getByTestId('btn-battle-end-turn').click();
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 1 · Cobalt');
    await page.getByTestId('btn-ai-skip').click();
    await expect(page.getByTestId('battle-faction-badge')).toHaveText('Day 2 · Crimson');

    // Open Log drawer tab to inspect Battle + Diagnostics sub-tabs
    await page.getByTestId('drawer-tab-log').click();
    await expect(page.getByTestId('battle-log-panel')).toContainText('Ended turn');
    await page.getByRole('tab', { name: 'Diagnostics' }).click();
    await expect(page.getByTestId('log-tab')).toBeVisible();
  });

  test('persists deterministic state across reload and returns from minigame to Battle without starter screens', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(page.getByTestId('battle-canvas')).toBeVisible();

    // Confirm legacy starter Diagnostics Hub entry point is removed from Debug -> Dev / App
    await page.getByTestId('drawer-tab-debug').click();
    await page.getByRole('tab', { name: 'Dev / App' }).click();
    await expect(page.getByTestId('btn-open-diagnostics')).toHaveCount(0);

    // Mutate deterministic state via Debug Console and verify reload persistence into Battle
    await page.getByRole('tab', { name: 'Console' }).click();
    const consoleInput = page.getByTestId('debug-console-input');
    await consoleInput.fill('inc 2');
    await page.getByTestId('debug-console-run').click();
    await consoleInput.fill('roll');
    await page.getByTestId('debug-console-run').click();

    // Wait deterministically for the async IndexedDB transaction to commit before reloading
    await expect
      .poll(async () =>
        page.evaluate(
          (dbName) =>
            new Promise<number | null>((resolve) => {
              const req = indexedDB.open(dbName, 1);
              req.onerror = () => resolve(null);
              req.onsuccess = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains('gameState')) {
                  db.close();
                  resolve(null);
                  return;
                }
                const tx = db.transaction('gameState', 'readonly');
                const getReq = tx.objectStore('gameState').get('current_run');
                getReq.onsuccess = () => {
                  const rec: unknown = getReq.result;
                  db.close();
                  if (
                    typeof rec === 'object' &&
                    rec !== null &&
                    'state' in rec &&
                    typeof rec.state === 'object' &&
                    rec.state !== null &&
                    'counter' in rec.state &&
                    typeof rec.state.counter === 'number' &&
                    'lastRoll' in rec.state &&
                    typeof rec.state.lastRoll === 'number'
                  ) {
                    resolve(rec.state.counter);
                  } else {
                    resolve(null);
                  }
                };
                getReq.onerror = () => {
                  db.close();
                  resolve(null);
                };
              };
            }),
          appConfig.dbName
        )
      )
      .toBe(2);

    await page.reload();
    await expect(page.getByTestId('battle-canvas')).toBeVisible();
    await page.getByTestId('drawer-tab-debug').click();
    const postReloadInput = page.getByTestId('debug-console-input');
    await postReloadInput.fill('state counter');
    await page.getByTestId('debug-console-run').click();
    await expect(page.getByTestId('debug-console-tab')).toContainText('2');

    await postReloadInput.fill('minigame start');
    await page.getByTestId('debug-console-run').click();
    await expect(page.getByRole('heading', { name: 'Tap Counter' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('battle-canvas')).toBeVisible();
  });

  test('opens top-right Context Help modal and runs collapsible Tutorial Mission 1 flow', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(page.getByTestId('tutorial-welcome-banner')).toBeVisible();

    // Open top-right Help pill
    await page.getByTestId('btn-battle-help').click();
    await expect(page.getByTestId('help-context-tab')).toBeVisible();
    await page.getByTestId('btn-help-open-tutorial').click();

    // Start Mission 1 -> Mission Briefing -> Deploy -> collapsible Objective Pill -> Expand -> Exit
    await expect(page.getByTestId('tutorial-campaign-progress')).toHaveText('0/7 Cleared');
    await page.getByTestId('btn-start-tutorial-1').click();
    await expect(page.getByTestId('tutorial-briefing-modal')).toBeVisible();
    await page.getByTestId('btn-tutorial-deploy').click();
    await expect(page.getByTestId('tutorial-objective-bar')).toBeVisible();
    await page.getByTestId('btn-tutorial-pill-toggle').click();
    await expect(page.getByTestId('tutorial-objective-details')).toBeVisible();
    await page.getByTestId('btn-tutorial-exit').click();
    await expect(page.getByTestId('hud-title')).toHaveText('Island Strait Skirmish');
  });

  test('creates, saves, and plays a custom map in the Map Editor HUD/drawer flow', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByTestId('drawer-tab-game').click();
    await page.getByTestId('btn-open-map-editor').click();
    await expect(page.getByTestId('map-editor-screen')).toBeVisible();
    await expect(page.getByTestId('editor-top-hud')).toBeVisible();
    await expect(page.getByTestId('editor-hud-bar')).toBeVisible();
    await expect(page.getByTestId('editor-drawer-bar')).toBeVisible();
    await expect(page.getByTestId('editor-validation-ok')).toBeVisible();

    // Rename map inside Map bottom drawer tab
    await page.getByTestId('editor-drawer-tab-map').click();
    await page.getByTestId('input-editor-map-name').fill('Cobalt Crossing');
    await expect(page.getByTestId('editor-hud-title')).toHaveText('Cobalt Crossing');

    // Pick Forest brush inside Palette drawer tab (auto-closes drawer back to canvas)
    await page.getByTestId('editor-drawer-tab-palette').click();
    await page.getByTestId('btn-terrain-forest').click();
    await expect(page.getByTestId('editor-drawer-sheet')).not.toBeVisible();

    await page.getByTestId('map-editor-canvas').click({ position: { x: 80, y: 80 } });
    await page.getByTestId('btn-editor-save').click();
    await expect(page.getByTestId('editor-notice')).toContainText('Saved "Cobalt Crossing"');

    await page.getByTestId('btn-editor-play').click();
    await expect(page.getByTestId('hud-title')).toHaveText('Cobalt Crossing');
    await expect(page.getByTestId('battle-canvas')).toBeVisible();
  });
});
