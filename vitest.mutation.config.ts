import path from 'path';
import { defineConfig } from 'vitest/config';

/**
 * Fast deterministic unit-test Vitest config for Stryker mutation runs (`stryker.config.mjs`).
 * Excludes multi-second fuzz/soak suites that run in `npm test` / CI `Engine & Fuzz Tests`.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    globals: false,
    environment: 'node',
    include: ['src/engine/**/*.test.ts', 'src/minigames/**/*.test.ts'],
    exclude: [
      'src/engine/aiSoak.test.ts',
      'src/engine/islandStraitSolver.test.ts',
      'src/engine/sessionFuzz.test.ts',
      'src/engine/tactics/engineFuzz.test.ts',
      'src/engine/tutorials/tutorialSolvers.test.ts',
    ],
    testTimeout: 15_000,
  },
});
