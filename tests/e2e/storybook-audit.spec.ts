import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const STORY_IDS = [
  'elemental-ui-primitives--default',
  'screens-battlescreen--default',
  'screens-helloworldscreen--default',
  'screens-mapeditorscreen--default',
  'screens-spriterostergallery--default',
  'system-diagnostics-devanddiagnostics--default',
];

const STORYBOOK_IFRAME_RULES = [
  'landmark-one-main',
  'page-has-heading-one',
  'region',
  'label-content-name-mismatch',
];

test.describe('Storybook accessibility audit', () => {
  for (const id of STORY_IDS) {
    test(`story ${id} passes axe-core`, async ({ page }) => {
      await page.goto(`/iframe.html?id=${id}&viewMode=story`);
      await page.locator('#storybook-root > *').first().waitFor({ state: 'visible' });
      await page.evaluate(() => document.fonts.ready);
      const results = await new AxeBuilder({ page })
        .include('#storybook-root')
        .disableRules(STORYBOOK_IFRAME_RULES)
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }
});
