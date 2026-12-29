import { defineConfig } from '@playwright/test';
import base, { BASE_USE } from './playwright.config';

const STORYBOOK_URL = `http://localhost:${process.env.STORYBOOK_PORT ?? '6006'}`;
const AUDIT_MATCH = ['tests/e2e/storybook-audit.spec.ts'];

export default defineConfig({
  ...base,
  use: { ...BASE_USE, baseURL: STORYBOOK_URL },
  timeout: 180_000,
  expect: { timeout: 10_000 },
  globalTimeout: 15 * 60_000,
  projects: [
    {
      name: 'chromium-storybook-audit',
      use: { ...BASE_USE, browserName: 'chromium', baseURL: STORYBOOK_URL },
      testMatch: AUDIT_MATCH,
    },
    {
      name: 'webkit-storybook-audit',
      use: { ...BASE_USE, browserName: 'webkit', baseURL: STORYBOOK_URL },
      testMatch: AUDIT_MATCH,
    },
  ],
  webServer: {
    command: `npm run storybook -- --ci -p ${process.env.STORYBOOK_PORT ?? '6006'}`,
    url: STORYBOOK_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
