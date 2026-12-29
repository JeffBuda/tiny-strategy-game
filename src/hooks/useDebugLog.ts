import { useSyncExternalStore } from 'react';
import { getDebugLog, subscribeDebugLog, type DebugLogEntry } from '@/lib/debugLog';

export function useDebugLog(): readonly DebugLogEntry[] {
  return useSyncExternalStore(subscribeDebugLog, getDebugLog, getDebugLog);
}
