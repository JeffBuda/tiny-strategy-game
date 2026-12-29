import { canonicalJson, sha256Hex } from './sha256';
import type {
  DomainEvent,
  ReplayResult,
  StepResult,
  TacticalCommand,
  TacticalGameConfig,
  TacticalGameState,
  TraceEntry,
} from './types';

export function hashState(state: TacticalGameState): string {
  return sha256Hex(canonicalJson(state));
}

export function buildTraceEntry(
  sequence: number,
  command: TacticalCommand,
  preStateHash: string,
  postStateHash: string,
  rngCursor: number,
  emittedEvents: readonly DomainEvent[]
): TraceEntry {
  return {
    sequence,
    command,
    preStateHash,
    postStateHash,
    rngCursor,
    emittedEvents,
  };
}

export function replayWithStepper(
  initialState: TacticalGameState,
  commands: readonly TacticalCommand[],
  config: TacticalGameConfig,
  stepper: (state: TacticalGameState, cmd: TacticalCommand, cfg: TacticalGameConfig) => StepResult
): ReplayResult {
  const initialHash = hashState(initialState);
  if (initialState.configHash !== config.configHash) {
    return {
      finalState: initialState,
      isValid: false,
      initialHash,
      finalHash: initialHash,
      trace: [],
      mismatches: [
        `configHash mismatch: state=${initialState.configHash} config=${config.configHash}`,
      ],
    };
  }

  const acc = commands.reduce<{
    readonly state: TacticalGameState;
    readonly trace: readonly TraceEntry[];
    readonly mismatches: readonly string[];
  }>(
    (cur, cmd, idx) => {
      const res = stepper(cur.state, cmd, config);
      if (!res.ok) {
        return {
          ...cur,
          mismatches: [...cur.mismatches, `command[${idx}] (${cmd.type}) rejected: ${res.reason}`],
        };
      }
      return {
        state: res.nextState,
        trace: [...cur.trace, res.traceEntry],
        mismatches: cur.mismatches,
      };
    },
    { state: initialState, trace: [], mismatches: [] }
  );

  return {
    finalState: acc.state,
    isValid: acc.mismatches.length === 0,
    initialHash,
    finalHash: hashState(acc.state),
    trace: acc.trace,
    mismatches: acc.mismatches,
  };
}
