/**
 * Portability boundaries shared by eslint.config.js and tests.
 * Portable layers (engine, utils, pure lib helpers, shared elements) must not touch
 * browser/DOM globals; platform adapters live in src/hooks, src/app, and the named
 * adapter modules of src/lib.
 */

const PORTABLE_GLOBALS = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'XMLHttpRequest',
  'WebSocket',
  'fetch',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'Date',
  'performance',
  'crypto',
  'Intl',
];

const TIMER_GLOBALS = [
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'setTimeout',
  'setInterval',
];

/** Lib modules that form the web platform seam (persistence, SW, device info, console capture). */
const LIB_PLATFORM_ADAPTERS = [
  'src/lib/persistence.ts',
  'src/lib/logStorage.ts',
  'src/lib/deviceInfo.ts',
  'src/lib/frameSource.ts',
  'src/lib/registerServiceWorker.ts',
  'src/lib/debugLog.ts',
  'src/lib/iosInstall.ts',
  'src/lib/shareOrDownload.ts',
  'src/lib/secureRandom.ts',
];

const banGlobal = (name) => ({
  name,
  message: TIMER_GLOBALS.includes(name)
    ? `${name} is not allowed in portable layers: use FrameSource from src/lib/frameSource.ts, and let the engine own time.`
    : `${name} is not allowed in portable layers: browser/DOM APIs belong in hooks, app, or a lib platform adapter.`,
});

const TESTS = ['src/**/*.test.{ts,tsx}'];

const blocks = [
  {
    files: ['src/engine/**/*.ts', 'src/utils/**/*.{ts,tsx}'],
    ignores: TESTS,
    rules: {
      'no-param-reassign': ['error', { props: true }],
      'no-restricted-globals': ['error', ...PORTABLE_GLOBALS.map(banGlobal)],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message:
            'Math.random() is banned project-wide. Use createPrng() from src/engine/prng.ts for deterministic randomness.',
        },
        {
          object: 'window',
          property: 'setInterval',
          message:
            'window.setInterval is banned due to iOS Safari background throttling. Game time flows only through TICK actions from useCentralizedTick.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react-dom',
              message: 'react-dom is not allowed in portable engine/utils layers.',
            },
          ],
          patterns: [
            { group: ['react-dom/*'], message: 'react-dom is not allowed in engine/utils.' },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'CallExpression[callee.property.name=/^(push|pop|splice|shift|unshift|sort|reverse)$/]',
          message:
            'Portable functions must be pure and immutable. Use spread copies or .toSorted() instead of mutating arrays in place.',
        },
      ],
    },
  },
  {
    files: ['src/lib/**/*.{ts,tsx}'],
    ignores: [...TESTS, ...LIB_PLATFORM_ADAPTERS],
    rules: {
      'no-restricted-globals': ['error', ...PORTABLE_GLOBALS.map(banGlobal)],
    },
  },
];

const elementBlocks = [
  {
    files: ['src/components/elements/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-globals': ['error', ...PORTABLE_GLOBALS.map(banGlobal)],
    },
  },
];

module.exports = { blocks, elementBlocks, LIB_PLATFORM_ADAPTERS, PORTABLE_GLOBALS };
