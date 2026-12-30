/**
 * IndexedDB custom map library with graceful in-memory fallback (e.g. jsdom tests).
 * Uses a dedicated database isolated from `current_run` saves and Service Worker caches.
 */
import {
  parseCustomMapJson,
  serializeCustomMapJson,
  type CustomMapDocument,
} from '@/engine/mapEditor/index';
import { getTacticalConfig } from '@/engine/tacticsCatalog';
import { APP_CONFIG } from '@/lib/appConfig';
import { withStorageNamespace } from '@/lib/storageNamespace';

const DB_NAME = withStorageNamespace(`${APP_CONFIG.dbName}-custom-maps`);
const STORE_NAME = 'customMaps';
const DB_VERSION = 1;

const memoryFallback = new Map<string, CustomMapDocument>();

function isIndexedDBAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && Boolean(indexedDB);
}

function openMapDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDBAvailable()) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB customMaps open failed'));
    req.onblocked = () => resolve(null);
  });
}

function sortByNewest(maps: readonly CustomMapDocument[]): readonly CustomMapDocument[] {
  return maps.toSorted((a, b) =>
    b.updatedAtMs !== a.updatedAtMs ? b.updatedAtMs - a.updatedAtMs : a.name.localeCompare(b.name)
  );
}

function deserializeStoredRecord(raw: unknown): CustomMapDocument | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const candidate = 'json' in raw && typeof raw.json === 'string' ? raw.json : JSON.stringify(raw);
  const parsed = parseCustomMapJson(candidate, getTacticalConfig());
  return parsed.ok ? parsed.map : null;
}

export function listCustomMaps(): Promise<readonly CustomMapDocument[]> {
  return openMapDb().then((db) => {
    if (!db) return sortByNewest(Array.from(memoryFallback.values()));
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rawList: unknown = req.result;
        const parsed = Array.isArray(rawList)
          ? rawList.map(deserializeStoredRecord).filter((m): m is CustomMapDocument => m !== null)
          : [];
        resolve(sortByNewest(parsed));
      };
      req.onerror = () => reject(req.error ?? new Error('IndexedDB customMaps read failed'));
      tx.oncomplete = () => db.close();
    });
  });
}

export function saveCustomMapRecord(doc: CustomMapDocument): Promise<CustomMapDocument> {
  const stamped: CustomMapDocument = {
    ...doc,
    updatedAtMs: doc.updatedAtMs > 0 ? doc.updatedAtMs : Date.now(),
  };
  return openMapDb().then((db) => {
    if (!db) {
      memoryFallback.set(stamped.id, stamped);
      return stamped;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put({
        id: stamped.id,
        updatedAtMs: stamped.updatedAtMs,
        json: serializeCustomMapJson(stamped),
      });
      req.onsuccess = () => resolve(stamped);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB customMaps put failed'));
      tx.oncomplete = () => db.close();
    });
  });
}

export function deleteCustomMapRecord(id: string): Promise<boolean> {
  return openMapDb().then((db) => {
    if (!db) return memoryFallback.delete(id);
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).delete(id);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB customMaps delete failed'));
      tx.oncomplete = () => db.close();
    });
  });
}

export function clearCustomMapMemoryFallback(): void {
  memoryFallback.clear();
}
