import type {
  BattleAiSpeed,
  BattleMatchOptions,
  BattlePlayerController,
  BattlePlayerId,
  BattleState,
  BattleThemeId,
  GridCoord,
} from './battle.types';
import type { CustomMapDocument } from './mapEditor/mapEditor.types';
import type {
  MinigameInputLog,
  MinigameKind,
  MinigameSliceState,
} from './minigames/minigame.types';
import type { TutorialMissionId, TutorialProgressState } from './tutorials/tutorial.types';

/** Every top-level screen phase of the app. Exhaustive checks enforce wiring. */
export type GamePhase = 'BATTLE' | 'HELLO' | 'PLAYGROUND' | 'MINIGAME';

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
  readonly battle: BattleState;
  readonly tutorial: TutorialProgressState;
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
  | { readonly type: 'DEBUG_RECORD_COMMAND' }
  | { readonly type: 'BATTLE_SELECT_TILE'; readonly payload: GridCoord }
  | { readonly type: 'BATTLE_FOCUS_NEXT_UNIT' }
  | { readonly type: 'BATTLE_FOCUS_PREV_UNIT' }
  | { readonly type: 'BATTLE_SET_PATH'; readonly payload: { readonly path: readonly GridCoord[] } }
  | {
      readonly type: 'BATTLE_MOVE_UNIT';
      readonly payload: { readonly to: GridCoord; readonly path?: readonly GridCoord[] };
    }
  | { readonly type: 'BATTLE_ATTACK'; readonly payload?: { readonly targetId?: string } }
  | { readonly type: 'BATTLE_WAIT' }
  | { readonly type: 'BATTLE_CAPTURE' }
  | { readonly type: 'BATTLE_TOGGLE_SUBMERGE' }
  | { readonly type: 'BATTLE_TOGGLE_STEALTH' }
  | { readonly type: 'BATTLE_SUPPLY' }
  | { readonly type: 'BATTLE_START_UNLOAD'; readonly payload: { readonly cargoUnitId: string } }
  | {
      readonly type: 'BATTLE_UNLOAD_UNIT';
      readonly payload: { readonly cargoUnitId: string; readonly destination: GridCoord };
    }
  | { readonly type: 'BATTLE_START_SILO' }
  | {
      readonly type: 'BATTLE_CONFIRM_SILO';
      readonly payload?: { readonly targetCoord?: GridCoord };
    }
  | {
      readonly type: 'BATTLE_PRODUCE_UNIT';
      readonly payload: { readonly factoryId: string; readonly unitType: string };
    }
  | { readonly type: 'BATTLE_CLOSE_PRODUCTION' }
  | { readonly type: 'BATTLE_CANCEL' }
  | { readonly type: 'BATTLE_END_TURN' }
  | { readonly type: 'BATTLE_STEP_AI' }
  | { readonly type: 'BATTLE_SKIP_AI_TURN' }
  | { readonly type: 'BATTLE_SET_AI_SPEED'; readonly payload: { readonly speed: BattleAiSpeed } }
  | {
      readonly type: 'BATTLE_SET_CONTROLLER';
      readonly payload: {
        readonly playerId: BattlePlayerId;
        readonly controller: BattlePlayerController;
      };
    }
  | {
      readonly type: 'BATTLE_SET_HIGHLIGHTS';
      readonly payload: { readonly unitIds: readonly string[] };
    }
  | { readonly type: 'BATTLE_DISMISS_PRIVACY' }
  | { readonly type: 'BATTLE_SET_WEATHER'; readonly payload: { readonly weather: string } }
  | { readonly type: 'BATTLE_SURRENDER' }
  | { readonly type: 'BATTLE_SET_THEME'; readonly payload: { readonly themeId: BattleThemeId } }
  | {
      readonly type: 'BATTLE_NEW_MATCH';
      readonly payload: { readonly options: Partial<BattleMatchOptions> };
    }
  | {
      readonly type: 'BATTLE_START_CUSTOM_MAP';
      readonly payload: {
        readonly map: CustomMapDocument;
        readonly options?: Partial<BattleMatchOptions>;
      };
    }
  | { readonly type: 'BATTLE_RESET' }
  | {
      readonly type: 'BATTLE_DEBUG_SET_HP';
      readonly payload: { readonly unitId: string; readonly hp: number };
    }
  | {
      readonly type: 'BATTLE_DEBUG_SPAWN';
      readonly payload: {
        readonly unitType: string;
        readonly playerId: BattlePlayerId;
        readonly x: number;
        readonly y: number;
      };
    }
  | {
      readonly type: 'BATTLE_DEBUG_SET_FUNDS';
      readonly payload: { readonly playerId: BattlePlayerId; readonly amount: number };
    }
  | {
      readonly type: 'BATTLE_DEBUG_SET_FOW';
      readonly payload: { readonly enabled: boolean };
    }
  | {
      readonly type: 'TUTORIAL_START_MISSION';
      readonly payload: { readonly missionId: TutorialMissionId };
    }
  | { readonly type: 'TUTORIAL_EXIT_TO_SKIRMISH' }
  | { readonly type: 'TUTORIAL_DISMISS_BRIEFING' }
  | { readonly type: 'TUTORIAL_OPEN_BRIEFING' }
  | { readonly type: 'TUTORIAL_DISMISS_POPUP' }
  | { readonly type: 'TUTORIAL_DISMISS_WELCOME' }
  | {
      readonly type: 'TUTORIAL_MARK_COMPLETED';
      readonly payload: { readonly missionId: TutorialMissionId };
    };

export interface WelcomeBackSummary {
  readonly elapsedSeconds: number;
  readonly ticksApplied: number;
}
