import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearConsoleBuffer,
  consoleLevelLabel,
  formatConsoleLine,
  getConsoleBuffer,
  installConsoleBuffer,
  PERSISTED_CONSOLE_KEY,
  PREVIOUS_LOAD_PREFIX,
  recordConsoleNote,
} from '@/lib/consoleBuffer';
import { consoleBufferToText, filterConsoleBuffer } from '@/lib/consoleBufferView';
import {
  appendDebugLog,
  clearDebugLog,
  debugEntryCategory,
  debugLogToText,
  filterDebugLog,
  formatUnknownError,
  getDebugLog,
} from '@/lib/debugLog';

describe('debugLog', () => {
  afterEach(() => clearDebugLog());

  it('appends, filters, formats, and clears structured debug entries', () => {
    appendDebugLog('ui', 'clicked', 1000, 'ui');
    appendDebugLog('engine', 'tick', 2000);
    expect(getDebugLog()).toHaveLength(2);
    const secondEntry = getDebugLog().at(1);
    expect(secondEntry).toBeDefined();
    if (secondEntry) expect(debugEntryCategory(secondEntry)).toBe('engine');
    expect(filterDebugLog(getDebugLog(), 'ui')).toHaveLength(1);
    expect(debugLogToText(getDebugLog())).toContain('[ui] clicked');
    expect(formatUnknownError(new Error('boom'))).toBe('Error: boom');
    expect(formatUnknownError('raw')).toBe('raw');
  });
});

describe('consoleBuffer', () => {
  let restore: (() => void) | null = null;

  afterEach(() => {
    restore?.();
    restore = null;
    clearConsoleBuffer();
  });

  it('intercepts console methods, formats specifiers, and persists warnings across reloads', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const fakeConsole = {
      log: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
      trace: vi.fn(),
    };

    restore = installConsoleBuffer({ consoleLike: fakeConsole, storage, now: () => 5000 });
    fakeConsole.log('hello %s %d', 'world', 42);
    fakeConsole.warn('careful now');
    fakeConsole.error('failed', new Error('disk full'));
    recordConsoleNote('warn', 'SW note');

    expect(getConsoleBuffer()).toHaveLength(4);
    expect(filterConsoleBuffer(getConsoleBuffer(), 'warn')).toHaveLength(3);
    expect(consoleBufferToText(getConsoleBuffer())).toContain('careful now');
    expect(consoleLevelLabel('unhandled')).toBe('UNHANDLED');
    const errorEntry = getConsoleBuffer().at(2);
    expect(errorEntry).toBeDefined();
    if (errorEntry) expect(formatConsoleLine(errorEntry)).toContain('Error: disk full');
    expect(store.has(PERSISTED_CONSOLE_KEY)).toBe(true);

    restore();
    restore = null;
    clearConsoleBuffer();
    // Re-seed storage to simulate a reload with saved warnings
    store.set(
      PERSISTED_CONSOLE_KEY,
      JSON.stringify([{ id: 1, timestampMs: 1000, level: 'error', message: 'crash', detail: null }])
    );
    restore = installConsoleBuffer({ consoleLike: fakeConsole, storage, now: () => 6000 });
    expect(getConsoleBuffer()[0]?.message).toBe(`${PREVIOUS_LOAD_PREFIX}crash`);
  });
});
