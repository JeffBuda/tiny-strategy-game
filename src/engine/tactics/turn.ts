import { resolveCaptureProperty } from './capture';
import { resolveAttackUnit, resolveFireSilo } from './combat';
import { resolveProduceUnit, resolveTurnStartEconomy } from './economy';
import {
  resolveMoveUnit,
  resolveSetWeather,
  resolveSupplyAdjacent,
  resolveToggleConcealment,
  resolveUndoMove,
  resolveWaitUnit,
} from './movement';
import { buildTraceEntry, hashState, replayWithStepper } from './trace';
import { resolveJoinUnits, resolveLoadUnit, resolveUnloadUnit } from './transport';
import type {
  ActionResolution,
  DomainEvent,
  PlayerId,
  ReplayResult,
  StepResult,
  TacticalCommand,
  TacticalGameConfig,
  TacticalGameState,
  TacticalMap,
  TacticalProperty,
  TacticalUnit,
  WeatherId,
} from './types';
import {
  applyPostActionEliminations,
  evaluateTurnLimitVictory,
  neutralizePlayerProperties,
} from './victory';

export interface CreateTacticalStateInput {
  readonly seed: number;
  readonly playerOrder?: readonly PlayerId[];
  readonly fogOfWar?: boolean;
  readonly luckEnabled?: boolean;
  readonly weather?: WeatherId;
  readonly propertyWinTarget?: number | null;
  readonly maxTurns?: number | null;
  readonly map: TacticalMap;
  readonly units?: Readonly<Record<string, TacticalUnit | undefined>>;
  readonly properties?: Readonly<Record<string, TacticalProperty | undefined>>;
  readonly startingFunds?: Partial<Readonly<Record<PlayerId, number>>>;
}

export function createTacticalState(
  input: CreateTacticalStateInput,
  config: TacticalGameConfig
): TacticalGameState {
  const players: readonly PlayerId[] =
    input.playerOrder && input.playerOrder.length >= 2 ? input.playerOrder : ['p1', 'p2'];
  const firstPlayer = players.at(0) ?? 'p1';
  const baseFunds = config.rules.startingFunds;
  const weather =
    input.weather && config.weather[input.weather] !== undefined
      ? input.weather
      : config.defaultWeather;

  return {
    turn: 1,
    playerOrder: players,
    eliminatedPlayers: [],
    activePlayerId: firstPlayer,
    phase: 'TURN_START',
    fogOfWar: Boolean(input.fogOfWar),
    luckEnabled: input.luckEnabled ?? true,
    weather,
    propertyWinTarget: input.propertyWinTarget ?? null,
    maxTurns: input.maxTurns ?? null,
    pendingAction: null,
    rngState: { seed: input.seed >>> 0, callCount: 0 },
    configHash: config.configHash,
    map: input.map,
    units: input.units ?? {},
    properties: input.properties ?? {},
    funds: {
      p1: input.startingFunds?.p1 ?? baseFunds,
      p2: input.startingFunds?.p2 ?? baseFunds,
      p3: input.startingFunds?.p3 ?? baseFunds,
      p4: input.startingFunds?.p4 ?? baseFunds,
    },
    coEnergy: { p1: 0, p2: 0, p3: 0, p4: 0 },
    activeCoTier: { p1: 'none', p2: 'none', p3: 'none', p4: 'none' },
    winState: { isGameOver: false, winner: null },
    traceSequence: 0,
    nextUnitSeq: Object.keys(input.units ?? {}).length + 1,
  };
}

function reject(state: TacticalGameState, reason: string): StepResult {
  return {
    ok: false,
    reason,
    nextState: state,
    events: [],
    traceEntry: null,
  };
}

function accept(
  preState: TacticalGameState,
  nextState: TacticalGameState,
  command: TacticalCommand,
  events: readonly DomainEvent[]
): StepResult {
  const preHash = hashState(preState);
  const postHash = hashState(nextState);
  const traceEntry = buildTraceEntry(
    nextState.traceSequence,
    command,
    preHash,
    postHash,
    nextState.rngState.callCount,
    events
  );
  return { ok: true, nextState, events, traceEntry };
}

function findNextPlayer(
  playerOrder: readonly PlayerId[],
  eliminated: readonly PlayerId[],
  currentPlayer: PlayerId
): { readonly nextPlayer: PlayerId; readonly wrapped: boolean } {
  const activePlayers = playerOrder.filter((p) => !eliminated.includes(p));
  if (activePlayers.length === 0) return { nextPlayer: currentPlayer, wrapped: false };
  const curIdx = playerOrder.indexOf(currentPlayer);
  const orderedAfter = [
    ...playerOrder.slice(curIdx + 1).map((p) => ({ player: p, wrapped: false })),
    ...playerOrder.slice(0, curIdx + 1).map((p) => ({ player: p, wrapped: true })),
  ];
  const found = orderedAfter.find((entry) => !eliminated.includes(entry.player));
  return found
    ? { nextPlayer: found.player, wrapped: found.wrapped }
    : { nextPlayer: currentPlayer, wrapped: false };
}

function handleBeginTurn(
  state: TacticalGameState,
  command: Extract<TacticalCommand, { readonly type: 'BEGIN_TURN' }>,
  config: TacticalGameConfig
): StepResult {
  if (state.phase !== 'TURN_START') {
    return reject(state, `BEGIN_TURN is only valid in TURN_START (current: ${state.phase})`);
  }
  const seq = state.traceSequence + 1;
  const economy = resolveTurnStartEconomy(state, state.activePlayerId, config, seq);
  const beganEvent: DomainEvent = {
    eventId: `evt-${seq}-0`,
    type: 'TURN_BEGAN',
    payload: { turn: state.turn, playerId: state.activePlayerId },
  };
  const baseState: TacticalGameState = {
    ...state,
    phase: 'ORDERS',
    units: economy.units,
    properties: economy.properties,
    funds: economy.funds,
    pendingAction: null,
    traceSequence: seq,
  };
  const baseEvents: readonly DomainEvent[] = [beganEvent, ...economy.events];
  const postElim = applyPostActionEliminations(
    state,
    baseState,
    config,
    seq,
    baseEvents.length + 1
  );
  return accept(state, postElim.nextState, command, [...baseEvents, ...postElim.events]);
}

function handleEndTurn(
  state: TacticalGameState,
  command: Extract<TacticalCommand, { readonly type: 'END_TURN' }>,
  config: TacticalGameConfig
): StepResult {
  if (state.phase !== 'ORDERS') {
    return reject(state, `END_TURN is only valid in ORDERS (current: ${state.phase})`);
  }
  const seq = state.traceSequence + 1;
  const { nextPlayer, wrapped } = findNextPlayer(
    state.playerOrder,
    state.eliminatedPlayers,
    state.activePlayerId
  );
  const nextTurn = wrapped ? state.turn + 1 : state.turn;
  const baseState: TacticalGameState = {
    ...state,
    turn: nextTurn,
    activePlayerId: nextPlayer,
    phase: 'TURN_START',
    pendingAction: null,
    traceSequence: seq,
  };
  const event: DomainEvent = {
    eventId: `evt-${seq}-1`,
    type: 'TURN_ENDED',
    payload: {
      endedPlayerId: state.activePlayerId,
      nextPlayerId: nextPlayer,
      nextTurn,
    },
  };
  if (wrapped && state.maxTurns !== null && nextTurn > state.maxTurns) {
    const turnLimit = evaluateTurnLimitVictory(baseState, config, seq, 2);
    return accept(state, turnLimit.nextState, command, [event, turnLimit.event]);
  }
  return accept(state, baseState, command, [event]);
}

function handleSurrender(
  state: TacticalGameState,
  command: Extract<TacticalCommand, { readonly type: 'SURRENDER' }>,
  config: TacticalGameConfig
): StepResult {
  if (state.phase !== 'ORDERS') {
    return reject(state, `SURRENDER is only valid in ORDERS (current: ${state.phase})`);
  }
  if (
    !state.playerOrder.includes(command.playerId) ||
    state.eliminatedPlayers.includes(command.playerId)
  ) {
    return reject(state, `player "${command.playerId}" is not an active participant`);
  }
  const seq = state.traceSequence + 1;
  const nextEliminated = [...state.eliminatedPlayers, command.playerId];
  const remaining = state.playerOrder.filter((p) => !nextEliminated.includes(p));

  const remainingUnits = Object.entries(state.units).reduce<
    Readonly<Record<string, TacticalUnit | undefined>>
  >((acc, [id, unit]) => {
    if (!unit || unit.owner === command.playerId) return acc;
    return { ...acc, [id]: unit };
  }, {});
  const nextProperties = neutralizePlayerProperties(state.properties, command.playerId, config);

  const surrenderedEvent: DomainEvent = {
    eventId: `evt-${seq}-1`,
    type: 'PLAYER_SURRENDERED',
    payload: { playerId: command.playerId },
  };

  if (remaining.length <= 1) {
    const winner = remaining.at(0) ?? null;
    const victoryEvent: DomainEvent = {
      eventId: `evt-${seq}-2`,
      type: 'VICTORY_DECLARED',
      payload: { winner, reason: 'surrender' },
    };
    const nextState: TacticalGameState = {
      ...state,
      eliminatedPlayers: nextEliminated,
      units: remainingUnits,
      properties: nextProperties,
      phase: 'GAME_OVER',
      pendingAction: null,
      winState: { isGameOver: true, winner },
      traceSequence: seq,
    };
    return accept(state, nextState, command, [surrenderedEvent, victoryEvent]);
  }

  const rotated =
    command.playerId === state.activePlayerId
      ? findNextPlayer(state.playerOrder, nextEliminated, state.activePlayerId)
      : { nextPlayer: state.activePlayerId, wrapped: false };

  const nextState: TacticalGameState = {
    ...state,
    turn: rotated.wrapped ? state.turn + 1 : state.turn,
    activePlayerId: rotated.nextPlayer,
    eliminatedPlayers: nextEliminated,
    units: remainingUnits,
    properties: nextProperties,
    phase: command.playerId === state.activePlayerId ? 'TURN_START' : 'ORDERS',
    pendingAction: command.playerId === state.activePlayerId ? null : state.pendingAction,
    traceSequence: seq,
  };
  return accept(state, nextState, command, [surrenderedEvent]);
}

function checkPendingActionLock(state: TacticalGameState, command: TacticalCommand): string | null {
  const pending = state.pendingAction;
  if (!pending) return null;
  if (command.type === 'UNDO_MOVE' || command.type === 'SURRENDER') return null;
  if (command.type === 'ATTACK_UNIT' && command.attackerId === pending.unitId) return null;
  if (command.type === 'UNLOAD_UNIT' && command.transportId === pending.unitId) return null;
  if (
    (command.type === 'WAIT_UNIT' ||
      command.type === 'CAPTURE_PROPERTY' ||
      command.type === 'FIRE_SILO' ||
      command.type === 'SUPPLY_ADJACENT' ||
      command.type === 'SUBMERGE_UNIT' ||
      command.type === 'SURFACE_UNIT' ||
      command.type === 'ENABLE_STEALTH' ||
      command.type === 'DISABLE_STEALTH') &&
    command.unitId === pending.unitId
  ) {
    return null;
  }
  return `resolve pending action for unit "${pending.unitId}" first`;
}

function finalizeOrdersResolution(
  state: TacticalGameState,
  command: TacticalCommand,
  resolution: ActionResolution
): StepResult {
  if (!resolution.ok) return reject(state, resolution.reason);
  return accept(state, resolution.nextState, command, resolution.events);
}

function dispatchOrdersCommand(
  state: TacticalGameState,
  command: TacticalCommand,
  config: TacticalGameConfig
): StepResult {
  if (state.phase !== 'ORDERS') {
    return reject(state, `${command.type} is only valid in ORDERS (current: ${state.phase})`);
  }
  const seq = state.traceSequence + 1;
  switch (command.type) {
    case 'PRODUCE_UNIT':
      return finalizeOrdersResolution(
        state,
        command,
        resolveProduceUnit(state, command.factoryId, command.unitType, config, seq)
      );
    case 'MOVE_UNIT':
      return finalizeOrdersResolution(
        state,
        command,
        resolveMoveUnit(state, command.unitId, command.path, config, seq)
      );
    case 'UNDO_MOVE':
      return finalizeOrdersResolution(state, command, resolveUndoMove(state, seq));
    case 'WAIT_UNIT':
      return finalizeOrdersResolution(state, command, resolveWaitUnit(state, command.unitId, seq));
    case 'ATTACK_UNIT': {
      const attacked = resolveAttackUnit(
        state,
        command.attackerId,
        command.defenderId,
        config,
        seq
      );
      if (!attacked.ok) return reject(state, attacked.reason);
      const postElim = applyPostActionEliminations(
        state,
        attacked.nextState,
        config,
        seq,
        attacked.events.length + 1
      );
      return accept(state, postElim.nextState, command, [...attacked.events, ...postElim.events]);
    }
    case 'CAPTURE_PROPERTY':
      return finalizeOrdersResolution(
        state,
        command,
        resolveCaptureProperty(state, command.unitId, command.propertyId, config, seq)
      );
    case 'FIRE_SILO':
      return finalizeOrdersResolution(
        state,
        command,
        resolveFireSilo(state, command.unitId, command.targetCoord, config, seq)
      );
    case 'LOAD_UNIT':
      return finalizeOrdersResolution(
        state,
        command,
        resolveLoadUnit(state, command.cargoUnitId, command.transportId, command.path, config, seq)
      );
    case 'UNLOAD_UNIT':
      return finalizeOrdersResolution(
        state,
        command,
        resolveUnloadUnit(
          state,
          command.transportId,
          command.cargoUnitId,
          command.destination,
          config,
          seq
        )
      );
    case 'JOIN_UNITS':
      return finalizeOrdersResolution(
        state,
        command,
        resolveJoinUnits(
          state,
          command.sourceUnitId,
          command.targetUnitId,
          command.path,
          config,
          seq
        )
      );
    case 'SUBMERGE_UNIT':
      return finalizeOrdersResolution(
        state,
        command,
        resolveToggleConcealment(state, command.unitId, 'submerge', config, seq)
      );
    case 'SURFACE_UNIT':
      return finalizeOrdersResolution(
        state,
        command,
        resolveToggleConcealment(state, command.unitId, 'surface', config, seq)
      );
    case 'ENABLE_STEALTH':
      return finalizeOrdersResolution(
        state,
        command,
        resolveToggleConcealment(state, command.unitId, 'stealth_on', config, seq)
      );
    case 'DISABLE_STEALTH':
      return finalizeOrdersResolution(
        state,
        command,
        resolveToggleConcealment(state, command.unitId, 'stealth_off', config, seq)
      );
    case 'SUPPLY_ADJACENT':
      return finalizeOrdersResolution(
        state,
        command,
        resolveSupplyAdjacent(state, command.unitId, config, seq)
      );
    case 'SET_WEATHER':
      return finalizeOrdersResolution(
        state,
        command,
        resolveSetWeather(state, command.weather, config, seq)
      );
    default:
      return reject(state, `command "${command.type}" is not implemented yet`);
  }
}

/**
 * Pure, never-throw FSM command dispatcher.
 * Rejections return `{ ok: false, nextState: state, events: [], traceEntry: null }`
 * preserving exact referential identity (`result.nextState === state`).
 */
export function step(
  state: TacticalGameState,
  command: TacticalCommand,
  config: TacticalGameConfig
): StepResult {
  if (state.winState.isGameOver || state.phase === 'GAME_OVER') {
    return reject(state, 'game is already over');
  }
  if (state.configHash !== config.configHash) {
    return reject(state, 'configHash mismatch between state and active config');
  }
  const lockError = checkPendingActionLock(state, command);
  if (lockError !== null) return reject(state, lockError);

  switch (command.type) {
    case 'BEGIN_TURN':
      return handleBeginTurn(state, command, config);
    case 'END_TURN':
      return handleEndTurn(state, command, config);
    case 'SURRENDER':
      return handleSurrender(state, command, config);
    default:
      return dispatchOrdersCommand(state, command, config);
  }
}

export function replay(
  initialState: TacticalGameState,
  commands: readonly TacticalCommand[],
  config: TacticalGameConfig
): ReplayResult {
  return replayWithStepper(initialState, commands, config, step);
}
