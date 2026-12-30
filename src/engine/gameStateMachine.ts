import {
  DEFAULT_GREETING,
  DEFAULT_SEED,
  MAX_MINIGAME_STEPS,
  MAX_TICK_STEP_SECONDS,
  SAVE_SCHEMA_VERSION,
} from './constants';
import type { GameAction, GameState } from './gameStateMachine.types';
import type { MinigameRegistry } from './minigames/minigame.types';
import { normalizeLog } from './minigames/replay';
import { hashSeed, nextRandomInt } from './prng';
import {
  createCustomMapBattleSession,
  createInitialBattleSession,
  handleBattleAttack,
  handleBattleCancel,
  handleBattleCapture,
  handleBattleCloseProduction,
  handleBattleConfirmSilo,
  handleBattleDebugSetFow,
  handleBattleDebugSetFunds,
  handleBattleDebugSetHp,
  handleBattleDebugSpawn,
  handleBattleDismissPrivacyCurtain,
  handleBattleEndTurn,
  handleBattleFocusNextUnit,
  handleBattleFocusPrevUnit,
  handleBattleMove,
  handleBattleNewMatch,
  handleBattleProduce,
  handleBattleSelectTile,
  handleBattleSetHighlights,
  handleBattleSetPath,
  handleBattleSetTheme,
  handleBattleSetWeather,
  handleBattleStartSilo,
  handleBattleStartUnload,
  handleBattleSupply,
  handleBattleSurrender,
  handleBattleToggleStealth,
  handleBattleToggleSubmerge,
  handleBattleUnload,
  handleBattleWait,
} from './tacticsSession';
import {
  handleBattleSetAiSpeed,
  handleBattleSetController,
  handleBattleSkipAiTurn,
  handleBattleStepAi,
  handleBattleTickAi,
} from './tacticsSessionAi';
import {
  createInitialTutorialProgress,
  createTutorialBattleSession,
  evaluateTutorialObjectives,
  findTriggeredTutorialPopup,
  getTutorialMission,
  type TutorialMissionId,
} from './tutorials/index';

export interface EngineEnv {
  readonly minigames: Partial<MinigameRegistry>;
}

const EMPTY_ENV: EngineEnv = { minigames: {} };

export function createInitialGameState(seed: string = DEFAULT_SEED): GameState {
  const cleanSeed = seed.trim() || DEFAULT_SEED;
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    seed: cleanSeed,
    rngState: hashSeed(cleanSeed),
    gamePhase: 'BATTLE',
    greeting: DEFAULT_GREETING,
    counter: 0,
    elapsedSeconds: 0,
    lastRoll: null,
    debugCommandsRun: 0,
    minigames: {
      active: null,
      lastOutcome: null,
      completedCount: 0,
    },
    battle: createInitialBattleSession(cleanSeed),
    tutorial: createInitialTutorialProgress(),
  };
}

function clampTick(deltaSeconds: number): number {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return 0;
  return Math.min(MAX_TICK_STEP_SECONDS, deltaSeconds);
}

function sameStringArray(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((val, idx) => val === b[idx]);
}

function appendCompletedMission(
  completed: readonly TutorialMissionId[],
  missionId: TutorialMissionId
): readonly TutorialMissionId[] {
  return completed.includes(missionId) ? completed : [...completed, missionId];
}

function syncActiveTutorial(state: GameState): GameState {
  const { tutorial, battle } = state;
  if (!tutorial.activeMissionId) return state;

  const mission = getTutorialMission(tutorial.activeMissionId);
  const evaluation = evaluateTutorialObjectives(mission, battle);
  const nextBattle = sameStringArray(battle.highlightedUnitIds, evaluation.activeHighlightUnitIds)
    ? battle
    : { ...battle, highlightedUnitIds: evaluation.activeHighlightUnitIds };

  const playerWon =
    nextBattle.tactical.winState.isGameOver && nextBattle.tactical.winState.winner === 'p1';
  const nextCompleted = playerWon
    ? appendCompletedMission(tutorial.completedMissionIds, tutorial.activeMissionId)
    : tutorial.completedMissionIds;

  const triggered =
    !tutorial.briefingOpen && tutorial.activePopupId === null && !playerWon
      ? findTriggeredTutorialPopup(mission, nextBattle, tutorial.seenPopupIds)
      : null;

  const nextTutorial =
    nextCompleted === tutorial.completedMissionIds && triggered === null
      ? tutorial
      : {
          ...tutorial,
          completedMissionIds: nextCompleted,
          seenPopupIds: triggered
            ? [...tutorial.seenPopupIds, triggered.id]
            : tutorial.seenPopupIds,
          activePopupId: triggered ? triggered.id : tutorial.activePopupId,
        };

  if (nextBattle === battle && nextTutorial === tutorial) return state;
  return { ...state, battle: nextBattle, tutorial: nextTutorial };
}

function handleTick(state: GameState, deltaSeconds: number): GameState {
  const dt = clampTick(deltaSeconds);
  if (dt === 0) return state;
  const nextBattle =
    state.gamePhase === 'BATTLE' ? handleBattleTickAi(state.battle, dt) : state.battle;
  const updated: GameState = {
    ...state,
    elapsedSeconds: Math.round((state.elapsedSeconds + dt) * 1000) / 1000,
    battle: nextBattle,
  };
  return nextBattle === state.battle ? updated : syncActiveTutorial(updated);
}

function handleIncrement(state: GameState, amount = 1): GameState {
  const stepAmt = Number.isFinite(amount) ? Math.trunc(amount) : 1;
  return { ...state, counter: state.counter + stepAmt };
}

function handleRoll(state: GameState): GameState {
  const rolled = nextRandomInt(state.rngState, 1, 100);
  return {
    ...state,
    rngState: rolled.nextState,
    lastRoll: rolled.value,
  };
}

function handleMinigameStart(
  state: GameState,
  kind: NonNullable<GameState['minigames']['active']>['kind'],
  env: EngineEnv
): GameState {
  if (!env.minigames[kind]) return state;
  const rolled = nextRandomInt(state.rngState, 1, 0x7fffffff);
  return {
    ...state,
    rngState: rolled.nextState,
    gamePhase: 'MINIGAME',
    minigames: {
      ...state.minigames,
      active: {
        kind,
        seed: rolled.value,
        attempt: state.minigames.completedCount + 1,
      },
    },
  };
}

function handleMinigameSubmit(
  state: GameState,
  log: Extract<GameAction, { type: 'MINIGAME_SUBMIT' }>['payload']['log'],
  env: EngineEnv
): GameState {
  const active = state.minigames.active;
  if (!active) return state;
  const binding = env.minigames[active.kind];
  if (!binding) return state;
  const outcome = binding.evaluate(normalizeLog({ ...log, seed: active.seed }, MAX_MINIGAME_STEPS));
  return {
    ...state,
    gamePhase: 'HELLO',
    counter: state.counter + (outcome.status === 'won' ? outcome.score : 0),
    minigames: {
      active: null,
      lastOutcome: outcome,
      completedCount: state.minigames.completedCount + 1,
    },
  };
}

function handleSetGreeting(state: GameState, greeting: string): GameState {
  const nextGreeting = greeting.trim();
  return nextGreeting ? { ...state, greeting: nextGreeting } : state;
}

function handleSetPhase(state: GameState, phase: GameState['gamePhase']): GameState {
  if (phase === 'MINIGAME' && !state.minigames.active) return state;
  return { ...state, gamePhase: phase };
}

function handleDebugSetCounter(state: GameState, value: number): GameState {
  const nextValue = Number.isFinite(value) ? Math.trunc(value) : state.counter;
  return { ...state, counter: nextValue };
}

function withBattle(
  state: GameState,
  nextBattle: GameState['battle'],
  preserveManualHighlights = false
): GameState {
  if (nextBattle === state.battle) return state;
  const updated = { ...state, battle: nextBattle };
  return preserveManualHighlights ? updated : syncActiveTutorial(updated);
}

function reduceBattleUnitAction(state: GameState, action: GameAction): GameState | null {
  switch (action.type) {
    case 'BATTLE_SELECT_TILE':
      return withBattle(state, handleBattleSelectTile(state.battle, action.payload));
    case 'BATTLE_FOCUS_NEXT_UNIT':
      return withBattle(state, handleBattleFocusNextUnit(state.battle));
    case 'BATTLE_FOCUS_PREV_UNIT':
      return withBattle(state, handleBattleFocusPrevUnit(state.battle));
    case 'BATTLE_SET_PATH':
      return withBattle(state, handleBattleSetPath(state.battle, action.payload.path));
    case 'BATTLE_MOVE_UNIT':
      return withBattle(
        state,
        handleBattleMove(state.battle, action.payload.to, action.payload.path)
      );
    case 'BATTLE_ATTACK':
      return withBattle(state, handleBattleAttack(state.battle, action.payload?.targetId));
    case 'BATTLE_WAIT':
      return withBattle(state, handleBattleWait(state.battle));
    case 'BATTLE_CAPTURE':
      return withBattle(state, handleBattleCapture(state.battle));
    case 'BATTLE_TOGGLE_SUBMERGE':
      return withBattle(state, handleBattleToggleSubmerge(state.battle));
    case 'BATTLE_TOGGLE_STEALTH':
      return withBattle(state, handleBattleToggleStealth(state.battle));
    case 'BATTLE_SUPPLY':
      return withBattle(state, handleBattleSupply(state.battle));
    case 'BATTLE_START_UNLOAD':
      return withBattle(state, handleBattleStartUnload(state.battle, action.payload.cargoUnitId));
    case 'BATTLE_UNLOAD_UNIT':
      return withBattle(
        state,
        handleBattleUnload(state.battle, action.payload.cargoUnitId, action.payload.destination)
      );
    case 'BATTLE_START_SILO':
      return withBattle(state, handleBattleStartSilo(state.battle));
    case 'BATTLE_CONFIRM_SILO':
      return withBattle(state, handleBattleConfirmSilo(state.battle, action.payload?.targetCoord));
    default:
      return null;
  }
}

function handleBattleResetAction(state: GameState): GameState {
  if (state.tutorial.activeMissionId) {
    return {
      ...state,
      battle: createTutorialBattleSession(state.tutorial.activeMissionId, state.battle.themeId),
      tutorial: {
        ...state.tutorial,
        briefingOpen: false,
        seenPopupIds: [],
        activePopupId: null,
      },
    };
  }
  if (state.battle.customMap) {
    return withBattle(
      state,
      createCustomMapBattleSession(state.seed, state.battle.customMap, {
        themeId: state.battle.themeId,
        fogOfWar: state.battle.tactical.fogOfWar,
        skipPrivacyCurtain: state.battle.skipPrivacyCurtain,
        luckEnabled: state.battle.tactical.luckEnabled,
        weather: state.battle.tactical.weather,
        maxTurns: state.battle.tactical.maxTurns,
        propertyWinTarget: state.battle.tactical.propertyWinTarget,
        controllers: state.battle.controllers,
      })
    );
  }
  return withBattle(
    state,
    createInitialBattleSession(state.seed, {
      mapId: state.battle.mapId,
      themeId: state.battle.themeId,
      fogOfWar: state.battle.tactical.fogOfWar,
      skipPrivacyCurtain: state.battle.skipPrivacyCurtain,
      luckEnabled: state.battle.tactical.luckEnabled,
      weather: state.battle.tactical.weather,
      maxTurns: state.battle.tactical.maxTurns,
      propertyWinTarget: state.battle.tactical.propertyWinTarget,
      controllers: state.battle.controllers,
    })
  );
}

function reduceBattleDebugAction(state: GameState, action: GameAction): GameState | null {
  switch (action.type) {
    case 'BATTLE_DEBUG_SET_HP':
      return withBattle(
        state,
        handleBattleDebugSetHp(state.battle, action.payload.unitId, action.payload.hp)
      );
    case 'BATTLE_DEBUG_SPAWN':
      return withBattle(
        state,
        handleBattleDebugSpawn(
          state.battle,
          action.payload.unitType,
          action.payload.playerId,
          action.payload.x,
          action.payload.y
        )
      );
    case 'BATTLE_DEBUG_SET_FUNDS':
      return withBattle(
        state,
        handleBattleDebugSetFunds(state.battle, action.payload.playerId, action.payload.amount)
      );
    case 'BATTLE_DEBUG_SET_FOW':
      return withBattle(state, handleBattleDebugSetFow(state.battle, action.payload.enabled));
    default:
      return null;
  }
}

function reduceBattleMetaAction(state: GameState, action: GameAction): GameState | null {
  const debugNext = reduceBattleDebugAction(state, action);
  if (debugNext !== null) return debugNext;

  switch (action.type) {
    case 'BATTLE_PRODUCE_UNIT':
      return withBattle(
        state,
        handleBattleProduce(state.battle, action.payload.factoryId, action.payload.unitType)
      );
    case 'BATTLE_CLOSE_PRODUCTION':
      return withBattle(state, handleBattleCloseProduction(state.battle));
    case 'BATTLE_CANCEL':
      return withBattle(state, handleBattleCancel(state.battle));
    case 'BATTLE_END_TURN':
      return withBattle(state, handleBattleEndTurn(state.battle));
    case 'BATTLE_STEP_AI':
      return withBattle(state, handleBattleStepAi(state.battle));
    case 'BATTLE_SKIP_AI_TURN':
      return withBattle(state, handleBattleSkipAiTurn(state.battle));
    case 'BATTLE_SET_AI_SPEED':
      return withBattle(state, handleBattleSetAiSpeed(state.battle, action.payload.speed));
    case 'BATTLE_SET_CONTROLLER':
      return withBattle(
        state,
        handleBattleSetController(state.battle, action.payload.playerId, action.payload.controller)
      );
    case 'BATTLE_SET_HIGHLIGHTS':
      return withBattle(
        state,
        handleBattleSetHighlights(state.battle, action.payload.unitIds),
        true
      );
    case 'BATTLE_DISMISS_PRIVACY':
      return withBattle(state, handleBattleDismissPrivacyCurtain(state.battle));
    case 'BATTLE_SET_WEATHER':
      return withBattle(state, handleBattleSetWeather(state.battle, action.payload.weather));
    case 'BATTLE_SURRENDER':
      return withBattle(state, handleBattleSurrender(state.battle));
    case 'BATTLE_SET_THEME':
      return withBattle(state, handleBattleSetTheme(state.battle, action.payload.themeId));
    case 'BATTLE_NEW_MATCH':
      return {
        ...state,
        battle: handleBattleNewMatch(state.seed, action.payload.options),
        tutorial: {
          ...state.tutorial,
          activeMissionId: null,
          briefingOpen: false,
          activePopupId: null,
        },
      };
    case 'BATTLE_START_CUSTOM_MAP':
      return {
        ...state,
        gamePhase: 'BATTLE',
        battle: createCustomMapBattleSession(
          state.seed,
          action.payload.map,
          action.payload.options
        ),
        tutorial: {
          ...state.tutorial,
          activeMissionId: null,
          briefingOpen: false,
          activePopupId: null,
        },
      };
    case 'BATTLE_RESET':
      return handleBattleResetAction(state);
    default:
      return null;
  }
}

function reduceTutorialAction(state: GameState, action: GameAction): GameState | null {
  switch (action.type) {
    case 'TUTORIAL_START_MISSION':
      return {
        ...state,
        gamePhase: 'BATTLE',
        battle: createTutorialBattleSession(action.payload.missionId, state.battle.themeId),
        tutorial: {
          ...state.tutorial,
          welcomeDismissed: true,
          activeMissionId: action.payload.missionId,
          briefingOpen: true,
          seenPopupIds: [],
          activePopupId: null,
        },
      };
    case 'TUTORIAL_EXIT_TO_SKIRMISH':
      return {
        ...state,
        gamePhase: 'BATTLE',
        battle: createInitialBattleSession(state.seed, { themeId: state.battle.themeId }),
        tutorial: {
          ...state.tutorial,
          activeMissionId: null,
          briefingOpen: false,
          seenPopupIds: [],
          activePopupId: null,
        },
      };
    case 'TUTORIAL_DISMISS_BRIEFING':
      return syncActiveTutorial({
        ...state,
        tutorial: { ...state.tutorial, briefingOpen: false },
      });
    case 'TUTORIAL_OPEN_BRIEFING':
      if (!state.tutorial.activeMissionId) return state;
      return {
        ...state,
        tutorial: { ...state.tutorial, briefingOpen: true },
      };
    case 'TUTORIAL_DISMISS_POPUP':
      return {
        ...state,
        tutorial: { ...state.tutorial, activePopupId: null },
      };
    case 'TUTORIAL_DISMISS_WELCOME':
      return {
        ...state,
        tutorial: { ...state.tutorial, welcomeDismissed: true },
      };
    case 'TUTORIAL_MARK_COMPLETED':
      return {
        ...state,
        tutorial: {
          ...state.tutorial,
          completedMissionIds: appendCompletedMission(
            state.tutorial.completedMissionIds,
            action.payload.missionId
          ),
        },
      };
    default:
      return null;
  }
}

export function createGameReducer(
  env: EngineEnv = EMPTY_ENV
): (state: GameState, action: GameAction) => GameState {
  return function gameReducer(state: GameState, action: GameAction): GameState {
    const unitNext = reduceBattleUnitAction(state, action);
    if (unitNext !== null) return unitNext;
    const metaNext = reduceBattleMetaAction(state, action);
    if (metaNext !== null) return metaNext;
    const tutorialNext = reduceTutorialAction(state, action);
    if (tutorialNext !== null) return tutorialNext;

    switch (action.type) {
      case 'TICK':
        return handleTick(state, action.payload.deltaSeconds);
      case 'INCREMENT_COUNTER':
        return handleIncrement(state, action.payload?.amount);
      case 'ROLL_RANDOM':
        return handleRoll(state);
      case 'SET_GREETING':
        return handleSetGreeting(state, action.payload.greeting);
      case 'SET_PHASE':
        return handleSetPhase(state, action.payload.phase);
      case 'MINIGAME_START':
        return handleMinigameStart(state, action.payload.kind, env);
      case 'MINIGAME_SUBMIT':
        return handleMinigameSubmit(state, action.payload.log, env);
      case 'MINIGAME_CANCEL':
        return {
          ...state,
          gamePhase: state.gamePhase === 'MINIGAME' ? 'HELLO' : state.gamePhase,
          minigames: { ...state.minigames, active: null },
        };
      case 'RESET_RUN':
        return createInitialGameState(action.payload?.seed ?? state.seed);
      case 'HYDRATE_STATE':
        return action.payload.state;
      case 'DEBUG_SET_COUNTER':
        return handleDebugSetCounter(state, action.payload.value);
      case 'DEBUG_RECORD_COMMAND':
        return { ...state, debugCommandsRun: state.debugCommandsRun + 1 };
      default:
        return state;
    }
  };
}
