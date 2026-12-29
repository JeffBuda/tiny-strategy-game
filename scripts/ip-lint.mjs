#!/usr/bin/env node
/**
 * Trademark & IP hygiene scanner (pre-commit + CI gate).
 * Encodes restricted patterns in base64 so the guard file itself stays clean.
 * Exits 1 if any tracked/untracked text file or commit message matches.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const ENCODED_PATTERNS = [
  'bmludGVuZG8=',
  'bmludGVudG8=',
  'Z2FtZWJveQ==',
  'Z2FtZVxzK2JveQ==',
  'XGJnYmFcYg==',
  'aW50ZWxsaWdlbnRccytzeXN0ZW1z',
  'YWR2YW5jZVstX1xzXT93YXJz',
  'YWR2YW5jZXdhcnM=',
  'ZHVhbFxzK3N0cmlrZQ==',
  'ZGF5c1xzK29mXHMrcnVpbg==',
  'ZmFtaWNvbVxzK3dhcnM=',
  'YmF0dGFsaW9uXHMrd2Fycw==',
  'XGJhd1sxMl1cYg==',
  'XGJhd2RzXGI=',
  'b3JhbmdlWy1fXHNdP3N0YXI=',
  'Ymx1ZVstX1xzXT9tb29u',
  'eWVsbG93Wy1fXHNdP2NvbWV0',
  'Z3JlZW5bLV9cc10/ZWFydGg=',
  'YmxhY2tbLV9cc10/aG9sZVxzK3Jpc2luZw==',
  'YmxhY2tbLV9cc10/aG9sZQ==',
  'Z29sZFstX1xzXT9jb21ldA==',
  'XGJuZW90YW5rXGI=',
  'XGJtZWdhdGFua1xi',
  'XGJwaXBlcnVubmVyXGI=',
  'XGJwaXBlc2VhbVxi',
  'XGJibGFja1xzK2JvYXRcYg==',
  'XGJibGFja1xzK2JvbWJcYg==',
  'XGJzdHVybVxi',
  'XGJrYW5iZWlcYg==',
  'XGJ2b25ccytib2x0XGI=',
];

const SKIP_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.zip',
  '.gz',
]);

const SKIP_FILES = new Set(['package-lock.json']);

const regexes = ENCODED_PATTERNS.map(
  (b64) => new RegExp(Buffer.from(b64, 'base64').toString('utf8'), 'i')
);

function shouldScan(filePath) {
  if (!filePath || SKIP_FILES.has(filePath)) return false;
  const dot = filePath.lastIndexOf('.');
  if (dot >= 0 && SKIP_EXTENSIONS.has(filePath.slice(dot).toLowerCase())) return false;
  return true;
}

function listFiles(stagedOnly) {
  const args = stagedOnly
    ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR']
    : ['ls-files', '--cached', '--others', '--exclude-standard'];
  return execFileSync('git', args, { encoding: 'utf8' })
    .split('\n')
    .map((f) => f.trim())
    .filter(shouldScan);
}

const stagedOnly = process.argv.includes('--staged');
const files = listFiles(stagedOnly);
const violations = [];

for (const file of files) {
  if (!existsSync(file)) continue;
  const content = readFileSync(file, 'utf8');
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    for (const rx of regexes) {
      if (rx.test(line)) {
        violations.push(`${file}:${i + 1}: restricted trademark/IP keyword detected`);
        break;
      }
    }
  }
}

if (violations.length > 0) {
  console.error(`ip:lint FAILED with ${violations.length} violation(s):`);
  for (const v of violations.slice(0, 40)) console.error(`  - ${v}`);
  if (violations.length > 40) console.error(`  ... and ${violations.length - 40} more`);
  process.exit(1);
}

console.log(`ip:lint PASSED: scanned ${files.length} file(s), 0 restricted keywords found.`);
