import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactRefresh from 'eslint-plugin-react-refresh';
import boundaries from 'eslint-plugin-boundaries';
import vitest from 'eslint-plugin-vitest';
import globals from 'globals';
import eslintConfigPrettier from 'eslint-config-prettier';
import noDuplicateComponentNames from './eslint-rules/no-duplicate-component-names.cjs';
import noSetStateInRender from './eslint-rules/no-setstate-in-render.cjs';
import noEslintDisableWithoutReason from './eslint-rules/no-eslint-disable-without-reason.cjs';
import noRawHtmlControlsInScreens from './eslint-rules/no-raw-html-controls-in-screens.cjs';
import announcerOwnership from './eslint-rules/announcer-ownership.cjs';
import minigameDeterminism from './eslint-rules/minigameDeterminism.cjs';
import minigameUiBans from './eslint-rules/minigameUiBans.cjs';
import portability from './eslint-rules/portableLayers.cjs';
import noSyntheticClicks from './eslint-rules/no-synthetic-clicks.cjs';
import engineFunctionalLint from './eslint-rules/engineFunctional.cjs';

const SHELL_LAYERS = ['hooks', 'components', 'stories'];

const mayNotImport = (from, types) => ({
  from: { element: { type: from } },
  disallow: { to: { element: { types } } },
});

const testsMayImport = (from, types) => ({
  from: { element: { type: from }, file: { categories: 'test' } },
  allow: { to: { element: { types } } },
});

export default tseslint.config(
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    ignores: [
      'dist',
      'coverage',
      'storybook-static',
      'node_modules',
      'playwright-report',
      'test-results',
      'dev-dist',
      'bundles',
      'site',
      'downloads',
      '*.config.*',
      '.storybook',
      '.stryker-tmp',
    ],
  },
  {
    extends: [
      js.configs.recommended,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: { jsx: true },
        projectService: true,
      },
    },
    plugins: {
      react,
      'react-hooks': reactHooks,
      'jsx-a11y': jsxA11y,
      'react-refresh': reactRefresh,
      boundaries,
      'no-duplicate-component-names': {
        rules: { 'no-duplicate-component-names': noDuplicateComponentNames },
      },
      'no-setstate-in-render': {
        rules: { 'no-setstate-in-render': noSetStateInRender },
      },
      'no-eslint-disable-without-reason': {
        rules: { 'no-eslint-disable-without-reason': noEslintDisableWithoutReason },
      },
      'no-raw-html-controls-in-screens': {
        rules: { 'no-raw-html-controls-in-screens': noRawHtmlControlsInScreens },
      },
      'announcer-ownership': {
        rules: { 'announcer-ownership': announcerOwnership },
      },
    },
    settings: {
      react: { version: '19.3' },
      'import/resolver': {
        typescript: { alwaysTryTypes: true },
      },
      'boundaries/elements': [
        { type: 'app', pattern: 'src/app/**' },
        { type: 'tactics-barrel', pattern: 'src/engine/tactics/index.ts', mode: 'full' },
        { type: 'tactics-internal', pattern: 'src/engine/tactics/**', mode: 'full' },
        { type: 'engine', pattern: 'src/engine/**' },
        { type: 'game', pattern: 'src/game/**' },
        { type: 'art', pattern: 'src/art/**' },
        { type: 'minigame-host', pattern: 'src/minigames/host/**' },
        { type: 'minigame-kit', pattern: 'src/minigames/kit/**' },
        { type: 'minigame-ui', pattern: 'src/minigames/**/ui/**' },
        { type: 'minigames', pattern: 'src/minigames/**' },
        { type: 'lib', pattern: 'src/lib/**' },
        { type: 'utils', pattern: 'src/utils/**' },
        { type: 'hooks', pattern: 'src/hooks/**' },
        { type: 'components', pattern: 'src/components/**' },
        { type: 'stories', pattern: 'src/stories/**' },
        { type: 'test-support', pattern: 'src/test/**' },
        { type: 'e2e', pattern: 'tests/e2e/**' },
      ],
      'boundaries/files': [
        { category: 'test', pattern: 'src/**/*.test.{ts,tsx}' },
        {
          category: 'minigame-list',
          pattern: ['src/minigames/index.ts', 'src/minigames/ui.index.ts'],
        },
        { category: 'entry', pattern: ['src/App.tsx', 'src/main.tsx'] },
        { category: 'engine-types', pattern: ['src/engine/**/*.types.ts'] },
        { category: 'engine-constants', pattern: 'src/engine/constants.ts' },
        { category: 'engine-commands', pattern: 'src/engine/commands.ts' },
        { category: 'game-reducer', pattern: 'src/game/gameReducer.ts' },
        {
          category: 'shared-ui-primitives',
          pattern: ['src/components/elements/**', 'src/components/ui/**'],
        },
      ],
    },
    rules: {
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      'react-refresh/only-export-components': ['error', { allowConstantExport: true }],
      'react/jsx-key': 'error',
      'react/jsx-no-duplicate-props': 'error',
      'react/no-unstable-nested-components': 'error',
      'react/self-closing-comp': 'error',
      'react/jsx-no-leaked-render': 'error',
      'react-hooks/config': 'error',
      'react-hooks/error-boundaries': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'react-hooks/gating': 'error',
      'react-hooks/globals': 'error',
      'react-hooks/immutability': 'error',
      'react-hooks/incompatible-library': 'error',
      'react-hooks/preserve-manual-memoization': 'error',
      'react-hooks/purity': 'error',
      'react-hooks/refs': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/set-state-in-effect': 'error',
      'react-hooks/set-state-in-render': 'error',
      'react-hooks/static-components': 'error',
      'react-hooks/unsupported-syntax': 'error',
      'react-hooks/use-memo': 'error',
      'react-hooks/void-use-memo': 'error',
      'jsx-a11y/alt-text': 'error',
      'jsx-a11y/aria-props': 'error',
      'jsx-a11y/aria-role': 'error',
      'jsx-a11y/no-autofocus': 'error',
      'jsx-a11y/click-events-have-key-events': 'error',
      'jsx-a11y/no-static-element-interactions': 'error',
      'no-duplicate-imports': 'error',
      'no-duplicate-component-names/no-duplicate-component-names': 'error',
      'no-setstate-in-render/no-setstate-in-render': 'error',
      'no-eslint-disable-without-reason/no-eslint-disable-without-reason': 'error',
      'no-raw-html-controls-in-screens/no-raw-html-controls-in-screens': 'error',
      'announcer-ownership/announcer-ownership': [
        'error',
        {
          allow: [
            'src/components/layout/PwaUpdateBanner.tsx',
            'src/components/layout/AppErrorBoundary.tsx',
            'src/components/layout/drawer/ConsoleTab.tsx',
            'src/components/elements/ProgressMeter.tsx',
            'src/components/ui/progress.tsx',
          ],
        },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true, allowBoolean: true },
      ],
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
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
      'boundaries/no-unknown-files': 'off',
      'boundaries/dependencies': [
        'error',
        {
          default: 'allow',
          policies: [
            // Standalone tactical engine: zero imports from shell, app, art, lib, game, or minigames
            mayNotImport('tactics-internal', [
              ...SHELL_LAYERS,
              'app',
              'game',
              'art',
              'lib',
              'utils',
              'engine',
              'minigames',
              'minigame-host',
              'minigame-ui',
              'minigame-kit',
            ]),
            mayNotImport('tactics-barrel', [
              ...SHELL_LAYERS,
              'app',
              'game',
              'art',
              'lib',
              'utils',
              'engine',
              'minigames',
              'minigame-host',
              'minigame-ui',
              'minigame-kit',
            ]),
            testsMayImport('tactics-internal', ['test-support']),
            // Hard barrel boundary: nothing outside src/engine/tactics/ may deep-import internal modules
            {
              from: {
                element: {
                  types: [
                    'app',
                    'engine',
                    'game',
                    'art',
                    'lib',
                    'utils',
                    'hooks',
                    'components',
                    'stories',
                    'minigames',
                    'minigame-host',
                    'minigame-ui',
                    'minigame-kit',
                  ],
                },
              },
              disallow: { to: { element: { type: 'tactics-internal' } } },
            },
            // UI components may only import TypeScript types from the tactical engine barrel, never runtime functions
            {
              from: { element: { type: 'components' } },
              disallow: { to: { element: { type: 'tactics-barrel' }, importKind: 'value' } },
            },
            mayNotImport('engine', [
              ...SHELL_LAYERS,
              'app',
              'game',
              'minigames',
              'minigame-host',
              'minigame-ui',
              'minigame-kit',
            ]),
            testsMayImport('engine', ['minigames', 'minigame-kit', 'game', 'test-support']),
            mayNotImport('game', [...SHELL_LAYERS, 'app']),
            testsMayImport('game', ['test-support']),
            mayNotImport('lib', [
              'hooks',
              'components',
              'app',
              'stories',
              'game',
              'minigames',
              'minigame-host',
              'minigame-ui',
            ]),
            testsMayImport('lib', ['test-support']),
            mayNotImport('minigames', [...SHELL_LAYERS, 'app', 'game']),
            testsMayImport('minigames', ['test-support']),
            mayNotImport('minigame-kit', [
              'engine',
              ...SHELL_LAYERS,
              'app',
              'game',
              'lib',
              'minigames',
              'minigame-host',
              'minigame-ui',
            ]),
            mayNotImport('hooks', ['stories', 'app']),
            mayNotImport('components', ['app', 'stories']),
            {
              from: { element: { type: 'components' } },
              disallow: { to: { element: { type: 'engine' } } },
            },
            {
              from: { element: { type: 'components' } },
              allow: {
                to: {
                  element: { type: 'engine' },
                  file: { categories: ['engine-types', 'engine-constants', 'engine-commands'] },
                },
              },
            },
            testsMayImport('components', ['engine', 'game', 'test-support', 'minigames']),
            testsMayImport('hooks', ['engine', 'game', 'test-support']),
            testsMayImport('app', ['test-support']),
          ],
        },
      ],
      'max-lines-per-function': ['error', { max: 200, skipBlankLines: true, skipComments: true }],
      complexity: ['error', 20],
      'max-depth': ['error', 5],
    },
  },
  // Tighter component budgets
  {
    files: ['src/components/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}', 'src/stories/**'],
    rules: {
      'max-lines-per-function': ['error', { max: 150, skipBlankLines: true, skipComments: true }],
      complexity: ['error', 10],
      'max-depth': ['error', 4],
    },
  },
  // Storybook demo files
  {
    files: ['src/stories/**/*.stories.{ts,tsx}'],
    rules: {
      'max-lines-per-function': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
      complexity: ['error', 30],
      'max-depth': ['error', 6],
      'react-refresh/only-export-components': 'off',
    },
  },
  // Vitest unit tests
  {
    files: ['src/**/*.test.{ts,tsx}'],
    plugins: { vitest },
    rules: {
      'max-lines-per-function': 'off',
      complexity: 'off',
      'max-depth': 'off',
      'vitest/expect-expect': 'error',
      'vitest/no-disabled-tests': 'error',
      'vitest/no-focused-tests': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/unbound-method': 'off',
    },
  },
  // Playwright E2E tests
  {
    files: ['tests/e2e/**/*.ts'],
    plugins: {
      'no-synthetic-clicks': {
        rules: { 'no-synthetic-clicks': noSyntheticClicks },
      },
    },
    rules: {
      'max-lines-per-function': 'off',
      complexity: 'off',
      'max-depth': 'off',
      'no-synthetic-clicks/no-synthetic-clicks': 'error',
    },
  },
  // Portable layers, engine functional rules, minigame determinism, and UI timer bans
  ...portability.blocks,
  ...engineFunctionalLint.blocks,
  ...minigameDeterminism.blocks,
  ...minigameUiBans.blocks,
  ...portability.elementBlocks,
  // Node scripts
  {
    files: ['scripts/**/*.{js,mjs}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.node,
      sourceType: 'module',
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  eslintConfigPrettier
);
