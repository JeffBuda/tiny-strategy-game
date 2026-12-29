/**
 * Pure shell-style command tokenizer supporting single and double quoted arguments.
 */
export interface ParsedCommandLine {
  readonly name: string;
  readonly args: readonly string[];
  readonly raw: string;
}

export function tokenizeCommandLine(line: string): readonly string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaping = false;
  let hasToken = false;

  for (const ch of line.trim()) {
    if (escaping) {
      current += ch;
      escaping = false;
      hasToken = true;
    } else if (ch === '\\' && quote !== "'") {
      escaping = true;
      hasToken = true;
    } else if (quote !== null) {
      if (ch === quote) quote = null;
      else current += ch;
    } else if ((ch === '"' || ch === "'") && !hasToken) {
      quote = ch;
      hasToken = true;
    } else if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current);
        current = '';
        hasToken = false;
      }
    } else {
      current += ch;
      hasToken = true;
    }
  }
  if (hasToken) tokens.push(current);
  return tokens;
}

export function parseCommandLine(line: string): ParsedCommandLine | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const [rawName = '', ...args] = tokenizeCommandLine(trimmed);
  if (!rawName) return null;
  return {
    name: rawName.toLowerCase(),
    args,
    raw: trimmed,
  };
}
