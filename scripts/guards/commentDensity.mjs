import { existsSync } from 'node:fs';
import { isTestFile, listFiles, readText } from './shared.mjs';

const TARGET_DIRS = ['src/engine', 'src/lib/debugConsole'];
const BANNED_MARKERS = /\b(TODO|FIXME|XXX)\b/;
const MAX_COMMENT_RATIO = 0.45;
const MIN_LINES_FOR_RATIO = 40;

export function analyzeComments(source) {
  const lines = source.split('\n');
  let commentLines = 0;
  let codeLines = 0;
  const markers = [];
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed === '') continue;
    const isComment =
      trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*');
    if (isComment) {
      commentLines += 1;
      const hit = BANNED_MARKERS.exec(trimmed);
      if (hit) markers.push({ line: i + 1, marker: hit[1] });
    } else {
      codeLines += 1;
    }
  }
  const total = commentLines + codeLines;
  const ratio = total > 0 ? commentLines / total : 0;
  return { commentLines, codeLines, total, ratio, markers };
}

export function runCommentDensity() {
  const problems = [];
  for (const dir of TARGET_DIRS) {
    if (!existsSync(dir)) continue;
    const files = listFiles(dir, (file) => /\.tsx?$/.test(file) && !isTestFile(file));
    for (const file of files) {
      const analysis = analyzeComments(readText(file));
      for (const hit of analysis.markers) {
        problems.push(`${file}:${hit.line} contains ${hit.marker} comment (open an issue instead)`);
      }
      if (analysis.total >= MIN_LINES_FOR_RATIO && analysis.ratio > MAX_COMMENT_RATIO) {
        problems.push(
          `${file} comment ratio is ${(analysis.ratio * 100).toFixed(0)}% (max ${(MAX_COMMENT_RATIO * 100).toFixed(0)}%)`
        );
      }
    }
  }
  return problems;
}
