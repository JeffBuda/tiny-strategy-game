import type { MinigameInputLog, MinigameOutcome } from '@/engine/minigames/minigame.types';
import {
  TAP_COUNTER_MAX_STEPS,
  TAP_COUNTER_MIN_TARGET,
  TAP_COUNTER_TARGET_SPAN,
  TAP_COUNTER_WIN_BONUS,
} from './constants';
import type { TapCounterState } from './types';

export function targetTapsForSeed(seed: number): number {
  const normalized = Math.abs(Math.floor(seed)) % TAP_COUNTER_TARGET_SPAN;
  return TAP_COUNTER_MIN_TARGET + normalized;
}

export function createTapCounterState(seed: number): TapCounterState {
  return {
    targetTaps: targetTapsForSeed(seed),
    taps: 0,
    step: 0,
    maxSteps: TAP_COUNTER_MAX_STEPS,
  };
}

export function evaluateTapCounter(log: MinigameInputLog): MinigameOutcome {
  const initial = createTapCounterState(log.seed);
  const clampedSteps = Math.min(initial.maxSteps, Math.max(0, Math.floor(log.steps)));
  const taps = log.events.filter(
    (event) => event.kind === 'tap' && event.step <= clampedSteps
  ).length;
  const won = taps >= initial.targetTaps;
  return {
    status: won ? 'won' : 'lost',
    score: won ? TAP_COUNTER_WIN_BONUS + (taps - initial.targetTaps) : 0,
    summary: won
      ? `Reached ${taps}/${initial.targetTaps} taps`
      : `Stopped at ${taps}/${initial.targetTaps} taps`,
  };
}
