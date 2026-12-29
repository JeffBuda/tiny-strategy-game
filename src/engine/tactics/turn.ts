import { resolveProduceUnit, resolveTurnStartEconomy } from './economy';
import { buildTraceEntry, hashState, replayWithStepper } from './trace';
import type {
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
} from './types';

export interface CreateTacticalStateInput {
  readonly seed: number;
  readonly playerOrder?: readonly PlayerId[];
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

  return {
    turn: 1,
    playerOrder: players,
    eliminatedPlayers: [],
    activePlayerId: firstPlayer,
    phase: 'TURN_START',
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
  const nextState: TacticalGameState = {
    ...state,
    phase: 'ORDERS',
    units: economy.units,
    funds: economy.funds,
    traceSequence: seq,
  };
  return accept(state, nextState, command, [beganEvent, ...economy.events]);
}

function handleEndTurn(
  state: TacticalGameState,
  command: Extract<TacticalCommand, { readonly type: 'END_TURN' }>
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
  const nextState: TacticalGameState = {
    ...state,
    turn: nextTurn,
    activePlayerId: nextPlayer,
    phase: 'TURN_START',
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
  return accept(state, nextState, command, [event]);
}

function handleSurrender(
  state: TacticalGameState,
  command: Extract<TacticalCommand, { readonly type: 'SURRENDER' }>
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
      phase: 'GAME_OVER',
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
    phase: command.playerId === state.activePlayerId ? 'TURN_START' : 'ORDERS',
    traceSequence: seq,
  };
  return accept(state, nextState, command, [surrenderedEvent]);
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

  switch (command.type) {
    case 'BEGIN_TURN':
      return handleBeginTurn(state, command, config);
    case 'END_TURN':
      return handleEndTurn(state, command);
    case 'PRODUCE_UNIT': {
      if (state.phase !== 'ORDERS') {
        return reject(state, `PRODUCE_UNIT is only valid in ORDERS (current: ${state.phase})`);
      }
      const seq = state.traceSequence + 1;
      const produced = resolveProduceUnit(state, command.factoryId, command.unitType, config, seq);
      if (!produced.ok) return reject(state, produced.reason);
      return accept(state, produced.nextState, command, produced.events);
    }
    case 'SURRENDER':
      return handleSurrender(state, command);
    default:
      return reject(state, `command "${command.type}" is not implemented in Slice 1`);
  }
}

export function replay(
  initialState: TacticalGameState,
  commands: readonly TacticalCommand[],
  config: TacticalGameConfig
): ReplayResult {
  return replayWithStepper(initialState, commands, config, step);
}
