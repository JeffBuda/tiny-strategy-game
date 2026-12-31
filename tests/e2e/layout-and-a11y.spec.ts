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

  test('allows full map touch panning without clipping at 2x and 3x zoom on mobile', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 393, height: 663 });
    await page.goto('./');
    await expect(page.getByTestId('battle-canvas')).toBeVisible();

    for (const scale of [2, 3] as const) {
      await page.getByTestId(`btn-zoom-${scale}x`).click();

      const geometry = await page.evaluate(() => {
        const vp = document.querySelector<HTMLElement>('[data-testid="battle-viewport"]');
        const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="battle-canvas"]');
        if (!vp || !canvas) return null;
        vp.scrollLeft = 0;
        vp.scrollTop = 0;
        const vpRect = vp.getBoundingClientRect();
        const cRect = canvas.getBoundingClientRect();
        return {
          vpLeft: vpRect.left,
          vpTop: vpRect.top,
          canvasLeft: cRect.left,
          canvasTop: cRect.top,
          canvasWidth: cRect.width,
          canvasHeight: cRect.height,
          scrollWidth: vp.scrollWidth,
          scrollHeight: vp.scrollHeight,
          clientWidth: vp.clientWidth,
          clientHeight: vp.clientHeight,
        };
      });

      expect(geometry).not.toBeNull();
      if (!geometry) return;
      // Left and top edges of the map must never clip into unreachable negative scroll space
      expect(geometry.canvasLeft).toBeGreaterThanOrEqual(geometry.vpLeft);
      expect(geometry.canvasTop).toBeGreaterThanOrEqual(geometry.vpTop);
      expect(geometry.scrollWidth).toBeGreaterThanOrEqual(geometry.canvasWidth);
      expect(geometry.scrollHeight).toBeGreaterThanOrEqual(geometry.canvasHeight);

      // Single-finger touch pointer drag scrolls the zoomed map in both axes
      const vpBox = await page.getByTestId('battle-viewport').boundingBox();
      expect(vpBox).not.toBeNull();
      if (!vpBox) return;
      const startX = vpBox.x + vpBox.width / 2;
      const startY = vpBox.y + vpBox.height / 2;

      const afterPan = await page.evaluate(
        ({ sx, sy }) => {
          const vp = document.querySelector<HTMLElement>('[data-testid="battle-viewport"]');
          const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="battle-canvas"]');
          if (!vp || !canvas) return null;
          canvas.dispatchEvent(
            new PointerEvent('pointerdown', {
              bubbles: true,
              pointerId: 7,
              pointerType: 'touch',
              clientX: sx,
              clientY: sy,
            })
          );
          canvas.dispatchEvent(
            new PointerEvent('pointermove', {
              bubbles: true,
              pointerId: 7,
              pointerType: 'touch',
              clientX: sx - 120,
              clientY: sy - 90,
            })
          );
          canvas.dispatchEvent(
            new PointerEvent('pointerup', {
              bubbles: true,
              pointerId: 7,
              pointerType: 'touch',
              clientX: sx - 120,
              clientY: sy - 90,
            })
          );
          return { scrollLeft: vp.scrollLeft, scrollTop: vp.scrollTop };
        },
        { sx: startX, sy: startY }
      );

      expect(afterPan).not.toBeNull();
      expect(afterPan?.scrollLeft).toBeGreaterThanOrEqual(100);
      expect(afterPan?.scrollTop).toBeGreaterThanOrEqual(70);

      // Pan back all the way to the leftmost column (scrollLeft === 0) via touch drag
      const afterPanLeft = await page.evaluate(
        ({ sx, sy }) => {
          const vp = document.querySelector<HTMLElement>('[data-testid="battle-viewport"]');
          const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="battle-canvas"]');
          if (!vp || !canvas) return null;
          vp.scrollLeft = vp.scrollWidth;
          const maxScrollLeft = vp.scrollLeft;
          // Two consecutive right-ward drags from left-ish area pan all the way back to scrollLeft = 0
          for (let i = 0; i < 4 && vp.scrollLeft > 0; i += 1) {
            const start = Math.max(40, sx - 120);
            const end = start + 260;
            canvas.dispatchEvent(
              new PointerEvent('pointerdown', {
                bubbles: true,
                pointerId: 20 + i,
                pointerType: 'touch',
                isPrimary: true,
                clientX: start,
                clientY: sy,
              })
            );
            canvas.dispatchEvent(
              new PointerEvent('pointermove', {
                bubbles: true,
                pointerId: 20 + i,
                pointerType: 'touch',
                isPrimary: true,
                clientX: end,
                clientY: sy,
              })
            );
            canvas.dispatchEvent(
              new PointerEvent('pointerup', {
                bubbles: true,
                pointerId: 20 + i,
                pointerType: 'touch',
                isPrimary: true,
                clientX: end,
                clientY: sy,
              })
            );
          }
          const vpRect = vp.getBoundingClientRect();
          const cRect = canvas.getBoundingClientRect();
          return {
            maxScrollLeft,
            scrollLeft: vp.scrollLeft,
            canvasLeft: cRect.left,
            vpLeft: vpRect.left,
          };
        },
        { sx: startX, sy: startY }
      );

      expect(afterPanLeft).not.toBeNull();
      expect(afterPanLeft?.maxScrollLeft).toBeGreaterThan(200);
      expect(afterPanLeft?.scrollLeft).toBe(0);
      expect(afterPanLeft?.canvasLeft).toBeGreaterThanOrEqual(afterPanLeft?.vpLeft ?? 0);
    }
  });

  test('renders Map Editor with viewport-locked HUD/map/bottom drawer cleanly on mobile and desktop and passes axe', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./');
    await page.getByTestId('drawer-tab-game').click();
    await page.getByTestId('btn-open-map-editor').click();
    await expect(page.getByTestId('map-editor-screen')).toBeVisible();

    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(mobileOverflow).toBe(false);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    for (const tab of ['palette', 'tools', 'map', 'library']) {
      await page.getByTestId(`editor-drawer-tab-${tab}`).click();
      await expect(page.getByTestId('editor-drawer-sheet')).toBeVisible();
      const tabOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(tabOverflow).toBe(false);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    }
    await page.getByTestId('btn-editor-drawer-collapse').click();
    await expect(page.getByTestId('editor-drawer-sheet')).not.toBeVisible();

    // Desktop viewport check
    await page.setViewportSize({ width: 1280, height: 800 });
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(desktopOverflow).toBe(false);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
});
