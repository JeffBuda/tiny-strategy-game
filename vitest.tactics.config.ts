import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    globals: false,
    environment: 'node',
    include: ['src/engine/tactics/*.test.ts'],
    exclude: ['src/engine/tactics/engineFuzz.test.ts'],
    testTimeout: 15_000,
  },
});
