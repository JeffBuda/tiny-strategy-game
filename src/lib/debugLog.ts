/**
 * Structured in-app diagnostic log ring buffer with category filtering.
 */

export type DebugLogCategory = 'engine' | 'console' | 'pwa' | 'ui' | 'other';

export type DebugLogFilter = DebugLogCategory | 'all';

export const DEBUG_LOG_FILTER_OPTIONS: readonly { value: DebugLogFilter; label: string }[] = [
  { value: 'all', label: 'All logs' },
  { value: 'engine', label: 'Engine' },
  { value: 'console', label: 'Console' },
  { value: 'pwa', label: 'PWA' },
  { value: 'ui', label: 'UI' },
  { value: 'other', label: 'Other' },
];

export interface DebugLogEntry {
  readonly id: number;
  readonly timestampMs: number;
  readonly label: string;
  readonly text: string;
  readonly category?: DebugLogCategory;
}

export function debugEntryCategory(entry: DebugLogEntry): DebugLogCategory {
  if (entry.category) return entry.category;
  if (entry.label === 'engine') return 'engine';
  if (entry.label === 'console') return 'console';
  if (entry.label === 'pwa') return 'pwa';
  if (entry.label === 'ui') return 'ui';
  return 'other';
}

export function filterDebugLog(
  log: readonly DebugLogEntry[],
  filter: DebugLogFilter
): readonly DebugLogEntry[] {
  if (filter === 'all') return log;
  return log.filter((entry) => debugEntryCategory(entry) === filter);
}

export function formatUnknownError(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}

export const MAX_DEBUG_ENTRIES = 1500;

let entries: readonly DebugLogEntry[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

export function appendDebugLog(
  label: string,
  text: string,
  timestampMs = Date.now(),
  category?: DebugLogCategory
): void {
  const entry: DebugLogEntry =
    category === undefined
      ? { id: nextId, timestampMs, label, text }
      : { id: nextId, timestampMs, label, text, category };
  nextId += 1;
  entries = [...entries.slice(1 - MAX_DEBUG_ENTRIES), entry];
  notify();
}

export function getDebugLog(): readonly DebugLogEntry[] {
  return entries;
}

export function clearDebugLog(): void {
  entries = [];
  notify();
}

export function subscribeDebugLog(listener: () => void): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

export function formatDebugTimestamp(timestampMs: number): string {
  const date = new Date(timestampMs);
  const clock = [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((part) => pad(part, 2))
    .join(':');
  return `${clock}.${pad(date.getMilliseconds(), 3)}`;
}

export function formatDebugLine(entry: DebugLogEntry): string {
  return `${formatDebugTimestamp(entry.timestampMs)} [${entry.label}] ${entry.text}`;
}

export function debugLogToText(log: readonly DebugLogEntry[]): string {
  return log.map(formatDebugLine).join('\n');
}
