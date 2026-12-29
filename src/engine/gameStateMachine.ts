import { createInitialBattleState } from './battleMap';
import {
  handleBattleActivateCoPower,
  handleBattleAttack,
  handleBattleCancel,
  handleBattleCapture,
  handleBattleDebugFiredUp,
  handleBattleDebugSetHp,
  handleBattleDebugSpawn,
  handleBattleEndTurn,
  handleBattleMove,
  handleBattleSelectTile,
  handleBattleSetPath,
  handleBattleToggleDive,
  handleBattleWait,
} from './battleReducer';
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
    battle: createInitialBattleState(),
  };
}

function clampTick(deltaSeconds: number): number {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return 0;
  return Math.min(MAX_TICK_STEP_SECONDS, deltaSeconds);
}

function handleTick(state: GameState, deltaSeconds: number): GameState {
  const dt = clampTick(deltaSeconds);
  if (dt === 0) return state;
  return {
    ...state,
    elapsedSeconds: Math.round((state.elapsedSeconds + dt) * 1000) / 1000,
  };
}

function handleIncrement(state: GameState, amount = 1): GameState {
  const step = Number.isFinite(amount) ? Math.trunc(amount) : 1;
  return { ...state, counter: state.counter + step };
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

function reduceBattleAction(state: GameState, action: GameAction): GameState | null {
  switch (action.type) {
    case 'BATTLE_SELECT_TILE':
      return { ...state, battle: handleBattleSelectTile(state.battle, action.payload) };
    case 'BATTLE_SET_PATH':
      return { ...state, battle: handleBattleSetPath(state.battle, action.payload.path) };
    case 'BATTLE_MOVE_UNIT':
      return {
        ...state,
        battle: handleBattleMove(state.battle, action.payload.to, action.payload.path),
      };
    case 'BATTLE_ATTACK': {
      const res = handleBattleAttack(state.battle, state.rngState, action.payload?.targetId);
      return { ...state, battle: res.battle, rngState: res.rngState };
    }
    case 'BATTLE_WAIT':
      return { ...state, battle: handleBattleWait(state.battle) };
    case 'BATTLE_CAPTURE':
      return { ...state, battle: handleBattleCapture(state.battle) };
    case 'BATTLE_TOGGLE_DIVE':
      return { ...state, battle: handleBattleToggleDive(state.battle) };
    case 'BATTLE_CANCEL':
      return { ...state, battle: handleBattleCancel(state.battle) };
    case 'BATTLE_ACTIVATE_CO_POWER':
      return { ...state, battle: handleBattleActivateCoPower(state.battle) };
    case 'BATTLE_END_TURN':
      return { ...state, battle: handleBattleEndTurn(state.battle) };
    case 'BATTLE_RESET':
      return { ...state, battle: createInitialBattleState() };
    case 'BATTLE_DEBUG_FIRED_UP':
      return {
        ...state,
        battle: handleBattleDebugFiredUp(
          state.battle,
          action.payload.faction,
          action.payload.active
        ),
      };
    case 'BATTLE_DEBUG_SET_HP':
      return {
        ...state,
        battle: handleBattleDebugSetHp(state.battle, action.payload.unitId, action.payload.hp),
      };
    case 'BATTLE_DEBUG_SPAWN':
      return {
        ...state,
        battle: handleBattleDebugSpawn(
          state.battle,
          action.payload.unitType,
          action.payload.faction,
          action.payload.x,
          action.payload.y
        ),
      };
    default:
      return null;
  }
}

export function createGameReducer(
  env: EngineEnv = EMPTY_ENV
): (state: GameState, action: GameAction) => GameState {
  return function gameReducer(state: GameState, action: GameAction): GameState {
    const battleNext = reduceBattleAction(state, action);
    if (battleNext !== null) return battleNext;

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
