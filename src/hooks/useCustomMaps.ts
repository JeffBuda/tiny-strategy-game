/**
 * Reactive custom map library hook backed by `useSyncExternalStore` (zero `useEffect`).
 * Hydrates lazily from IndexedDB on first subscription and notifies all listeners on save/delete.
 */
import { useSyncExternalStore } from 'react';
import type { CustomMapDocument } from '@/engine/mapEditor/mapEditor.types';
import {
  deleteCustomMapRecord,
  listCustomMaps,
  saveCustomMapRecord,
} from '@/hooks/customMapStorage';

interface CustomMapStoreSnapshot {
  readonly maps: readonly CustomMapDocument[];
  readonly loaded: boolean;
}

let snapshot: CustomMapStoreSnapshot = { maps: [], loaded: false };
let hydratedOnce = false;
const listeners = new Set<() => void>();

function emit(next: CustomMapStoreSnapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

function sortMaps(maps: readonly CustomMapDocument[]): readonly CustomMapDocument[] {
  return maps.toSorted((a, b) =>
    b.updatedAtMs !== a.updatedAtMs ? b.updatedAtMs - a.updatedAtMs : a.name.localeCompare(b.name)
  );
}

function ensureHydrated(): void {
  if (hydratedOnce) return;
  hydratedOnce = true;
  void listCustomMaps()
    .then((maps) => {
      emit({ maps, loaded: true });
    })
    .catch(() => {
      emit({ ...snapshot, loaded: true });
    });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  ensureHydrated();
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): CustomMapStoreSnapshot {
  return snapshot;
}

export async function saveCustomMapToLibrary(doc: CustomMapDocument): Promise<CustomMapDocument> {
  const stamped: CustomMapDocument = { ...doc, updatedAtMs: Date.now() };
  const saved = await saveCustomMapRecord(stamped);
  const nextMaps = sortMaps([...snapshot.maps.filter((m) => m.id !== saved.id), saved]);
  emit({ maps: nextMaps, loaded: true });
  return saved;
}

export async function deleteCustomMapFromLibrary(id: string): Promise<void> {
  await deleteCustomMapRecord(id);
  emit({ maps: snapshot.maps.filter((m) => m.id !== id), loaded: true });
}

export function useCustomMaps(): {
  readonly maps: readonly CustomMapDocument[];
  readonly loaded: boolean;
  readonly saveMap: (doc: CustomMapDocument) => Promise<CustomMapDocument>;
  readonly removeMap: (id: string) => Promise<void>;
} {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    maps: state.maps,
    loaded: state.loaded,
    saveMap: saveCustomMapToLibrary,
    removeMap: deleteCustomMapFromLibrary,
  };
}
