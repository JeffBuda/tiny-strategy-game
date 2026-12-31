/**
 * Focused Stryker mutation testing gate for the pure tactical core engine (`src/engine/tactics/**`).
 * Uses `vitest.tactics.config.ts` so mutation runs stay fast while enforcing a real break threshold.
 */
import baseConfig from './stryker.config.mjs';

export default {
  ...baseConfig,
  vitest: {
    configFile: 'vitest.tactics.config.ts',
  },
  mutate: [
    'src/engine/tactics/**/*.ts',
    '!src/engine/tactics/**/*.test.ts',
    '!src/engine/tactics/**/*.types.ts',
    '!src/engine/tactics/types.ts',
    '!src/engine/tactics/index.ts',
    '!src/engine/tactics/sha256.ts',
  ],
  incrementalFile: '.stryker-tmp/tactics-incremental.json',
  thresholds: {
    high: 80,
    low: 65,
    break: 65,
  },
};
