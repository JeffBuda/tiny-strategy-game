import { defineConfig, devices } from '@playwright/test';
import appConfig from './app.config.json' with { type: 'json' };

export const BASE_USE = {
  ...devices['iPhone 14'],
  headless: true,
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  trace: 'on-first-retry',
  screenshot: 'only-on-failure',
  video: 'on-first-retry',
} as const;

const APP_PORT = process.env.E2E_PORT ?? '4173';
const APP_URL = `http://localhost:${APP_PORT}/${appConfig.slug}/`;
const APP_MATCH = [
  'tests/e2e/hello-world.spec.ts',
  'tests/e2e/debug-console.spec.ts',
  'tests/e2e/debug-logging.spec.ts',
  'tests/e2e/dev-menu-version.spec.ts',
  'tests/e2e/layout-and-a11y.spec.ts',
  'tests/e2e/tactical-gameplay.spec.ts',
  'tests/e2e/missile-silo.spec.ts',
  'tests/e2e/map-editor-bridge.spec.ts',
  'tests/e2e/mobile-touch-smoke.spec.ts',
  'tests/e2e/visual-regression.spec.ts',
];

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  maxFailures: process.env.CI ? 5 : undefined,
  workers: process.env.CI ? 3 : undefined,
  reporter: process.env.CI
    ? [['list']]
    : [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  timeout: process.env.CI ? 60_000 : 30_000,
  globalTimeout: process.env.CI ? 10 * 60_000 : 0,
  expect: { timeout: 5_000 },
  use: { ...BASE_USE, baseURL: APP_URL },
  projects: [
    {
      name: 'chromium-app-ci',
      use: { ...BASE_USE, browserName: 'chromium', baseURL: APP_URL },
      testMatch: APP_MATCH,
    },
    {
      name: 'webkit-app-ci',
      use: { ...BASE_USE, browserName: 'webkit', baseURL: APP_URL },
      testMatch: APP_MATCH,
    },
  ],
  webServer: {
    command: `npx vite preview --port ${APP_PORT} --strictPort`,
    url: APP_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
