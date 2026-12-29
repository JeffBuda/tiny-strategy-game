/**
 * Game-blind minigame port types. The core engine only knows this contract; concrete
 * game slices live under `src/minigames/<slug>/` and are injected by `src/game/gameReducer.ts`.
 */

// BEGIN GENERATED: MINIGAME_KINDS
export type MinigameKind = 'TAP_COUNTER';
// END GENERATED: MINIGAME_KINDS

export interface MinigameEvent {
  readonly step: number;
  readonly kind: string;
  readonly value?: number;
}

export interface MinigameInputLog {
  readonly seed: number;
  readonly steps: number;
  readonly events: readonly MinigameEvent[];
}

export interface MinigameOutcome {
  readonly status: 'won' | 'lost';
  readonly score: number;
  readonly summary: string;
}

export interface MinigameBinding {
  readonly kind: MinigameKind;
  readonly title: string;
  readonly description: string;
  readonly triggers: readonly string[];
  readonly evaluate: (log: MinigameInputLog) => MinigameOutcome;
}

export interface ActiveMinigame {
  readonly kind: MinigameKind;
  readonly seed: number;
  readonly attempt: number;
}

export interface MinigameSliceState {
  readonly active: ActiveMinigame | null;
  readonly lastOutcome: MinigameOutcome | null;
  readonly completedCount: number;
}

export type MinigameRegistry = Readonly<Record<MinigameKind, MinigameBinding>>;
