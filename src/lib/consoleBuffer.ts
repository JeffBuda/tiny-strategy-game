/**
 * In-app ring buffer for `console.*` and uncaught runtime errors.
 * Persists warnings/errors across page reloads under a namespaced localStorage key so
 * crash evidence survives an iOS PWA reload.
 */
import { APP_CONFIG } from './appConfig';
import { applyFormatSpecifiers } from './consoleFormat';
import { formatDebugTimestamp } from './debugLog';
import { noop } from './noop';
import { isRecord, lookup } from './records';
import { withStorageNamespace } from './storageNamespace';

export type ConsoleBufferLevel =
  'log' | 'info' | 'warn' | 'error' | 'debug' | 'trace' | 'unhandled';

export interface ConsoleBufferEntry {
  readonly id: number;
  readonly timestampMs: number;
  readonly level: ConsoleBufferLevel;
  readonly message: string;
  readonly detail: string | null;
}

export const MAX_CONSOLE_ENTRIES = 750;
export const PERSISTED_CONSOLE_KEY = withStorageNamespace(
  `${APP_CONFIG.storagePrefix}:console-warnings`
);
export const MAX_PERSISTED_CONSOLE_ENTRIES = 50;
export const PREVIOUS_LOAD_PREFIX = '[previous page load] ';

const MAX_STRING_CHARS = 1000;
const MAX_MESSAGE_CHARS = 4000;
const MAX_DEPTH = 3;
const MAX_KEYS = 20;
const MAX_ARRAY_ITEMS = 20;

const interceptedLevels = ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const;
type InterceptedLevel = (typeof interceptedLevels)[number];
type ConsoleMethod = (...args: readonly unknown[]) => void;

interface ConsoleLike {
  log: ConsoleMethod;
  info: ConsoleMethod;
  warn: ConsoleMethod;
  error: ConsoleMethod;
  debug: ConsoleMethod;
  trace: ConsoleMethod;
}

type ConsoleErrorTarget = Pick<Window, 'addEventListener' | 'removeEventListener'>;

export interface ConsoleBufferStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export interface ConsoleBufferInstallTarget {
  readonly consoleLike?: ConsoleLike;
  readonly storage?: ConsoleBufferStorage;
  readonly errorTarget?: ConsoleErrorTarget;
  readonly now?: () => number;
}

let entries: readonly ConsoleBufferEntry[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
let isCapturing = false;
let clock: () => number = () => 0;
let installedRestore: (() => void) | null = null;
let storage: ConsoleBufferStorage | null = null;

function notify(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

function truncate(text: string, maxChars: number): string {
  return text.length > maxChars ? `${text.slice(0, maxChars)}…[truncated]` : text;
}

function describeElement(value: Element): string {
  const id = value.id ? `#${value.id}` : '';
  const classes = value.className
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((name) => `.${name}`)
    .join('');
  return `<${value.tagName.toLowerCase()}${id}${classes}>`;
}

function describeResource(element: Element): string {
  const address = element.getAttribute('src') ?? element.getAttribute('href');
  const tag = element.tagName.toLowerCase();
  return address === null ? tag : `${tag} ${address}`;
}

function errorDetail(error: Error): string {
  const header = `${error.name}: ${error.message}`;
  return truncate(error.stack ? `${header}\n${error.stack}` : header, MAX_MESSAGE_CHARS);
}

function isPlainRecord(value: object): boolean {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function serializePrimitive(value: unknown): string | null {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return truncate(JSON.stringify(value), MAX_STRING_CHARS);
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'bigint') return `${value.toString()}n`;
  if (typeof value === 'symbol') return value.toString();
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
  return null;
}

function serializeValue(value: unknown, depth: number, seen: ReadonlySet<object>): string {
  const primitive = serializePrimitive(value);
  if (primitive !== null || typeof value !== 'object' || value === null) return primitive ?? '';
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof Element !== 'undefined' && value instanceof Element) return describeElement(value);
  if (seen.has(value)) return '[Circular]';
  if (depth >= MAX_DEPTH) return Array.isArray(value) ? '[…]' : '{…}';
  const nextSeen = new Set(seen).add(value);
  if (Array.isArray(value)) {
    const items = value
      .slice(0, MAX_ARRAY_ITEMS)
      .map((item) => serializeValue(item, depth + 1, nextSeen));
    const extra =
      value.length > MAX_ARRAY_ITEMS ? `, …+${String(value.length - MAX_ARRAY_ITEMS)}` : '';
    return `[${items.join(', ')}${extra}]`;
  }
  if (!isPlainRecord(value)) return Object.prototype.toString.call(value);
  const parts = Object.entries(value)
    .slice(0, MAX_KEYS)
    .map(([key, item]) => `${key}: ${serializeValue(item, depth + 1, nextSeen)}`);
  const total = Object.keys(value).length;
  const extra = total > MAX_KEYS ? `, …+${String(total - MAX_KEYS)} keys` : '';
  return `{${parts.join(', ')}${extra}}`;
}

function isPersistedLevel(value: unknown): value is ConsoleBufferLevel {
  return value === 'warn' || value === 'error' || value === 'unhandled';
}

function persistWarnings(): void {
  if (!storage) return;
  const kept = entries
    .filter((entry) => isPersistedLevel(entry.level))
    .slice(-MAX_PERSISTED_CONSOLE_ENTRIES);
  try {
    storage.setItem(PERSISTED_CONSOLE_KEY, JSON.stringify(kept));
  } catch {
    // Observation only.
  }
}

function pushEntry(level: ConsoleBufferLevel, message: string, detail: string | null): void {
  const entry: ConsoleBufferEntry = {
    id: nextId,
    timestampMs: clock(),
    level,
    message: truncate(message, MAX_MESSAGE_CHARS),
    detail: detail === null ? null : truncate(detail, MAX_MESSAGE_CHARS),
  };
  nextId += 1;
  entries = [...entries.slice(1 - MAX_CONSOLE_ENTRIES), entry];
  if (isPersistedLevel(level)) persistWarnings();
  notify();
}

function restoredEntry(record: unknown): ConsoleBufferEntry | null {
  if (!isRecord(record)) return null;
  const { timestampMs, level, message, detail } = record;
  if (typeof timestampMs !== 'number' || typeof message !== 'string') return null;
  if (!isPersistedLevel(level)) return null;
  const note = typeof detail === 'string' ? detail : null;
  return { id: 0, timestampMs, level, message: PREVIOUS_LOAD_PREFIX + message, detail: note };
}

function restorePreviousWarnings(): void {
  if (!storage) return;
  try {
    const stored: unknown = JSON.parse(storage.getItem(PERSISTED_CONSOLE_KEY) ?? '[]');
    if (!Array.isArray(stored)) return;
    const restored = stored
      .map(restoredEntry)
      .filter((entry): entry is ConsoleBufferEntry => entry !== null)
      .map((entry, index) => ({ ...entry, id: nextId + index }));
    nextId += restored.length;
    entries = [...restored, ...entries].slice(-MAX_CONSOLE_ENTRIES);
  } catch {
    // Treat unreadable storage as empty.
  }
}

function captureArgs(level: ConsoleBufferLevel, args: readonly unknown[]): void {
  const seen = new Set<object>();
  const shown = applyFormatSpecifiers(args, (value) => serializeValue(value, 0, seen));
  const message = shown.map((arg) => serializeValue(arg, 0, seen)).join(' ');
  const firstError = args.find((arg) => arg instanceof Error);
  let detail: string | null = firstError instanceof Error ? errorDetail(firstError) : null;
  if (level === 'trace') {
    const stack = errorDetail(new Error('console.trace'));
    detail = detail === null ? stack : `${detail}\n${stack}`;
  }
  pushEntry(level, message === '' ? '(no arguments)' : message, detail);
}

function observe(record: () => void): void {
  if (isCapturing) return;
  isCapturing = true;
  try {
    record();
  } catch {
    // Observation only.
  } finally {
    isCapturing = false;
  }
}

export function recordConsoleNote(level: 'warn' | 'error', message: string): void {
  observe(() => {
    pushEntry(level, message, null);
  });
}

function reasonDetail(reason: unknown): { message: string; detail: string | null } {
  if (reason instanceof Error) {
    return { message: `${reason.name}: ${reason.message}`, detail: errorDetail(reason) };
  }
  return { message: serializeValue(reason, 0, new Set()), detail: null };
}

export function installConsoleBuffer(target: ConsoleBufferInstallTarget = {}): () => void {
  if (installedRestore) return installedRestore;
  const consoleLike = target.consoleLike ?? globalThis.console;
  clock = target.now ?? clock;
  storage = target.storage ?? null;
  restorePreviousWarnings();
  const errorTarget = target.errorTarget ?? null;
  const originals: Partial<Record<InterceptedLevel, ConsoleMethod>> = {};
  const boundOriginals: Partial<Record<InterceptedLevel, ConsoleMethod>> = {};
  for (const level of interceptedLevels) {
    originals[level] = consoleLike[level];
    boundOriginals[level] = consoleLike[level].bind(consoleLike);
  }

  const wrap =
    (level: InterceptedLevel): ConsoleMethod =>
    (...args: readonly unknown[]) => {
      const original = lookup(boundOriginals, level) ?? noop;
      if (isCapturing) {
        original(...args);
        return;
      }
      isCapturing = true;
      try {
        try {
          captureArgs(level, args);
        } catch {
          // Diagnostic capture must never break the console call itself.
        }
        original(...args);
      } finally {
        isCapturing = false;
      }
    };

  for (const level of interceptedLevels) consoleLike[level] = wrap(level);

  const onError = (event: ErrorEvent): void => {
    observe(() => {
      const location = `${event.filename}:${String(event.lineno)}:${String(event.colno)}`;
      const detail = event.error instanceof Error ? errorDetail(event.error) : `at ${location}`;
      pushEntry('unhandled', `${event.message} (at ${location})`, detail);
    });
  };
  const onUnhandledRejection = (event: PromiseRejectionEvent): void => {
    observe(() => {
      const { message, detail } = reasonDetail(event.reason);
      pushEntry('unhandled', `Unhandled promise rejection: ${message}`, detail);
    });
  };
  const onResourceError = (event: Event): void => {
    const { target: failed } = event;
    if (!(failed instanceof Element)) return;
    observe(() => {
      pushEntry('error', `Failed to load ${describeResource(failed)}`, null);
    });
  };
  errorTarget?.addEventListener('error', onError);
  errorTarget?.addEventListener('error', onResourceError, true);
  errorTarget?.addEventListener('unhandledrejection', onUnhandledRejection);

  const restore = (): void => {
    for (const level of interceptedLevels) consoleLike[level] = lookup(originals, level) ?? noop;
    errorTarget?.removeEventListener('error', onError);
    errorTarget?.removeEventListener('error', onResourceError, true);
    errorTarget?.removeEventListener('unhandledrejection', onUnhandledRejection);
    storage = null;
    installedRestore = null;
  };
  installedRestore = restore;
  return restore;
}

export function getConsoleBuffer(): readonly ConsoleBufferEntry[] {
  return entries;
}

export function subscribeConsoleBuffer(listener: () => void): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

export function clearConsoleBuffer(): void {
  entries = [];
  storage?.removeItem(PERSISTED_CONSOLE_KEY);
  notify();
}

export function consoleLevelLabel(level: ConsoleBufferLevel): string {
  return level.toUpperCase();
}

export function formatConsoleLine(entry: ConsoleBufferEntry): string {
  const head = `${formatDebugTimestamp(entry.timestampMs)} [${consoleLevelLabel(entry.level)}] ${entry.message}`;
  return entry.detail === null ? head : `${head}\n${entry.detail.replace(/^/gm, '    ')}`;
}
