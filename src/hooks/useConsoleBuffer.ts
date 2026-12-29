import { useSyncExternalStore } from 'react';
import {
  getConsoleBuffer,
  subscribeConsoleBuffer,
  type ConsoleBufferEntry,
} from '@/lib/consoleBuffer';

export function useConsoleBuffer(): readonly ConsoleBufferEntry[] {
  return useSyncExternalStore(subscribeConsoleBuffer, getConsoleBuffer, getConsoleBuffer);
}
