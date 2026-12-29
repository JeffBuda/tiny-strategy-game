#!/usr/bin/env node
/**
 * Mutation-testing target selection for CI (`stryker.config.mjs` is the single source of truth).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GIT_EXECUTABLE } from './guards/shared.mjs';

const MATRIX_ROOTS = ['src/engine', 'src/minigames'];
const TEST_FILE = /\.test\.tsx?$/;

const toPosix = (file) => file.split('\\').join('/').replace(/^\.\//, '');

export function globToRegExp(glob) {
  let source = '';
  for (let i = 0; i < glob.length; i += 1) {
    const char = glob[i];
    if (char === '*' && glob[i + 1] === '*') {
      const slashAfter = glob[i + 2] === '/';
      source += slashAfter ? '(?:.*/)?' : '.*';
      i += slashAfter ? 2 : 1;
    } else if (char === '*') source += '[^/]*';
    else if (char === '?') source += '[^/]';
    else source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`);
}

export function isMutationTarget(file, patterns) {
  const posix = toPosix(file);
  const matches = (pattern) => globToRegExp(pattern).test(posix);
  const includes = patterns.filter((pattern) => !pattern.startsWith('!'));
  const excludes = patterns.filter((pattern) => pattern.startsWith('!')).map((p) => p.slice(1));
  return includes.some(matches) && !excludes.some(matches);
}

export function selectTargets(files, patterns) {
  const targets = files.map(toPosix).filter((file) => isMutationTarget(file, patterns));
  return [...new Set(targets)].sort((a, b) => a.localeCompare(b));
}

function countLines(file) {
  return readFileSync(file, 'utf8').trimEnd().split(/\r?\n/).length;
}

export function matrixTargets(root, patterns) {
  const candidates = MATRIX_ROOTS.filter((dir) => existsSync(path.join(root, dir))).flatMap((dir) =>
    listFiles(root, dir, (file) => file.endsWith('.ts'))
  );
  return selectTargets(candidates, patterns).map((file) => ({
    file,
    lines: countLines(path.join(root, file)),
  }));
}

export function shardName(file) {
  return toPosix(file)
    .replace(/^src\/(?:engine\/)?/, '')
    .replace(/\.tsx?$/, '')
    .split('/')
    .join('__');
}

export const MAX_SHARD_LINES = 600;

export function splitRanges(lineCount, maxLines = MAX_SHARD_LINES) {
  const parts = Math.max(1, Math.ceil(lineCount / maxLines));
  const size = Math.ceil(lineCount / parts);
  return Array.from({ length: parts }, (_, index) => ({
    start: index * size + 1,
    end: Math.min(lineCount, (index + 1) * size),
  }));
}

function shardsFor({ file, lines }) {
  const base = shardName(file);
  const ranges = splitRanges(lines);
  if (ranges.length === 1) return [{ name: base, base, file, mutate: file }];
  return ranges.map(({ start, end }, index) => ({
    name: `${base}.part${index + 1}of${ranges.length}`,
    base,
    file,
    mutate: `${file}:${start}-${end}`,
  }));
}

export function buildMatrix(targets, only = []) {
  const include = targets.flatMap(shardsFor);
  if (only.length === 0) return { include };
  const known = new Set(include.flatMap((shard) => [shard.name, shard.base]));
  const unknown = only.filter((name) => !known.has(name));
  if (unknown.length > 0) {
    throw new Error(`Unknown shard(s): ${unknown.join(', ')}. Known: ${[...known].join(', ')}`);
  }
  return { include: include.filter((s) => only.includes(s.name) || only.includes(s.base)) };
}

function walk(root, dir, accept, found = []) {
  for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(root, rel, accept, found);
    else if (accept(rel)) found.push(rel);
  }
  return found;
}

export function listFiles(root, dir, accept = () => true) {
  return walk(root, dir, accept).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function importSpecifiers(text) {
  const pattern = /(?:from\s*|import\s*\(\s*|mock\s*\(\s*)['"]([^'"]+)['"]/g;
  return [...text.matchAll(pattern)].map((match) => match[1]);
}

function resolveSpecifier(specifier, fromFile) {
  if (specifier.startsWith('@/')) return `src/${specifier.slice(2)}`.replace(/\.tsx?$/, '');
  if (!specifier.startsWith('.')) return null;
  return path.posix.join(path.posix.dirname(fromFile), specifier).replace(/\.tsx?$/, '');
}

export function findDirectTests(root, target) {
  const wanted = toPosix(target).replace(/\.tsx?$/, '');
  return listFiles(root, 'src', (file) => TEST_FILE.test(file)).filter((testFile) => {
    const text = readFileSync(path.join(root, testFile), 'utf8');
    return importSpecifiers(text).some((spec) => resolveSpecifier(spec, testFile) === wanted);
  });
}

export function hashTarget(root, target) {
  const hash = createHash('sha256');
  for (const file of [toPosix(target), ...findDirectTests(root, target)]) {
    hash
      .update(`${file}\0`)
      .update(readFileSync(path.join(root, file)))
      .update('\0');
  }
  return hash.digest('hex');
}

export function changedFiles(root, base) {
  const out = execFileSync(
    GIT_EXECUTABLE,
    ['diff', '--name-only', '--diff-filter=ACMR', `${base}...HEAD`],
    { cwd: root, encoding: 'utf8' }
  );
  return out.split(/\r?\n/).filter(Boolean);
}

function writeOutputs(values) {
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
}

function parseFlags(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      flags[argv[i].slice(2)] = argv[i + 1];
      i += 1;
    } else positional.push(argv[i]);
  }
  return { flags, positional };
}

const csv = (value) =>
  (value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

async function loadPatterns(root) {
  const config = await import(pathToFileURL(path.join(root, 'stryker.config.mjs')).href);
  return config.default.mutate;
}

async function runCommand(command, argv, root) {
  const { flags, positional } = parseFlags(argv);
  const patterns = await loadPatterns(root);
  if (command === 'matrix') {
    const matrix = buildMatrix(matrixTargets(root, patterns), csv(flags.only));
    writeOutputs({ matrix: JSON.stringify(matrix), count: matrix.include.length });
    return JSON.stringify(matrix);
  }
  if (command === 'changed') {
    const candidates = flags.files
      ? csv(flags.files)
      : changedFiles(root, flags.base ?? 'origin/main');
    const targets = selectTargets(candidates, patterns);
    writeOutputs({ files: targets.join(','), count: targets.length });
    return targets.join('\n');
  }
  if (command === 'hash') {
    if (!positional[0]) throw new Error('usage: hash <file>');
    const hash = hashTarget(root, positional[0]);
    writeOutputs({ hash });
    return hash;
  }
  throw new Error('usage: mutation-targets.mjs <matrix|changed|hash> [options]');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  runCommand(process.argv[2], process.argv.slice(3), root)
    .then((text) => {
      if (text) console.log(text);
    })
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}
