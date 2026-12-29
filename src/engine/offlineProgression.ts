import { MAX_OFFLINE_SECONDS, MAX_TICK_STEP_SECONDS } from './constants';
import type { GameAction, GameState, WelcomeBackSummary } from './gameStateMachine.types';

export interface OfflineResolution {
  readonly state: GameState;
  readonly summary: WelcomeBackSummary | null;
}

/**
 * Deterministic wake-from-sleep catch-up: feeds bounded `TICK` actions through the reducer
 * so offline progression follows the exact same rules as live ticks.
 */
export function resolveOfflineElapsed(
  state: GameState,
  elapsedSeconds: number,
  reduce: (s: GameState, a: GameAction) => GameState
): OfflineResolution {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < 1) {
    return { state, summary: null };
  }
  const capped = Math.min(MAX_OFFLINE_SECONDS, Math.floor(elapsedSeconds));
  const fullSteps = Math.floor(capped / MAX_TICK_STEP_SECONDS);
  const remainder = capped - fullSteps * MAX_TICK_STEP_SECONDS;
  const stepList = [
    ...Array.from({ length: fullSteps }, () => MAX_TICK_STEP_SECONDS),
    ...(remainder > 0 ? [remainder] : []),
  ];
  const nextState = stepList.reduce(
    (current, deltaSeconds) => reduce(current, { type: 'TICK', payload: { deltaSeconds } }),
    state
  );
  return {
    state: nextState,
    summary: { elapsedSeconds: capped, ticksApplied: stepList.length },
  };
}
