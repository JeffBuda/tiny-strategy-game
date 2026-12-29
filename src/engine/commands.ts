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
  BATTLE_SET_PATH: { callers: ['ui'], risk: 'mutate', args: ['path'] },
  BATTLE_MOVE_UNIT: { callers: ['ui', 'console'], risk: 'mutate', args: ['to', 'path'] },
  BATTLE_ATTACK: { callers: ['ui', 'console'], risk: 'mutate', args: ['targetId'] },
  BATTLE_WAIT: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_CAPTURE: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_TOGGLE_DIVE: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_CANCEL: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_ACTIVATE_CO_POWER: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_END_TURN: { callers: ['ui', 'console'], risk: 'mutate', args: [] },
  BATTLE_RESET: { callers: ['ui', 'console'], risk: 'reset', args: [] },
  BATTLE_DEBUG_FIRED_UP: { callers: ['console'], risk: 'mutate', args: ['faction', 'active'] },
  BATTLE_DEBUG_SET_HP: { callers: ['console'], risk: 'mutate', args: ['unitId', 'hp'] },
  BATTLE_DEBUG_SPAWN: {
    callers: ['console'],
    risk: 'mutate',
    args: ['unitType', 'faction', 'x', 'y'],
  },
};

export function isCommandType(value: string): value is GameAction['type'] {
  return Object.prototype.hasOwnProperty.call(COMMANDS, value);
}

export const COMMAND_TYPES: readonly GameAction['type'][] =
  Object.keys(COMMANDS).filter(isCommandType);
