import type {
  MinigameInputLog,
  MinigameKind,
  MinigameSliceState,
} from './minigames/minigame.types';

/** Every top-level screen phase of the starter app. Exhaustive checks enforce wiring. */
export type GamePhase = 'HELLO' | 'PLAYGROUND' | 'MINIGAME';

export interface GameState {
  readonly schemaVersion: number;
  readonly seed: string;
  readonly rngState: number;
  readonly gamePhase: GamePhase;
  readonly greeting: string;
  readonly counter: number;
  readonly elapsedSeconds: number;
  readonly lastRoll: number | null;
  readonly debugCommandsRun: number;
  readonly minigames: MinigameSliceState;
}

export type GameAction =
  | { readonly type: 'TICK'; readonly payload: { readonly deltaSeconds: number } }
  | { readonly type: 'INCREMENT_COUNTER'; readonly payload?: { readonly amount?: number } }
  | { readonly type: 'ROLL_RANDOM' }
  | { readonly type: 'SET_GREETING'; readonly payload: { readonly greeting: string } }
  | { readonly type: 'SET_PHASE'; readonly payload: { readonly phase: GamePhase } }
  | { readonly type: 'MINIGAME_START'; readonly payload: { readonly kind: MinigameKind } }
  | { readonly type: 'MINIGAME_SUBMIT'; readonly payload: { readonly log: MinigameInputLog } }
  | { readonly type: 'MINIGAME_CANCEL' }
  | { readonly type: 'RESET_RUN'; readonly payload?: { readonly seed?: string } }
  | { readonly type: 'HYDRATE_STATE'; readonly payload: { readonly state: GameState } }
  | { readonly type: 'DEBUG_SET_COUNTER'; readonly payload: { readonly value: number } }
  | { readonly type: 'DEBUG_RECORD_COMMAND' };

export interface WelcomeBackSummary {
  readonly elapsedSeconds: number;
  readonly ticksApplied: number;
}
