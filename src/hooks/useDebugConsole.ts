import { useCallback, useState } from 'react';
import type { GameAction, GameState } from '@/engine/gameStateMachine.types';
import {
  defaultDebugConsoleRegistry,
  type DebugConsoleRegistry,
} from '@/lib/debugConsole/registry';
import type { DebugConsoleEntry } from '@/lib/debugConsole/types';
import { appendDebugLog, type DebugLogCategory } from '@/lib/debugLog';

export interface UseDebugConsoleOptions {
  readonly state: GameState;
  readonly version: string;
  readonly channelLabel: string;
  readonly dispatch: (action: GameAction) => void;
  readonly registry?: DebugConsoleRegistry;
}

export interface UseDebugConsoleReturn {
  readonly entries: readonly DebugConsoleEntry[];
  readonly history: readonly string[];
  readonly runCommand: (line: string) => void;
  readonly clear: () => void;
}

export function useDebugConsole({
  state,
  version,
  channelLabel,
  dispatch,
  registry = defaultDebugConsoleRegistry,
}: UseDebugConsoleOptions): UseDebugConsoleReturn {
  const [entries, setEntries] = useState<readonly DebugConsoleEntry[]>([
    {
      id: 0,
      command: 'help',
      output: 'Debug console ready. Type "help" to see available commands.',
      ok: true,
    },
  ]);
  const [history, setHistory] = useState<readonly string[]>([]);

  const appendLog = useCallback((label: string, text: string, category?: DebugLogCategory) => {
    appendDebugLog(label, text, Date.now(), category);
  }, []);

  const runCommand = useCallback(
    (rawLine: string): void => {
      const trimmed = rawLine.trim();
      if (!trimmed) return;
      const result = registry.execute(trimmed, {
        state,
        version,
        channelLabel,
        dispatch,
        appendLog,
      });
      setHistory((prev) => [...prev.slice(-49), trimmed]);
      if (result.clearTranscript) {
        setEntries([]);
        return;
      }
      setEntries((prev) => [
        ...prev.slice(-99),
        {
          id: (prev.at(-1)?.id ?? 0) + 1,
          command: trimmed,
          output: result.output,
          ok: result.ok,
        },
      ]);
    },
    [appendLog, channelLabel, dispatch, registry, state, version]
  );

  const clear = useCallback((): void => {
    setEntries([]);
  }, []);

  return { entries, history, runCommand, clear };
}
