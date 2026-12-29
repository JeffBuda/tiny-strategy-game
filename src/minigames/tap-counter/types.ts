/**
 * Sample deterministic minigame slice (`tap-counter`) demonstrating the game-blind
 * plugin contract without any theme-specific logic. Replace or delete when building your game.
 */
export interface TapCounterState {
  readonly targetTaps: number;
  readonly taps: number;
  readonly step: number;
  readonly maxSteps: number;
}
