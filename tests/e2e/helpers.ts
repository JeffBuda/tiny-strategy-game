import { expect, type Page } from '@playwright/test';
import appConfig from '../../app.config.json' with { type: 'json' };

export interface PageErrorTracker {
  readonly consoleErrors: readonly string[];
  readonly pageErrors: readonly string[];
  readonly assertNoErrors: () => void;
}

export function trackPageErrors(page: Page): PageErrorTracker {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  return {
    consoleErrors,
    pageErrors,
    assertNoErrors: () => {
      expect(consoleErrors, `Unexpected console.error: ${consoleErrors.join('; ')}`).toEqual([]);
      expect(pageErrors, `Unexpected pageerror: ${pageErrors.join('; ')}`).toEqual([]);
    },
  };
}

/**
 * Clicks the exact center of tile `(col, row)` on `battle-canvas`, scrolling the
 * `battle-viewport` container first when the canvas is zoomed beyond the viewport.
 */
export async function clickBattleTile(
  page: Page,
  col: number,
  row: number,
  mapWidth: number,
  mapHeight: number
): Promise<void> {
  const canvas = page.getByTestId('battle-canvas');
  await expect(canvas).toBeVisible();

  const offset = await page.evaluate(
    ({ c, r, w, h }) => {
      const vp = document.querySelector<HTMLElement>('[data-testid="battle-viewport"]');
      const el = document.querySelector<HTMLCanvasElement>('[data-testid="battle-canvas"]');
      if (!vp || !el) return null;

      const tileCssW = el.clientWidth / w;
      const tileCssH = el.clientHeight / h;
      const targetX = (c + 0.5) * tileCssW;
      const targetY = (r + 0.5) * tileCssH;

      // Center target tile inside scrollable viewport so Playwright clicks an unobstructed point
      const canvasOffsetLeft = el.offsetLeft;
      const canvasOffsetTop = el.offsetTop;
      vp.scrollLeft = Math.max(0, canvasOffsetLeft + targetX - vp.clientWidth / 2);
      vp.scrollTop = Math.max(0, canvasOffsetTop + targetY - vp.clientHeight / 2);

      return { x: targetX, y: targetY };
    },
    { c: col, r: row, w: mapWidth, h: mapHeight }
  );

  expect(offset).not.toBeNull();
  if (!offset) return;
  await canvas.click({ position: { x: offset.x, y: offset.y } });
}

export async function dismissWelcomeBannerIfPresent(page: Page): Promise<void> {
  const dismiss = page.getByTestId('btn-welcome-dismiss');
  if (await dismiss.isVisible()) {
    await dismiss.click();
    await expect(page.getByTestId('tutorial-welcome-banner')).toBeHidden();
  }
}

/**
 * Completes an active AI turn by clicking `btn-ai-skip` when still mounted,
 * tolerating the AI turn finishing naturally while click stability is checked.
 */
export async function finishAiTurn(page: Page, expectedNextBadge: string): Promise<void> {
  const skipBtn = page.getByTestId('btn-ai-skip');
  if (await skipBtn.isVisible()) {
    await skipBtn.click({ timeout: 3_000 }).catch(() => undefined);
  }
  await expect(page.getByTestId('battle-faction-badge')).toHaveText(expectedNextBadge);
}

export async function waitForSavedBattleState(
  page: Page,
  expected: { readonly turn?: number; readonly mapName?: string }
): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(
          ({ dbName, expTurn, expMapName }) =>
            new Promise<boolean>((resolve) => {
              const req = indexedDB.open(dbName, 1);
              req.onerror = () => resolve(false);
              req.onsuccess = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains('gameState')) {
                  db.close();
                  resolve(false);
                  return;
                }
                const tx = db.transaction('gameState', 'readonly');
                const getReq = tx.objectStore('gameState').get('current_run');
                getReq.onsuccess = () => {
                  const rec: unknown = getReq.result;
                  db.close();
                  if (typeof rec !== 'object' || rec === null || !('state' in rec)) {
                    resolve(false);
                    return;
                  }
                  const state = (rec as { state?: unknown }).state;
                  if (typeof state !== 'object' || state === null || !('battle' in state)) {
                    resolve(false);
                    return;
                  }
                  const battle = (state as { battle?: Record<string, unknown> }).battle;
                  const tactical =
                    battle && typeof battle.tactical === 'object' && battle.tactical !== null
                      ? (battle.tactical as Record<string, unknown>)
                      : null;
                  const turnOk = expTurn === undefined || tactical?.turn === expTurn;
                  const nameOk = expMapName === undefined || battle?.mapName === expMapName;
                  resolve(turnOk && nameOk);
                };
                getReq.onerror = () => {
                  db.close();
                  resolve(false);
                };
              };
            }),
          { dbName: appConfig.dbName, expTurn: expected.turn, expMapName: expected.mapName }
        ),
      { timeout: 10_000 }
    )
    .toBe(true);
}
