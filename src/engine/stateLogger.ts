/**
 * Pure functional higher-order state-transition logger.
 * Wraps any `gameReducer` to emit a `StateTransitionLogEntry` for discrete actions while
 * suppressing steady-state `TICK` actions that do not change `gamePhase`.
 */
import type { GameAction, GamePhase, GameState } from './gameStateMachine.types';

export interface StateTransitionLogEntry {
  readonly seq: number;
  readonly timestampMs: number;
  readonly action: GameAction;
  readonly fromPhase: GamePhase;
  readonly toPhase: GamePhase;
  readonly stateDiff: Partial<Record<string, { readonly prev: unknown; readonly next: unknown }>>;
  readonly executionTimeMs?: number;
}

export interface StateLoggerOptions {
  readonly clock: () => number;
  readonly onEntry: (entry: StateTransitionLogEntry) => void;
  readonly nextSeq?: () => number;
  readonly executionTimer?: () => number;
}

function isEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

function computeStateDiff(
  prev: GameState,
  next: GameState
): Record<string, { readonly prev: unknown; readonly next: unknown }> {
  const prevEntries = new Map<string, unknown>(Object.entries(prev));
  const nextEntries = new Map<string, unknown>(Object.entries(next));
  const keys = Array.from(new Set([...prevEntries.keys(), ...nextEntries.keys()]));
  return Object.fromEntries(
    keys
      .map((key) => {
        const p = prevEntries.get(key);
        const n = nextEntries.get(key);
        return isEqual(p, n) ? null : [key, { prev: p, next: n }];
      })
      .filter(
        (pair): pair is [string, { readonly prev: unknown; readonly next: unknown }] =>
          pair !== null
      )
  );
}

export function withStateLogger(
  reducer: (state: GameState, action: GameAction) => GameState,
  options: StateLoggerOptions
): (state: GameState, action: GameAction) => GameState {
  return (state: GameState, action: GameAction): GameState => {
    const startMs = options.executionTimer?.();
    const nextState = reducer(state, action);
    const endMs = options.executionTimer?.();
    const phaseChanged = state.gamePhase !== nextState.gamePhase;
    if (action.type === 'TICK' && !phaseChanged) return nextState;
    const stateDiff = computeStateDiff(state, nextState);
    if (Object.keys(stateDiff).length === 0 && !phaseChanged) return nextState;
    const timestampMs = options.clock();
    options.onEntry({
      seq: options.nextSeq ? options.nextSeq() : timestampMs,
      timestampMs,
      action,
      fromPhase: state.gamePhase,
      toPhase: nextState.gamePhase,
      stateDiff,
      ...(startMs !== undefined && endMs !== undefined ? { executionTimeMs: endMs - startMs } : {}),
    });
    return nextState;
  };
}
