import { useCallback, useState } from 'react';
import { forceFreshInstall, type ForceUpdateOutcome } from '@/lib/forceUpdate';

export type ForceUpdateState = 'idle' | 'working' | 'offline' | 'failed';

export interface UseForceUpdateReturn {
  readonly state: ForceUpdateState;
  readonly start: () => void;
}

async function defaultForceReset(): Promise<ForceUpdateOutcome> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('caches' in window)) {
    return 'failed';
  }
  return forceFreshInstall({
    isReachable: async () => {
      if (!navigator.onLine) return false;
      try {
        const res = await fetch(import.meta.env.BASE_URL, { cache: 'no-store', method: 'HEAD' });
        return res.ok;
      } catch {
        return false;
      }
    },
    findRegistration: async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return reg ?? null;
    },
    cacheStorage: window.caches,
    reload: () => {
      window.location.reload();
    },
  });
}

export function useForceUpdate(
  reset: () => Promise<ForceUpdateOutcome> = defaultForceReset
): UseForceUpdateReturn {
  const [state, setState] = useState<ForceUpdateState>('idle');

  const start = useCallback((): void => {
    setState('working');
    void reset()
      .then((outcome) => {
        if (outcome === 'offline') setState('offline');
        else if (outcome === 'failed') setState('failed');
      })
      .catch(() => {
        setState('failed');
      });
  }, [reset]);

  return { state, start };
}
