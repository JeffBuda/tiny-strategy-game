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

  test('provides a pan-able perimeter void gutter at 1x/2x/3x so top-right units can be moved clear of zoom controls', async ({
    page,
  }) => {
    // 390x667 matches mobile viewport height once iOS safe areas / unit action row are present
    await page.setViewportSize({ width: 390, height: 667 });
    await page.goto('./');
    await expect(page.getByTestId('battle-canvas')).toBeVisible();

    for (const scale of [1, 2, 3] as const) {
      await page.getByTestId(`btn-zoom-${scale}x`).click();

      // Pan downward into the top void gutter and verify the top edge of the map clears the zoom controls
      const gutterGeometry = await page.evaluate(() => {
        const vp = document.querySelector<HTMLElement>('[data-testid="battle-viewport"]');
        const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="battle-canvas"]');
        const zoom = document.querySelector<HTMLElement>('[data-testid="map-zoom-controls"]');
        if (!vp || !canvas || !zoom) return null;

        const maxLeft = Math.max(0, vp.scrollWidth - vp.clientWidth);
        const maxTop = Math.max(0, vp.scrollHeight - vp.clientHeight);
        const vpRect = vp.getBoundingClientRect();
        const zoomRect = zoom.getBoundingClientRect();

        // Scroll to top-left gutter
        vp.scrollLeft = 0;
        vp.scrollTop = 0;
        const topLeftRect = canvas.getBoundingClientRect();

        // Scroll to bottom-right gutter
        vp.scrollLeft = maxLeft;
        vp.scrollTop = maxTop;
        const bottomRightRect = canvas.getBoundingClientRect();

        // Drag downward starting from the map to verify touch pan moves top edge below zoom controls
        vp.scrollLeft = Math.round(maxLeft / 2);
        vp.scrollTop = Math.round(maxTop / 2);
        const startX = vpRect.left + vpRect.width / 2;
        const startY = vpRect.top + vpRect.height / 2;
        canvas.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 61,
            pointerType: 'touch',
            isPrimary: true,
            clientX: startX,
            clientY: startY,
          })
        );
        canvas.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            pointerId: 61,
            pointerType: 'touch',
            isPrimary: true,
            clientX: startX,
            clientY: startY + maxTop + 40,
          })
        );
        canvas.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 61,
            pointerType: 'touch',
            isPrimary: true,
            clientX: startX,
            clientY: startY + maxTop + 40,
          })
        );
        const afterPanDownRect = canvas.getBoundingClientRect();

        return {
          maxLeft,
          maxTop,
          topGutter: topLeftRect.top - vpRect.top,
          leftGutter: topLeftRect.left - vpRect.left,
          bottomGutter: vpRect.bottom - bottomRightRect.bottom,
          rightGutter: vpRect.right - bottomRightRect.right,
          afterPanDownTop: afterPanDownRect.top,
          zoomBottom: zoomRect.bottom,
        };
      });

      expect(gutterGeometry).not.toBeNull();
      if (!gutterGeometry) return;
      expect(gutterGeometry.maxLeft).toBeGreaterThan(100);
      expect(gutterGeometry.maxTop).toBeGreaterThan(80);
      expect(gutterGeometry.topGutter).toBeGreaterThanOrEqual(100);
      expect(gutterGeometry.leftGutter).toBeGreaterThanOrEqual(100);
      expect(gutterGeometry.bottomGutter).toBeGreaterThanOrEqual(100);
      expect(gutterGeometry.rightGutter).toBeGreaterThanOrEqual(100);
      expect(gutterGeometry.afterPanDownTop).toBeGreaterThan(gutterGeometry.zoomBottom);
    }

    // At 1x after panning down into the top void gutter, a top-right unit (10, 1) is directly clickable clear of zoom controls
    await page.getByTestId('btn-zoom-1x').click();
    await page.evaluate(() => {
      const vp = document.querySelector<HTMLElement>('[data-testid="battle-viewport"]');
      if (!vp) return;
      vp.scrollLeft = Math.max(0, vp.scrollWidth - vp.clientWidth);
      vp.scrollTop = 0;
    });
    const canvas = page.getByTestId('battle-canvas');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    await canvas.click({
      position: { x: (10.5 / 12) * box.width, y: (1.5 / 9) * box.height },
    });
    await expect(page.getByTestId('hud-unit-card')).toContainText('Apache');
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
