import { useCallback, useEffect, useRef, useState } from 'react';
import { createInitialGameState } from '@/engine/gameStateMachine';
import type { GameAction, GameState, WelcomeBackSummary } from '@/engine/gameStateMachine.types';
import { resolveOfflineElapsed } from '@/engine/offlineProgression';
import { withStateLogger } from '@/engine/stateLogger';
import { gameReducer } from '@/game/gameReducer';
import { APP_VERSION } from '@/lib/appVersion';
import { collectDeviceInfo } from '@/lib/deviceInfo';
import { getConsoleBuffer, formatConsoleLine } from '@/lib/consoleBuffer';
import { appendDebugLog, debugLogToText, getDebugLog } from '@/lib/debugLog';
import { createLogStorage, type LogSnapshot } from '@/lib/logStorage';
import { loadSavedRun, parseSaveJson, persistRun, serializeSave } from '@/lib/persistence';
import { generateRunSeed } from '@/lib/secureRandom';
import { useCentralizedTick } from './useCentralizedTick';

export interface PersistentGameApi {
  readonly state: GameState;
  readonly dispatch: (action: GameAction) => void;
  readonly hydrated: boolean;
  readonly welcomeBack: WelcomeBackSummary | null;
  readonly acknowledgeWelcomeBack: () => void;
  readonly exportSave: () => string;
  readonly importSave: (json: string) => boolean;
  readonly startNewRun: (seed?: string) => void;
  readonly getLogSnapshotSync: () => LogSnapshot;
  readonly clearStateLogs: () => void;
  readonly getDiagnosticBundle: () => string;
}

export function usePersistentGame(): PersistentGameApi {
  const [state, setState] = useState<GameState>(() => createInitialGameState());
  const [hydrated, setHydrated] = useState(false);
  const [welcomeBack, setWelcomeBack] = useState<WelcomeBackSummary | null>(null);
  const logStorageRef = useRef(createLogStorage());
  const seqRef = useRef(0);
  const stateRef = useRef(state);

  const dispatch = useCallback((action: GameAction): void => {
    const logged = withStateLogger(gameReducer, {
      clock: () => Date.now(),
      nextSeq: () => {
        seqRef.current += 1;
        return seqRef.current;
      },
      onEntry: (entry) => {
        logStorageRef.current.appendEntry(entry);
      },
    });
    setState((prev) => {
      const next = logged(prev, action);
      stateRef.current = next;
      if (action.type !== 'HYDRATE_STATE') {
        void persistRun(next).catch(() => {
          // Non-fatal persistence failure.
        });
      }
      return next;
    });
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([loadSavedRun(), logStorageRef.current.hydrate()]).then(([saved]) => {
      if (!active) return;
      if (saved) {
        const elapsed = Math.max(0, (Date.now() - saved.lastTimestampMs) / 1000);
        const resolved = resolveOfflineElapsed(saved.state, elapsed, gameReducer);
        stateRef.current = resolved.state;
        setState(resolved.state);
        if (resolved.summary && resolved.summary.elapsedSeconds >= 5) {
          setWelcomeBack(resolved.summary);
        }
        appendDebugLog(
          'engine',
          `Restored saved run (seed=${resolved.state.seed})`,
          Date.now(),
          'engine'
        );
      } else {
        logStorageRef.current.resetBaseline(stateRef.current);
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleTick = useCallback(
    (deltaSeconds: number): void => {
      dispatch({ type: 'TICK', payload: { deltaSeconds } });
    },
    [dispatch]
  );

  useCentralizedTick(handleTick, hydrated);

  const acknowledgeWelcomeBack = useCallback((): void => {
    setWelcomeBack(null);
  }, []);

  const exportSave = useCallback((): string => serializeSave(stateRef.current), []);

  const importSave = useCallback(
    (json: string): boolean => {
      const parsed = parseSaveJson(json);
      if (!parsed) return false;
      logStorageRef.current.resetBaseline(parsed.state);
      dispatch({ type: 'HYDRATE_STATE', payload: { state: parsed.state } });
      void persistRun(parsed.state).catch(() => {
        // Non-fatal.
      });
      appendDebugLog('engine', `Imported save (seed=${parsed.state.seed})`, Date.now(), 'engine');
      return true;
    },
    [dispatch]
  );

  const startNewRun = useCallback(
    (seed?: string): void => {
      const trimmed = seed?.trim();
      const nextSeed = trimmed && trimmed.length > 0 ? trimmed : generateRunSeed();
      const fresh = createInitialGameState(nextSeed);
      logStorageRef.current.resetBaseline(fresh);
      dispatch({ type: 'RESET_RUN', payload: { seed: nextSeed } });
      appendDebugLog('engine', `Started new run (seed=${nextSeed})`, Date.now(), 'engine');
    },
    [dispatch]
  );

  const getLogSnapshotSync = useCallback((): LogSnapshot => {
    return logStorageRef.current.getLogSnapshotSync();
  }, []);

  const clearStateLogs = useCallback((): void => {
    logStorageRef.current.clearLogs();
  }, []);

  const getDiagnosticBundle = useCallback((): string => {
    const snapshot = logStorageRef.current.getLogSnapshotSync();
    const debugLines = debugLogToText(getDebugLog());
    const consoleLines = getConsoleBuffer().map(formatConsoleLine).join('\n');
    const report = {
      appVersion: APP_VERSION,
      device: collectDeviceInfo(),
      state: stateRef.current,
      stateTransitions: snapshot.entries,
      debugLog: debugLines,
      consoleLog: consoleLines,
    };
    return JSON.stringify(report, null, 2);
  }, []);

  return {
    state,
    dispatch,
    hydrated,
    welcomeBack,
    acknowledgeWelcomeBack,
    exportSave,
    importSave,
    startNewRun,
    getLogSnapshotSync,
    clearStateLogs,
    getDiagnosticBundle,
  };
}
