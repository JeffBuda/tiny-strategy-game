import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createStarterCustomMap,
  parseCustomMapJson,
  serializeCustomMapJson,
} from '@/engine/mapEditor/index';
import { getTacticalConfig } from '@/engine/tacticsCatalog';
import {
  clearCustomMapMemoryFallback,
  deleteCustomMapRecord,
  listCustomMaps,
  saveCustomMapRecord,
} from '@/hooks/customMapStorage';

const CONFIG = getTacticalConfig();

function createMockIndexedDb(initialRecords: readonly unknown[]) {
  const storeRecords = [...initialRecords];

  const fakeIdb = {
    open: () => {
      const req: {
        result: unknown;
        error: null;
        onupgradeneeded: (() => void) | null;
        onsuccess: (() => void) | null;
        onerror: (() => void) | null;
        onblocked: (() => void) | null;
      } = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };

      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: () => true },
          createObjectStore: () => undefined,
          close: () => undefined,
          transaction: () => {
            const tx: {
              oncomplete: (() => void) | null;
              objectStore: () => {
                getAll: () => {
                  result: unknown;
                  onsuccess: (() => void) | null;
                  onerror: (() => void) | null;
                };
                put: (item: unknown) => {
                  onsuccess: (() => void) | null;
                  onerror: (() => void) | null;
                };
                delete: (key: string) => {
                  onsuccess: (() => void) | null;
                  onerror: (() => void) | null;
                };
              };
            } = {
              oncomplete: null,
              objectStore: () => ({
                getAll: () => {
                  const getReq: {
                    result: unknown;
                    onsuccess: (() => void) | null;
                    onerror: (() => void) | null;
                  } = { result: [...storeRecords], onsuccess: null, onerror: null };
                  queueMicrotask(() => {
                    getReq.onsuccess?.();
                    tx.oncomplete?.();
                  });
                  return getReq;
                },
                put: (item: unknown) => {
                  const putReq: { onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                    onsuccess: null,
                    onerror: null,
                  };
                  storeRecords.push(item);
                  queueMicrotask(() => {
                    putReq.onsuccess?.();
                    tx.oncomplete?.();
                  });
                  return putReq;
                },
                delete: (key: string) => {
                  const delReq: { onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                    onsuccess: null,
                    onerror: null,
                  };
                  const idx = storeRecords.findIndex(
                    (r) => typeof r === 'object' && r !== null && 'id' in r && r.id === key
                  );
                  if (idx >= 0) storeRecords.splice(idx, 1);
                  queueMicrotask(() => {
                    delReq.onsuccess?.();
                    tx.oncomplete?.();
                  });
                  return delReq;
                },
              }),
            };
            return tx;
          },
        };
        req.result = db;
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });

      return req;
    },
  };

  return fakeIdb;
}

describe('Custom map JSON parser & customMapStorage corruption recovery', () => {
  const originalIndexedDb = globalThis.indexedDB;

  afterEach(() => {
    clearCustomMapMemoryFallback();
    Object.defineProperty(globalThis, 'indexedDB', {
      value: originalIndexedDb,
      configurable: true,
      writable: true,
    });
  });

  it('fuzzes parseCustomMapJson with truncated JSON, missing fields, unknown terrains, and bad dimensions', () => {
    const valid = createStarterCustomMap('valid-map-1', { name: 'Valid Strait', nowMs: 1000 });
    const validJson = serializeCustomMapJson(valid);

    // Every truncated prefix must fail cleanly without throwing
    const step = Math.max(1, Math.floor(validJson.length / 60));
    for (let cut = 0; cut < validJson.length; cut += step) {
      expect(parseCustomMapJson(validJson.slice(0, cut), CONFIG).ok).toBe(false);
    }

    // Random garbage strings never throw
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (raw) => {
        const res = parseCustomMapJson(raw, CONFIG);
        expect(typeof res.ok).toBe('boolean');
      }),
      { numRuns: 150, seed: 20261242 }
    );

    // Unknown terrain IDs, jagged rows, out-of-bounds properties, huge dimensions
    fc.assert(
      fc.property(
        fc.record({
          id: fc.oneof(fc.constant(undefined), fc.constant(''), fc.string({ maxLength: 20 })),
          name: fc.oneof(fc.constant(undefined), fc.string({ maxLength: 20 })),
          width: fc.integer({ min: -2, max: 40 }),
          height: fc.integer({ min: -2, max: 40 }),
          badTerrain: fc.constantFrom('lava', 'void', 'unknown_tile', ''),
          propX: fc.integer({ min: -5, max: 35 }),
          propY: fc.integer({ min: -5, max: 35 }),
        }),
        (c) => {
          const payload = JSON.stringify({
            id: c.id,
            name: c.name,
            width: c.width,
            height: c.height,
            tiles: [[c.badTerrain]],
            properties: [{ id: 'p1', type: c.badTerrain, owner: 'p99', x: c.propX, y: c.propY }],
          });
          const res = parseCustomMapJson(payload, CONFIG);
          expect(res.ok).toBe(false);
        }
      ),
      { numRuns: 100, seed: 20261243 }
    );
  });

  it('skips corrupted IndexedDB records gracefully while returning and sorting valid custom maps', async () => {
    const mapOld = createStarterCustomMap('map-old', { name: 'Alpha Bay', nowMs: 1000 });
    const mapNew = createStarterCustomMap('map-new', { name: 'Zeta Ridge', nowMs: 2000 });

    const fakeDb = createMockIndexedDb([
      null,
      'corrupt-string',
      { id: 'trunc-1', updatedAtMs: 5000, json: '{"schemaVersion":1,"name":"Half' },
      {
        id: 'unknown-terrain-1',
        updatedAtMs: 6000,
        json: JSON.stringify({
          ...mapOld,
          id: 'unknown-terrain-1',
          tiles: mapOld.tiles.map((row, y) =>
            y === 0 ? row.map((t, x) => (x === 0 ? 'space_void' : t)) : row
          ),
        }),
      },
      { id: mapOld.id, updatedAtMs: mapOld.updatedAtMs, json: serializeCustomMapJson(mapOld) },
      { id: mapNew.id, updatedAtMs: mapNew.updatedAtMs, json: serializeCustomMapJson(mapNew) },
    ]);

    Object.defineProperty(globalThis, 'indexedDB', {
      value: fakeDb,
      configurable: true,
      writable: true,
    });

    const loaded = await listCustomMaps();
    expect(loaded.map((m) => m.id)).toEqual(['map-new', 'map-old']);

    const mapThird = createStarterCustomMap('map-third', { name: 'Gamma Pass', nowMs: 3000 });
    await saveCustomMapRecord(mapThird);
    const afterSave = await listCustomMaps();
    expect(afterSave.map((m) => m.id)).toEqual(['map-third', 'map-new', 'map-old']);

    await deleteCustomMapRecord('map-new');
    const afterDelete = await listCustomMaps();
    expect(afterDelete.map((m) => m.id)).toEqual(['map-third', 'map-old']);
  });
});
