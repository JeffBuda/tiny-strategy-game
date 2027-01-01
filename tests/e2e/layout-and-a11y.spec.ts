import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { dismissWelcomeBannerIfPresent } from './helpers';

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

  test('renders full height with 100lvh standalone override, max-2-row top HUD, and prominent bottom CTAs on iPhone 16', async ({
    page,
  }) => {
    // iPhone 16 portrait viewport (393x852) with Dynamic Island & Home Indicator safe areas
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('./');
    await expect(page.getByTestId('battle-shell')).toBeVisible();
    await dismissWelcomeBannerIfPresent(page);

    const standaloneCssCheck = await page.evaluate(() => {
      let hasStandaloneLvh = false;
      let hasDataStandaloneLvh = false;
      const walk = (
        list: CSSRuleList,
        inStandaloneMedia: boolean,
        inLvhSupports: boolean
      ): void => {
        for (const rule of Array.from(list)) {
          if (rule instanceof CSSMediaRule) {
            const cond = rule.conditionText || rule.media.mediaText;
            walk(
              rule.cssRules,
              inStandaloneMedia || (cond.includes('display-mode') && cond.includes('standalone')),
              inLvhSupports
            );
          } else if (rule instanceof CSSSupportsRule) {
            const cond = rule.conditionText;
            walk(rule.cssRules, inStandaloneMedia, inLvhSupports || cond.includes('100lvh'));
          } else if (rule instanceof CSSStyleRule) {
            if (rule.cssText.includes('--app-height') && rule.cssText.includes('100lvh')) {
              if (inStandaloneMedia && inLvhSupports) hasStandaloneLvh = true;
              if (rule.selectorText.includes('data-standalone') && inLvhSupports) {
                hasDataStandaloneLvh = true;
              }
            }
          } else if ('cssRules' in rule && rule.cssRules) {
            walk(rule.cssRules as CSSRuleList, inStandaloneMedia, inLvhSupports);
          }
        }
      };
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          walk(sheet.cssRules, false, false);
        } catch {
          continue;
        }
      }
      return { hasStandaloneLvh, hasDataStandaloneLvh };
    });
    expect(standaloneCssCheck.hasStandaloneLvh).toBe(true);
    expect(standaloneCssCheck.hasDataStandaloneLvh).toBe(true);

    // Verify Top HUD stays strictly within 2 rows (no wrapping of weather pill onto a 3rd row)
    const hudRowMetrics = await page.evaluate(() => {
      const primary = document.querySelector<HTMLElement>('[data-testid="top-hud-primary-row"]');
      const stats = document.querySelector<HTMLElement>('[data-testid="top-hud-stats-row"]');
      if (!primary || !stats) return null;
      const statBadges = Array.from(stats.children).map((el) => el.getBoundingClientRect());
      const minTop = Math.min(...statBadges.map((r) => r.top));
      const maxTop = Math.max(...statBadges.map((r) => r.top));
      return {
        primaryHeight: primary.getBoundingClientRect().height,
        statsBadgeCount: statBadges.length,
        statsTopSpread: maxTop - minTop,
        statsOverflowX: stats.scrollWidth - stats.clientWidth,
      };
    });
    expect(hudRowMetrics).not.toBeNull();
    expect(hudRowMetrics?.statsBadgeCount).toBe(5);
    expect(hudRowMetrics?.statsTopSpread).toBeLessThanOrEqual(2);
    expect(hudRowMetrics?.statsOverflowX).toBeLessThanOrEqual(1);

    // Verify bottom CTA buttons are prominent (>= 48px tall on mobile) and fill the action dock width
    const ctaMetrics = await page.evaluate(() => {
      const row = document.querySelector<HTMLElement>('[data-testid="battle-core-cta-row"]');
      const prev = document.querySelector<HTMLElement>('[data-testid="btn-prev-unit"]');
      const next = document.querySelector<HTMLElement>('[data-testid="btn-next-unit"]');
      const endTurn = document.querySelector<HTMLElement>('[data-testid="btn-battle-end-turn"]');
      if (!row || !prev || !next || !endTurn) return null;
      return {
        rowWidth: row.getBoundingClientRect().width,
        prevHeight: prev.getBoundingClientRect().height,
        nextHeight: next.getBoundingClientRect().height,
        endTurnHeight: endTurn.getBoundingClientRect().height,
        endTurnWidth: endTurn.getBoundingClientRect().width,
      };
    });
    expect(ctaMetrics).not.toBeNull();
    expect(ctaMetrics?.prevHeight).toBeGreaterThanOrEqual(48);
    expect(ctaMetrics?.nextHeight).toBeGreaterThanOrEqual(48);
    expect(ctaMetrics?.endTurnHeight).toBeGreaterThanOrEqual(48);
    expect(ctaMetrics?.endTurnWidth).toBeGreaterThanOrEqual(120);

    // Simulate iPhone 16 portrait safe-area insets and standalone --app-height: 100lvh
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-standalone', 'true');
      document.documentElement.style.setProperty('--sat', '59px');
      document.documentElement.style.setProperty('--sab', '34px');
    });

    const battleMetrics = await page.evaluate(() => {
      const html = document.documentElement.getBoundingClientRect();
      const body = document.body.getBoundingClientRect();
      const root = document.getElementById('root')?.getBoundingClientRect();
      const shell = document.querySelector<HTMLElement>('[data-testid="battle-shell"]');
      const bar = document.querySelector<HTMLElement>('[data-testid="battle-drawer-bar"]');
      if (!shell || !bar || !root) return null;
      const shellRect = shell.getBoundingClientRect();
      const barRect = bar.getBoundingClientRect();
      return {
        vh: window.innerHeight,
        htmlBottom: html.bottom,
        bodyBottom: body.bottom,
        rootBottom: root.bottom,
        shellTop: shellRect.top,
        shellBottom: shellRect.bottom,
        shellHeight: shellRect.height,
        barBottom: barRect.bottom,
        barPaddingBottom: parseFloat(getComputedStyle(bar).paddingBottom),
        appHeight: getComputedStyle(document.documentElement)
          .getPropertyValue('--app-height')
          .trim(),
      };
    });

    expect(battleMetrics).not.toBeNull();
    expect(battleMetrics?.appHeight).toBe('100lvh');
    expect(battleMetrics?.shellTop).toBe(0);
    expect(
      Math.abs((battleMetrics?.htmlBottom ?? 0) - (battleMetrics?.vh ?? 0))
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs((battleMetrics?.bodyBottom ?? 0) - (battleMetrics?.vh ?? 0))
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs((battleMetrics?.rootBottom ?? 0) - (battleMetrics?.vh ?? 0))
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs((battleMetrics?.shellHeight ?? 0) - (battleMetrics?.vh ?? 0))
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs((battleMetrics?.barBottom ?? 0) - (battleMetrics?.vh ?? 0))
    ).toBeLessThanOrEqual(1);
    expect(battleMetrics?.barPaddingBottom).toBe(34);

    // Verify the entire html -> body -> #root -> shell chain follows --app-height overrides
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--app-height', '800px');
    });
    const overrideBottom = await page.evaluate(() => ({
      html: document.documentElement.getBoundingClientRect().bottom,
      body: document.body.getBoundingClientRect().bottom,
      root: document.getElementById('root')?.getBoundingClientRect().bottom ?? -1,
      shell:
        document.querySelector('[data-testid="battle-shell"]')?.getBoundingClientRect().bottom ??
        -1,
      bar:
        document.querySelector('[data-testid="battle-drawer-bar"]')?.getBoundingClientRect()
          .bottom ?? -1,
    }));
    expect(Math.abs(overrideBottom.html - 800)).toBeLessThanOrEqual(1);
    expect(Math.abs(overrideBottom.body - 800)).toBeLessThanOrEqual(1);
    expect(Math.abs(overrideBottom.root - 800)).toBeLessThanOrEqual(1);
    expect(Math.abs(overrideBottom.shell - 800)).toBeLessThanOrEqual(1);
    expect(Math.abs(overrideBottom.bar - 800)).toBeLessThanOrEqual(1);

    await page.evaluate(() => {
      document.documentElement.style.removeProperty('--app-height');
    });

    // Verify Map Editor shell also spans full iPhone 16 height with max-2-row top HUD
    await page.getByTestId('drawer-tab-game').click();
    await page.getByTestId('btn-open-map-editor').click();
    await expect(page.getByTestId('map-editor-screen')).toBeVisible();

    const editorMetrics = await page.evaluate(() => {
      const shell = document.querySelector<HTMLElement>('[data-testid="map-editor-screen"]');
      const bar = document.querySelector<HTMLElement>('[data-testid="editor-drawer-bar"]');
      const stats = document.querySelector<HTMLElement>('[data-testid="editor-hud-stats-row"]');
      if (!shell || !bar || !stats) return null;
      const shellRect = shell.getBoundingClientRect();
      const barRect = bar.getBoundingClientRect();
      const statBadges = Array.from(stats.children).map((el) => el.getBoundingClientRect());
      return {
        vh: window.innerHeight,
        shellHeight: shellRect.height,
        barBottom: barRect.bottom,
        statsTopSpread:
          Math.max(...statBadges.map((r) => r.top)) - Math.min(...statBadges.map((r) => r.top)),
      };
    });
    expect(editorMetrics).not.toBeNull();
    expect(
      Math.abs((editorMetrics?.shellHeight ?? 0) - (editorMetrics?.vh ?? 0))
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs((editorMetrics?.barBottom ?? 0) - (editorMetrics?.vh ?? 0))
    ).toBeLessThanOrEqual(1);
    expect(editorMetrics?.statsTopSpread).toBeLessThanOrEqual(2);
  });

  test('pans all the way to the leftmost column at 2x and 3x zoom on iPhone 16 and lets the user tap column 0', async ({
    page,
    browserName,
  }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto('./');
    await expect(page.getByTestId('battle-canvas')).toBeVisible();
    await dismissWelcomeBannerIfPresent(page);

    const vpBox = await page.getByTestId('battle-viewport').boundingBox();
    expect(vpBox).not.toBeNull();
    if (!vpBox) return;
    const midY = vpBox.y + vpBox.height / 2;

    const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;

    const dragHorizontal = async (fromX: number, toX: number): Promise<void> => {
      if (cdp) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: fromX, y: midY, id: 1 }],
        });
        for (let step = 1; step <= 8; step += 1) {
          const x = fromX + ((toX - fromX) * step) / 8;
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x, y: midY, id: 1 }],
          });
        }
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: [],
        });
        return;
      }
      await page.mouse.move(fromX, midY);
      await page.mouse.down();
      await page.mouse.move(toX, midY, { steps: 10 });
      await page.mouse.up();
    };

    for (const scale of [2, 3] as const) {
      await page.getByTestId(`btn-zoom-${scale}x`).click();

      // Pan all the way to the right edge first
      for (let i = 0; i < 4; i += 1) {
        await dragHorizontal(vpBox.x + vpBox.width - 40, vpBox.x + 40);
      }
      const atRight = await page.evaluate(() => {
        const vp = document.querySelector<HTMLElement>('[data-testid="battle-viewport"]');
        return vp ? { scrollLeft: vp.scrollLeft, max: vp.scrollWidth - vp.clientWidth } : null;
      });
      expect(atRight).not.toBeNull();
      expect(atRight?.scrollLeft).toBeGreaterThan(200);
      expect(Math.abs((atRight?.scrollLeft ?? 0) - (atRight?.max ?? 0))).toBeLessThanOrEqual(2);

      // Pan all the way back to the leftmost column (scrollLeft === 0)
      for (let i = 0; i < 4; i += 1) {
        await dragHorizontal(vpBox.x + 40, vpBox.x + vpBox.width - 40);
      }
      const atLeft = await page.evaluate(() => {
        const vp = document.querySelector<HTMLElement>('[data-testid="battle-viewport"]');
        const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="battle-canvas"]');
        if (!vp || !canvas) return null;
        const vpRect = vp.getBoundingClientRect();
        const cRect = canvas.getBoundingClientRect();
        return {
          scrollLeft: vp.scrollLeft,
          canvasLeft: cRect.left,
          vpLeft: vpRect.left,
          tileW: cRect.width / 12,
          tileH: cRect.height / 9,
          canvasTop: cRect.top,
        };
      });
      expect(atLeft).not.toBeNull();
      expect(atLeft?.scrollLeft).toBe(0);
      expect(atLeft?.canvasLeft).toBeGreaterThanOrEqual(atLeft?.vpLeft ?? 0);

      // Tap Crimson HQ at column 0, row 4 — proving the leftmost column is fully visible and interactive
      if (atLeft) {
        const hqX = atLeft.canvasLeft + 0.5 * atLeft.tileW;
        const hqY = atLeft.canvasTop + 4.5 * atLeft.tileH;
        await page.mouse.click(hqX, hqY);
        await expect(page.getByTestId('hud-terrain-card')).toContainText('HQ');
      }
    }
  });
});
