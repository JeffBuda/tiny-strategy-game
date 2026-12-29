import { useSyncExternalStore } from 'react';
import { pwaUpdateStore, type PwaUpdateStore, type UpdateCheckState } from '@/lib/pwaUpdateStore';

export interface UsePwaUpdateReturn {
  readonly updateReady: boolean;
  readonly applying: boolean;
  readonly applyUpdate: () => void;
  readonly dismiss: () => void;
  readonly canCheck: boolean;
  readonly checkState: UpdateCheckState;
  readonly checkForUpdate: () => void;
  readonly lastCheckedAt: number | null;
}

export function usePwaUpdate(store: PwaUpdateStore = pwaUpdateStore): UsePwaUpdateReturn {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return {
    updateReady: snapshot.updateReady,
    applying: snapshot.applying,
    applyUpdate: store.applyUpdate,
    dismiss: store.dismiss,
    canCheck: snapshot.canCheck,
    checkState: snapshot.check,
    lastCheckedAt: snapshot.lastCheckedAt,
    checkForUpdate: () => {
      void store.checkForUpdate();
    },
  };
}
