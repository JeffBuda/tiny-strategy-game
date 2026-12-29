/**
 * Engine functional lint.
 *
 * Scope: TypeScript files under src/engine/ (excluding tests). Enforces copy-on-write
 * pure functional code: no mutation, no `let`, no `this`, no classes.
 */
const functional = require('eslint-plugin-functional').default;

const PLUGINS = { functional };
const ENGINE_FILES = ['src/engine/**/*.ts'];
const TEST_GLOBS = ['**/*.test.{ts,tsx}'];

const budgets = {
  'functional/immutable-data': 'error',
  'functional/no-let': 'error',
  'functional/no-this-expressions': 'error',
  'functional/no-classes': 'error',
};

const blocks = [
  {
    files: ENGINE_FILES,
    ignores: TEST_GLOBS,
    plugins: PLUGINS,
    rules: budgets,
  },
];

module.exports = { blocks };
