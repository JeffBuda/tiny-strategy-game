#!/usr/bin/env node
// Classifies changed files into CI categories so required-check jobs gate heavy steps accurately.

const DOCUMENTATION_GLOBS = ['docs/**', 'screenshots/**', '**/*.md', '.claude/**', '.agents/**'];

const UNIT_TEST_GLOBS = [
  'src/**/*.test.ts',
  'src/**/*.test.tsx',
  'scripts/**/*.test.mjs',
  'src/test/**',
];

const E2E_TEST_GLOBS = ['tests/e2e/**', 'playwright.config.ts', 'playwright.storybook.config.ts'];

const STORYBOOK_GLOBS = [
  'src/stories/**',
  '.storybook/**',
  'src/**/*.stories.ts',
  'src/**/*.stories.tsx',
];

const STORYBOOK_AUDIT_GLOBS = [
  'src/components/**',
  'src/minigames/*/ui/**',
  'src/stories/**',
  'src/index.css',
  'src/**/*.stories.js',
  'src/**/*.stories.jsx',
  'src/**/*.stories.mjs',
  'src/**/*.stories.ts',
  'src/**/*.stories.tsx',
  'src/**/*.mdx',
  '.storybook/**',
  'tests/e2e/storybook-audit.spec.ts',
  'playwright.storybook.config.ts',
  '.github/workflows/storybook-audit.yml',
];

const TOOLING_CONFIG_GLOBS = [
  'app.config.json',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'tsconfig.node.json',
  'vite.config.ts',
  'eslint.config.*',
  '.eslintrc*',
  'eslint-rules/**',
  'knip.json',
  'knip.production.json',
  '.dependency-cruiser.cjs',
  'prettier.config.js',
  'postcss.config.js',
  'pwa-assets.config.ts',
  'stryker.config.mjs',
  '.github/**',
  '.husky/**',
  'scripts/**',
];

const SRC_PREFIX = 'src/';
const ENGINE_PREFIX = 'src/engine/';

export const CATEGORY_NAMES = [
  'application_source',
  'engine_core',
  'unit_tests',
  'e2e_tests',
  'storybook',
  'storybook_audit',
  'tooling_config',
  'documentation',
  'any_code',
];

function globToRegex(glob) {
  let regex = '';
  let i = 0;
  while (i < glob.length) {
    const char = glob[i];
    if (char === '*' && glob[i + 1] === '*') {
      if (i > 0 && glob[i - 1] === '/' && glob[i + 2] === '/') {
        regex += '(?:.*/)?';
        i += 3;
      } else if (i === 0 && glob[i + 2] === '/') {
        regex += '(?:.*/)?';
        i += 3;
      } else {
        regex += '.*';
        i += 2;
      }
    } else if (char === '*') {
      regex += '[^/]*';
      i += 1;
    } else {
      regex += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      i += 1;
    }
  }
  return new RegExp(`^${regex}$`);
}

const compiled = new Map([
  ['documentation', DOCUMENTATION_GLOBS.map(globToRegex)],
  ['unit_tests', UNIT_TEST_GLOBS.map(globToRegex)],
  ['e2e_tests', E2E_TEST_GLOBS.map(globToRegex)],
  ['storybook', STORYBOOK_GLOBS.map(globToRegex)],
  ['storybook_audit', STORYBOOK_AUDIT_GLOBS.map(globToRegex)],
  ['tooling_config', TOOLING_CONFIG_GLOBS.map(globToRegex)],
]);

function matchesAny(file, patterns) {
  return patterns.some((pattern) => pattern.test(file));
}

export function classify(files) {
  const flags = {
    application_source: false,
    engine_core: false,
    unit_tests: false,
    e2e_tests: false,
    storybook: false,
    storybook_audit: false,
    tooling_config: false,
    documentation: false,
  };

  const GLOB_CATEGORIES = [
    'documentation',
    'unit_tests',
    'e2e_tests',
    'storybook',
    'storybook_audit',
    'tooling_config',
  ];

  for (const rawFile of files) {
    const file = rawFile.replace(/\\/g, '/').replace(/\/$/, '');
    if (!file) continue;

    const matched = new Set(GLOB_CATEGORIES.filter((c) => matchesAny(file, compiled.get(c))));
    if (matched.has('unit_tests')) matched.delete('storybook_audit');
    for (const category of matched) flags[category] = true;

    const inSrc = file === 'src' || file.startsWith(SRC_PREFIX);
    const isSrcSource = inSrc && !matched.has('unit_tests') && !matched.has('storybook');
    if (isSrcSource || matched.size === 0) {
      flags.application_source = true;
    }
    if (file.startsWith(ENGINE_PREFIX) && !matched.has('unit_tests') && !matched.has('storybook')) {
      flags.engine_core = true;
    }
  }

  return {
    ...flags,
    any_code:
      flags.application_source ||
      flags.unit_tests ||
      flags.e2e_tests ||
      flags.storybook ||
      flags.storybook_audit ||
      flags.tooling_config,
  };
}

function main() {
  let input = '';
  process.stdin.on('data', (chunk) => {
    input += chunk;
  });
  process.stdin.on('end', () => {
    const files = input
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const result = classify(files);
    for (const name of CATEGORY_NAMES) {
      process.stdout.write(`${name}=${result[name]}\n`);
    }
    const active = CATEGORY_NAMES.filter((name) => result[name]).join(', ') || '(docs-only)';
    process.stderr.write(`classify-changes: ${files.length} file(s) -> ${active}\n`);
  });
}

if (process.argv[1] && /[/\\]classify-changes\.mjs$/.test(process.argv[1])) {
  main();
}
