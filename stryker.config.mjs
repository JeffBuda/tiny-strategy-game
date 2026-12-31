/**
 * Stryker mutation testing configuration for pure game logic (`src/engine/` and `src/minigames/`).
 */
export default {
  testRunner: 'vitest',
  vitest: {
    configFile: 'vitest.mutation.config.ts',
  },
  mutate: [
    'src/engine/**/*.ts',
    '!src/engine/**/*.test.ts',
    '!src/engine/**/*.types.ts',
    'src/minigames/**/*.ts',
    '!src/minigames/**/*.test.ts',
    '!src/minigames/**/types.ts',
    '!src/minigames/**/golden.ts',
    '!src/minigames/**/ui/**',
  ],
  incremental: true,
  incrementalFile: '.stryker-tmp/incremental.json',
  reporters: ['clear-text', 'progress'],
  thresholds: {
    high: 80,
    low: 65,
    break: 65,
  },
  dryRunTimeoutMinutes: 15,
  concurrency: Math.max(1, Math.floor((navigator?.hardwareConcurrency ?? 4) / 2)),
  ignoreStatic: true,
  tempDirName: '.stryker-tmp',
  coverageAnalysis: 'perTest',
  logLevel: 'info',
};
