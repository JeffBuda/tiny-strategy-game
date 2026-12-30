/**
 * Exhaustive command registry: every GameAction declares who may call it, its risk tier,
 * and its payload keys. Adding an action to `GameAction` fails typecheck until listed here.
 */
import type { GameAction } from './gameStateMachine.types';

export type CommandCaller = 'ui' | 'console' | 'system';

export type CommandRisk = 'read' | 'navigate' | 'mutate' | 'reset' | 'internal';

type PayloadKeys<Action> = Action extends { payload?: infer Payload }
  ? keyof NonNullable<Payload>
  : never;

export type CommandArg<T extends GameAction['type']> = PayloadKeys<
  Extract<GameAction, { type: T }>
>;

export interface CommandSpec<T extends GameAction['type'] = GameAction['type']> {
  readonly callers: readonly CommandCaller[];
  readonly risk: CommandRisk;
  readonly args: readonly CommandArg<T>[];
}

export const COMMANDS: { readonly [K in GameAction['type']]: CommandSpec<K> } = {
  TICK: { callers: ['system'], risk: 'internal', args: ['deltaSeconds'] },
  INCREMENT_COUNTER: { callers: ['ui', 'console'], risk: 'mutate', args: ['amount'] },
  ROLL_RANDOM: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  SET_GREETING: { callers: ['ui', 'console'], risk: 'mutate', args: ['greeting'] },
  SET_PHASE: { callers: ['ui', 'console'], risk: 'navigate', args: ['phase'] },
  MINIGAME_START: { callers: ['ui', 'console'], risk: 'navigate', args: ['kind'] },
  MINIGAME_SUBMIT: { callers: ['ui'], risk: 'mutate', args: ['log'] },
  MINIGAME_CANCEL: { callers: ['ui', 'console'], risk: 'navigate', args: [] },
  RESET_RUN: { callers: ['ui', 'console'], risk: 'reset', args: ['seed'] },
  HYDRATE_STATE: { callers: ['system'], risk: 'internal', args: ['state'] },
  DEBUG_SET_COUNTER: { callers: ['console'], risk: 'mutate', args: ['value'] },
  DEBUG_RECORD_COMMAND: { callers: ['console'], risk: 'internal', args: [] },
  BATTLE_SELECT_TILE: { callers: ['ui', 'console'], risk: 'mutate', args: ['x', 'y'] },
  BATTLE_FOCUS_NEXT_UNIT: { callers: ['ui', 'console'], risk: 'navigate', args: [] },
  BATTLE_FOCUS_PREV_UNIT: { callers: ['ui', 'console'], risk: 'navigate', args: [] },
  BATTLE_SET_PATH: { callers: ['ui'], risk: 'mutate', args: ['path'] },
  BATTLE_MOVE_UNIT: { callers: ['ui', 'console'], risk: 'mutate', args: ['to', 'path'] },
  BATTLE_ATTACK: { callers: ['ui', 'console'], risk: 'mutate', args: ['targetId'] },
  BATTLE_WAIT: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_CAPTURE: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_TOGGLE_SUBMERGE: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_TOGGLE_STEALTH: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_SUPPLY: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_START_UNLOAD: { callers: ['ui'], risk: 'mutate', args: ['cargoUnitId'] },
  BATTLE_UNLOAD_UNIT: {
    callers: ['ui', 'console'],
    risk: 'mutate',
    args: ['cargoUnitId', 'destination'],
  },
  BATTLE_START_SILO: { callers: ['ui'], risk: 'mutate', args: [] },
  BATTLE_CONFIRM_SILO: { callers: ['ui', 'console'], risk: 'mutate', args: ['targetCoord'] },
  BATTLE_PRODUCE_UNIT: {
    callers: ['ui', 'console'],
    risk: 'mutate',
    args: ['factoryId', 'unitType'],
  },
  BATTLE_CLOSE_PRODUCTION: { callers: ['ui'], risk: 'mutate', args: [] },
  BATTLE_CANCEL: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_END_TURN: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_STEP_AI: { callers: ['ui', 'console', 'system'], risk: 'mutate', args: [] },
  BATTLE_SKIP_AI_TURN: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_SET_AI_SPEED: { callers: ['ui', 'console'], risk: 'mutate', args: ['speed'] },
  BATTLE_SET_CONTROLLER: {
    callers: ['ui', 'console'],
    risk: 'mutate',
    args: ['playerId', 'controller'],
  },
  BATTLE_SET_HIGHLIGHTS: { callers: ['ui', 'console'], risk: 'mutate', args: ['unitIds'] },
  BATTLE_DISMISS_PRIVACY: { callers: ['ui'], risk: 'mutate', args: [] },
  BATTLE_SET_WEATHER: { callers: ['ui', 'console'], risk: 'mutate', args: ['weather'] },
  BATTLE_SURRENDER: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_SET_THEME: { callers: ['ui', 'console'], risk: 'mutate', args: ['themeId'] },
  BATTLE_NEW_MATCH: { callers: ['ui', 'console'], risk: 'reset', args: ['options'] },
  BATTLE_START_CUSTOM_MAP: { callers: ['ui', 'console'], risk: 'reset', args: ['map', 'options'] },
  BATTLE_RESET: { callers: ['ui', 'console'], risk: 'reset', args: [] },
  BATTLE_DEBUG_SET_HP: { callers: ['console'], risk: 'mutate', args: ['unitId', 'hp'] },
  BATTLE_DEBUG_SPAWN: {
    callers: ['console'],
    risk: 'mutate',
    args: ['unitType', 'playerId', 'x', 'y'],
  },
  BATTLE_DEBUG_SET_FUNDS: { callers: ['console'], risk: 'mutate', args: ['playerId', 'amount'] },
  BATTLE_DEBUG_SET_FOW: { callers: ['console'], risk: 'mutate', args: ['enabled'] },
  TUTORIAL_START_MISSION: { callers: ['ui', 'console'], risk: 'reset', args: ['missionId'] },
  TUTORIAL_EXIT_TO_SKIRMISH: { callers: ['ui', 'console'], risk: 'reset', args: [] },
  TUTORIAL_DISMISS_BRIEFING: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  TUTORIAL_OPEN_BRIEFING: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  TUTORIAL_DISMISS_POPUP: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  TUTORIAL_DISMISS_WELCOME: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  TUTORIAL_MARK_COMPLETED: { callers: ['console'], risk: 'mutate', args: ['missionId'] },
};

export function isCommandType(value: string): value is GameAction['type'] {
  return Object.prototype.hasOwnProperty.call(COMMANDS, value);
}

export const COMMAND_TYPES: readonly GameAction['type'][] =
  Object.keys(COMMANDS).filter(isCommandType);
