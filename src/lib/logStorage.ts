/**
 * Capped ring buffer (1,000 entries) for state-transition log entries, backed by IndexedDB
 * with a synchronous in-memory mirror and iOS-safe clipboard copy helper.
 */
import { APP_CONFIG } from '@/lib/appConfig';
import { isRecord } from '@/lib/records';
import { withStorageNamespace } from '@/lib/storageNamespace';

const DB_NAME = withStorageNamespace(APP_CONFIG.logsDbName);
const STORE_NAME = 'state_logs';
const VERSION = 1;
const MAX_ENTRIES = 1000;
const MAX_ERRORS = 50;

export interface LogEntry {
  readonly seq: number;
  readonly timestampMs: number;
  readonly action: unknown;
  readonly fromPhase: string;
  readonly toPhase: string;
  readonly stateDiff: Partial<Record<string, { readonly prev: unknown; readonly next: unknown }>>;
  readonly executionTimeMs?: number;
}

export interface RuntimeError {
  readonly timestampMs: number;
  readonly message: string;
  readonly type: 'error' | 'unhandledrejection';
}

export interface LogSnapshot {
  readonly entries: readonly LogEntry[];
  readonly initialSnapshot: unknown;
  readonly errors: readonly RuntimeError[];
}

export interface LogStorage {
  appendEntry(entry: LogEntry): void;
  recordError(message: string, type?: RuntimeError['type']): void;
  resetBaseline(snapshot: unknown): void;
  clearLogs(): void;
  getLogSnapshotSync(): LogSnapshot;
  hydrate(): Promise<void>;
}

function isLogEntry(value: unknown): value is LogEntry {
  return (
    isRecord(value) &&
    typeof value.seq === 'number' &&
    typeof value.timestampMs === 'number' &&
    typeof value.fromPhase === 'string' &&
    typeof value.toPhase === 'string' &&
    isRecord(value.stateDiff)
  );
}

function isRuntimeError(value: unknown): value is RuntimeError {
  return (
    isRecord(value) &&
    typeof value.timestampMs === 'number' &&
    typeof value.message === 'string' &&
    (value.type === 'error' || value.type === 'unhandledrejection')
  );
}

function isIndexedDBAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && Boolean(indexedDB);
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (!isIndexedDBAvailable()) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    request.onblocked = () => resolve(null);
  });
}

export function createLogStorage(): LogStorage {
  let entries: LogEntry[] = [];
  let initialSnapshot: unknown = null;
  let errors: RuntimeError[] = [];

  const commit = (): Promise<void> =>
    openDatabase().then((db) => {
      if (!db) return;
      return new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(entries, 'ring_buffer');
        store.put(initialSnapshot, 'snapshot');
        store.put(errors, 'errors');
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      });
    });

  const enqueuePersist = (): void => {
    void commit().catch(() => {
      // Non-fatal: the in-memory mirror stays live.
    });
  };

  return {
    appendEntry(entry: LogEntry): void {
      entries = [...entries.slice(1 - MAX_ENTRIES), entry];
      enqueuePersist();
    },
    recordError(message: string, type: RuntimeError['type'] = 'error'): void {
      errors = [...errors.slice(1 - MAX_ERRORS), { timestampMs: Date.now(), message, type }];
      enqueuePersist();
    },
    resetBaseline(snapshot: unknown): void {
      initialSnapshot = snapshot;
      entries = [];
      enqueuePersist();
    },
    clearLogs(): void {
      entries = [];
      errors = [];
      enqueuePersist();
    },
    getLogSnapshotSync(): LogSnapshot {
      return { entries, initialSnapshot, errors };
    },
    async hydrate(): Promise<void> {
      try {
        const db = await openDatabase();
        if (!db) return;
        await new Promise<void>((resolve) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const store = tx.objectStore(STORE_NAME);
          const reqEntries = store.get('ring_buffer');
          const reqSnapshot = store.get('snapshot');
          const reqErrors = store.get('errors');
          tx.oncomplete = () => {
            const rawEntries: unknown = reqEntries.result;
            const rawErrors: unknown = reqErrors.result;
            if (Array.isArray(rawEntries)) entries = rawEntries.filter(isLogEntry);
            if (reqSnapshot.result !== undefined) initialSnapshot = reqSnapshot.result;
            if (Array.isArray(rawErrors)) errors = rawErrors.filter(isRuntimeError);
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        });
      } catch {
        // Hydrate failure is non-fatal.
      }
    },
  };
}

/**
 * Synchronous-safe clipboard copy for iOS Safari transient activation.
 * Calls `navigator.clipboard.writeText` synchronously inside the click handler.
 */
export function copyTextSyncSafe(text: string): boolean {
  if (typeof navigator === 'undefined') return false;
  const clipboard = navigator.clipboard;
  if (typeof clipboard.writeText !== 'function') return false;
  void clipboard.writeText(text).catch(() => {
    // Clipboard permission denied or unavailable.
  });
  return true;
}
