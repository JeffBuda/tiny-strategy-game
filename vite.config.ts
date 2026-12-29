import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';
import { VitePWA } from 'vite-plugin-pwa';
import { resolveBundleBase } from './src/lib/bundleBase.ts';
import {
  PWA_BASE_PATH,
  buildPwaManifest,
  navigateFallbackDenylist,
} from './src/lib/pwaManifest.ts';
import { currentVersion } from './scripts/version/derivedVersion.mjs';

const coverageRun = process.argv.includes('--coverage');
const partialCoverageRun = process.env.VITEST_PARTIAL_COVERAGE === '1';

const base = resolveBundleBase(
  process.env.BUNDLE_BASE,
  process.env.NODE_ENV === 'production' ? PWA_BASE_PATH : '/'
);

const appVersion =
  process.env.VITE_APP_VERSION?.trim() ||
  currentVersion({ cwd: import.meta.dirname, fallbackToBaseline: true });

const COVERAGE_FLOORS = {
  'src/engine/**': { lines: 90, branches: 85 },
  'src/minigames/*/{sim,def,constants}.ts': { lines: 95, branches: 90 },
};

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: buildPwaManifest(base),
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: `${base}index.html`,
        navigateFallbackDenylist: navigateFallbackDenylist(base),
        // Preserve precaches of sibling channels (dev/, prod/<version>/) under the same origin.
        cleanupOutdatedCaches: false,
      },
      devOptions: { enabled: false },
    }),
  ],
  base,
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion),
  },
  build: {
    outDir: 'dist',
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    globals: false,
    env: { COVERAGE_RUN: coverageRun ? '1' : '' },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/**/*.stories.{ts,tsx}',
        'src/main.tsx',
        'src/vite-env.d.ts',
        'src/test/**',
      ],
      reportOnFailure: true,
      thresholds: partialCoverageRun ? undefined : COVERAGE_FLOORS,
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.mjs'],
          exclude: [
            'src/app/**/*.test.tsx',
            'src/components/**/*.test.tsx',
            'src/App*.test.tsx',
            'src/hooks/**/*.test.tsx',
            'src/minigames/**/*.test.tsx',
            'src/stories/**/*.test.tsx',
          ],
          testTimeout: 30_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'jsdom',
          environment: 'jsdom',
          include: [
            'src/app/**/*.test.tsx',
            'src/components/**/*.test.tsx',
            'src/App*.test.tsx',
            'src/hooks/**/*.test.tsx',
            'src/minigames/**/*.test.tsx',
            'src/stories/**/*.test.tsx',
          ],
          setupFiles: ['src/test/setupDom.ts'],
          testTimeout: 15_000,
        },
      },
    ],
  },
});
