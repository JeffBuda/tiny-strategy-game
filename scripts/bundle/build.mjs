// Builds one deliverable bundle: the game PWA and Storybook under one base path and storage namespace.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { CHANNELS } from './bundleSpec.mjs';
import { checkBundle } from './check.mjs';

const DIST = 'dist';

function run(command, args, env) {
  console.log(`\n$ ${[command, ...args].join(' ')}`);
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...env },
  });
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(' ')} failed (${result.status})`);
}

function gitSha() {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' });
  return process.env.GITHUB_SHA ?? result.stdout.trim();
}

function parseOptions() {
  const { values } = parseArgs({
    options: {
      channel: { type: 'string' },
      source: { type: 'string', default: 'main' },
      version: { type: 'string' },
      base: { type: 'string' },
      'site-base': { type: 'string' },
      ns: { type: 'string', default: '' },
      origin: { type: 'string', default: 'http://localhost' },
      sha: { type: 'string' },
      'released-at': { type: 'string' },
      prerelease: { type: 'string', default: 'false' },
      out: { type: 'string' },
    },
  });
  if (!CHANNELS.includes(values.channel) || !values.version || !values.base || !values.out) {
    throw new Error(
      'usage: build.mjs --channel=<dev|evergreen|snapshot> --version=<v> --base=<base> --out=<dir> [--site-base --ns --origin --sha --source --released-at --prerelease]'
    );
  }
  return { ...values, siteBase: values['site-base'] ?? values.base, sha: values.sha ?? gitSha() };
}

function buildParts(options) {
  const env = {
    BUNDLE_BASE: options.base,
    VITE_STORAGE_NS: options.ns,
    VITE_APP_VERSION: options.source === 'release' ? options.version : '',
  };
  for (const dir of [DIST, 'storybook-static']) {
    rmSync(dir, { recursive: true, force: true });
  }
  run('npm', ['run', 'build'], env);
  run('npm', ['run', 'build-storybook'], env);
  cpSync('storybook-static', join(DIST, 'storybook'), { recursive: true });
}

function writeMetadata(options) {
  const metadata = {
    schema: 1,
    channel: options.channel,
    source: options.source,
    version: options.version,
    sha: options.sha,
    builtAt: new Date().toISOString(),
    base: options.base,
    storageNs: options.ns,
    prerelease: options.prerelease === 'true',
    ...(options['released-at'] ? { releasedAt: options['released-at'] } : {}),
  };
  writeFileSync(join(DIST, 'bundle.json'), `${JSON.stringify(metadata, null, 2)}\n`);
}

function main() {
  const options = parseOptions();
  buildParts(options);
  writeMetadata(options);
  const problems = checkBundle(DIST, { base: options.base, siteBase: options.siteBase });
  for (const problem of problems) console.error(`FAIL ${problem}`);
  if (problems.length > 0)
    throw new Error(`bundle check failed with ${problems.length} problem(s)`);
  rmSync(options.out, { recursive: true, force: true });
  mkdirSync(join(options.out, '..'), { recursive: true });
  renameSync(DIST, options.out);
  console.log(
    `\nbundle ready: ${options.out} (${options.channel} ${options.version} at ${options.base})`
  );
}

main();
