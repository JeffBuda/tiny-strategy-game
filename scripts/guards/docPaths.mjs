import { existsSync } from 'node:fs';
import { readText } from './shared.mjs';

export const DOCS_WITH_PATHS = [
  'README.md',
  'CLAUDE.md',
  'docs/FORKING.md',
  'docs/ARCHITECTURE.md',
  'docs/VERSIONED_HOSTING.md',
  'docs/MUTATION_TESTING.md',
  '.claude/skills/new-minigame/SKILL.md',
];

export const PLANNED_PATHS = [];

const PATH_IN_CODE = /`((?:src|docs|scripts|tests)\/[^`\s]+)`/g;
const trimTail = (path) => {
  let end = path.length;
  while (end > 0 && '.,;:)'.includes(path.charAt(end - 1))) end--;
  while (end > 0 && path.charAt(end - 1) === '/') end--;
  return path.slice(0, end);
};
const isConcrete = (path) => !/[<>*{}()|]/.test(path);

export function namedPaths(text) {
  return [...text.matchAll(PATH_IN_CODE)].map((match) => trimTail(match[1])).filter(isConcrete);
}

const isPlanned = (path) =>
  PLANNED_PATHS.some((planned) => path === planned || path.startsWith(`${planned}/`));

export function missingPaths(text, exists = existsSync) {
  return [...new Set(namedPaths(text))].filter((path) => !isPlanned(path) && !exists(path));
}

export function runDocPaths() {
  return DOCS_WITH_PATHS.flatMap((doc) =>
    missingPaths(readText(doc)).map((path) => `${doc} names ${path}, which does not exist`)
  );
}
