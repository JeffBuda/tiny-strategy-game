import type {
  DomainEvent,
  PlayerId,
  TacticalGameConfig,
  TacticalGameState,
  TacticalProperty,
  TacticalUnit,
} from './types';
import { findOnMapUnitAt } from './visibility';

function makeEvent(
  seq: number,
  idx: number,
  type: string,
  payload: Readonly<Record<string, unknown>>
): DomainEvent {
  return { eventId: `evt-${seq}-${idx}`, type, payload };
}

function countPlayerUnits(
  units: Readonly<Record<string, TacticalUnit | undefined>>,
  playerId: PlayerId
): number {
  return Object.values(units).filter((u) => u?.owner === playerId).length;
}

function canPlayerProduceAnyUnit(
  state: TacticalGameState,
  playerId: PlayerId,
  config: TacticalGameConfig
): boolean {
  const funds = state.funds[playerId];
  return Object.values(state.properties).some((prop) => {
    if (prop?.owner !== playerId) return false;
    const tSpec = config.terrain[prop.type];
    if (!tSpec || tSpec.produces.length === 0) return false;
    if (findOnMapUnitAt(state, prop.position) !== undefined) return false;
    return config.unitIds.some((uId) => {
      const uSpec = config.units[uId];
      return uSpec !== undefined && tSpec.produces.includes(uSpec.domain) && uSpec.cost <= funds;
    });
  });
}

/** Neutralize all properties owned by an eliminated or surrendered player. */
export function neutralizePlayerProperties(
  properties: Readonly<Record<string, TacticalProperty | undefined>>,
  playerId: PlayerId,
  config: TacticalGameConfig
): Readonly<Record<string, TacticalProperty | undefined>> {
  const maxPts = config.rules.capturePointsMax;
  return Object.entries(properties).reduce<Readonly<Record<string, TacticalProperty | undefined>>>(
    (acc, [id, prop]) => {
      if (!prop) return acc;
      if (prop.owner === playerId) {
        return { ...acc, [id]: { ...prop, owner: null, capturePoints: maxPts } };
      }
      return { ...acc, [id]: prop };
    },
    {}
  );
}

/**
 * Evaluate config-driven elimination (`zero_units` or `zero_units_and_production`)
 * for any non-eliminated player who lost units during an action (combat or 0-fuel upkeep).
 */
export function applyPostActionEliminations(
  preState: TacticalGameState,
  nextState: TacticalGameState,
  config: TacticalGameConfig,
  seq: number,
  eventOffset: number
): {
  readonly nextState: TacticalGameState;
  readonly events: readonly DomainEvent[];
} {
  if (nextState.winState.isGameOver) return { nextState, events: [] };

  const newlyEliminated = nextState.playerOrder.filter((p) => {
    if (nextState.eliminatedPlayers.includes(p)) return false;
    const beforeCount = countPlayerUnits(preState.units, p);
    const afterCount = countPlayerUnits(nextState.units, p);
    if (beforeCount <= 0 || afterCount > 0) return false;
    if (config.rules.eliminationRule === 'zero_units_and_production') {
      return !canPlayerProduceAnyUnit(nextState, p, config);
    }
    return true;
  });

  if (newlyEliminated.length === 0) return { nextState, events: [] };

  const nextEliminated = [...nextState.eliminatedPlayers, ...newlyEliminated];
  const nextProperties = newlyEliminated.reduce<
    Readonly<Record<string, TacticalProperty | undefined>>
  >((acc, p) => neutralizePlayerProperties(acc, p, config), nextState.properties);

  const elimEvents = newlyEliminated.map((p, idx) =>
    makeEvent(seq, eventOffset + idx, 'PLAYER_ELIMINATED', {
      playerId: p,
      reason: config.rules.eliminationRule,
    })
  );

  const remaining = nextState.playerOrder.filter((p) => !nextEliminated.includes(p));
  if (remaining.length <= 1) {
    const winner = remaining.at(0) ?? null;
    const victoryEvent = makeEvent(seq, eventOffset + elimEvents.length, 'VICTORY_DECLARED', {
      winner,
      reason: 'elimination',
    });
    return {
      nextState: {
        ...nextState,
        properties: nextProperties,
        eliminatedPlayers: nextEliminated,
        phase: 'GAME_OVER',
        pendingAction: null,
        winState: { isGameOver: true, winner },
      },
      events: [...elimEvents, victoryEvent],
    };
  }

  return {
    nextState: {
      ...nextState,
      properties: nextProperties,
      eliminatedPlayers: nextEliminated,
    },
    events: elimEvents,
  };
}

/** Pure deterministic score used for optional `maxTurns` turn-limit victory resolution. */
export function computePlayerScore(
  state: TacticalGameState,
  playerId: PlayerId,
  config: TacticalGameConfig
): number {
  const propScore = Object.values(state.properties).reduce((sum, prop) => {
    if (prop?.owner !== playerId) return sum;
    return sum + config.rules.defaultPropertyIncome;
  }, 0);
  const visualDivisor = Math.max(1, config.rules.hpVisualDivisor);
  const maxVisual = Math.max(1, Math.round(config.rules.hpMax / visualDivisor));
  const armyScore = Object.values(state.units).reduce((sum, unit) => {
    if (unit?.owner !== playerId) return sum;
    const spec = config.units[unit.type];
    if (!spec) return sum;
    const visHp = Math.ceil(unit.hp / visualDivisor);
    return sum + Math.floor((spec.cost * visHp) / maxVisual);
  }, 0);
  return propScore + armyScore + state.funds[playerId];
}

/** Resolve optional `maxTurns` victory when a full round wraps past `maxTurns`. */
export function evaluateTurnLimitVictory(
  state: TacticalGameState,
  config: TacticalGameConfig,
  seq: number,
  eventOffset: number
): {
  readonly nextState: TacticalGameState;
  readonly event: DomainEvent;
} {
  const active = state.playerOrder.filter((p) => !state.eliminatedPlayers.includes(p));
  const scores = active.map((p) => ({
    playerId: p,
    score: computePlayerScore(state, p, config),
  }));
  const maxScore = scores.reduce((best, entry) => Math.max(best, entry.score), -1);
  const leaders = scores.filter((entry) => entry.score === maxScore);
  const winner: PlayerId | null = leaders.length === 1 ? (leaders.at(0)?.playerId ?? null) : null;

  const scoreMap = scores.reduce<Readonly<Record<string, number>>>(
    (acc, entry) => ({ ...acc, [entry.playerId]: entry.score }),
    {}
  );

  const event = makeEvent(seq, eventOffset, 'VICTORY_DECLARED', {
    winner,
    reason: 'turn_limit',
    scores: scoreMap,
  });

  return {
    nextState: {
      ...state,
      phase: 'GAME_OVER',
      pendingAction: null,
      winState: { isGameOver: true, winner },
    },
    event,
  };
}
