import type {
  ActionResolution,
  Coordinates,
  DomainEvent,
  InterruptedCaptureSnapshot,
  PlayerId,
  TacticalGameConfig,
  TacticalGameState,
  TacticalMap,
  TacticalProperty,
  TacticalUnit,
} from './types';
import { coordsEqual } from './visibility';

function makeEvent(
  seq: number,
  idx: number,
  type: string,
  payload: Readonly<Record<string, unknown>>
): DomainEvent {
  return { eventId: `evt-${seq}-${idx}`, type, payload };
}

/**
 * Reset `capturePoints` back to `capturePointsMax` for any property at `coord`
 * that currently has partial capture progress, returning a snapshot for lossless `UNDO_MOVE`.
 */
export function resetPropertyCaptureAtCoord(
  properties: Readonly<Record<string, TacticalProperty | undefined>>,
  coord: Coordinates,
  config: TacticalGameConfig
): {
  readonly properties: Readonly<Record<string, TacticalProperty | undefined>>;
  readonly interrupted: InterruptedCaptureSnapshot | null;
} {
  const maxPts = config.rules.capturePointsMax;
  const prop = Object.values(properties).find(
    (p): p is TacticalProperty => p !== undefined && coordsEqual(p.position, coord)
  );
  if (!prop || prop.capturePoints >= maxPts) {
    return { properties, interrupted: null };
  }
  return {
    properties: {
      ...properties,
      [prop.id]: { ...prop, capturePoints: maxPts },
    },
    interrupted: { propertyId: prop.id, priorCapturePoints: prop.capturePoints },
  };
}

/** Reset partial capture progress at all coordinates of destroyed units. */
export function resetCapturesAtCoords(
  properties: Readonly<Record<string, TacticalProperty | undefined>>,
  coords: readonly Coordinates[],
  config: TacticalGameConfig
): Readonly<Record<string, TacticalProperty | undefined>> {
  return coords.reduce<Readonly<Record<string, TacticalProperty | undefined>>>(
    (acc, coord) => resetPropertyCaptureAtCoord(acc, coord, config).properties,
    properties
  );
}

function replaceMapTile(map: TacticalMap, coord: Coordinates, nextTerrain: string): TacticalMap {
  return {
    ...map,
    tiles: map.tiles.map((row, y) =>
      y !== coord.y ? row : row.map((tile, x) => (x !== coord.x ? tile : nextTerrain))
    ),
  };
}

function countOwnedProperties(
  properties: Readonly<Record<string, TacticalProperty | undefined>>,
  playerId: PlayerId
): number {
  return Object.values(properties).filter((p) => p?.owner === playerId).length;
}

function resolveHqConquest(
  state: TacticalGameState,
  prop: TacticalProperty,
  capturer: PlayerId,
  updatedUnit: TacticalUnit,
  config: TacticalGameConfig,
  seq: number,
  capturedEvent: DomainEvent
): ActionResolution {
  const maxPts = config.rules.capturePointsMax;
  const prevOwner = prop.owner;
  const downgradedType = config.terrain.city ? 'city' : prop.type;
  const nextMap = replaceMapTile(state.map, prop.position, downgradedType);
  const transferOwner: PlayerId | null =
    config.rules.hqCapturePropertyTransfer === 'neutral' ? null : capturer;

  const nextProperties = Object.entries(state.properties).reduce<
    Readonly<Record<string, TacticalProperty | undefined>>
  >((acc, [id, p]) => {
    if (!p) return acc;
    if (id === prop.id) {
      return {
        ...acc,
        [id]: { ...p, type: downgradedType, owner: capturer, capturePoints: maxPts },
      };
    }
    if (prevOwner !== null && p.owner === prevOwner) {
      return { ...acc, [id]: { ...p, owner: transferOwner, capturePoints: maxPts } };
    }
    return { ...acc, [id]: p };
  }, {});

  const nextEliminated =
    prevOwner !== null && !state.eliminatedPlayers.includes(prevOwner)
      ? [...state.eliminatedPlayers, prevOwner]
      : state.eliminatedPlayers;

  const nextUnits = Object.entries(state.units).reduce<
    Readonly<Record<string, TacticalUnit | undefined>>
  >((acc, [id, u]) => {
    if (!u) return acc;
    if (prevOwner !== null && u.owner === prevOwner) return acc;
    return { ...acc, [id]: id === updatedUnit.id ? updatedUnit : u };
  }, {});

  const hqEvent = makeEvent(seq, 2, 'HQ_CAPTURED', {
    propertyId: prop.id,
    previousOwner: prevOwner,
    newOwner: capturer,
  });
  const elimEvents =
    prevOwner !== null
      ? [
          makeEvent(seq, 3, 'PLAYER_ELIMINATED', {
            playerId: prevOwner,
            reason: 'hq_captured',
            eliminatedBy: capturer,
          }),
        ]
      : [];

  const remaining = state.playerOrder.filter((p) => !nextEliminated.includes(p));
  const propertyTargetMet =
    state.propertyWinTarget !== null &&
    countOwnedProperties(nextProperties, capturer) >= state.propertyWinTarget;

  if (remaining.length <= 1 || propertyTargetMet) {
    const reason = remaining.length <= 1 ? 'hq_captured' : 'property_target';
    const victoryEvent = makeEvent(seq, 3 + elimEvents.length, 'VICTORY_DECLARED', {
      winner: capturer,
      reason,
    });
    return {
      ok: true,
      nextState: {
        ...state,
        map: nextMap,
        units: nextUnits,
        properties: nextProperties,
        eliminatedPlayers: nextEliminated,
        phase: 'GAME_OVER',
        pendingAction: null,
        winState: { isGameOver: true, winner: capturer },
        traceSequence: seq,
      },
      events: [capturedEvent, hqEvent, ...elimEvents, victoryEvent],
    };
  }

  return {
    ok: true,
    nextState: {
      ...state,
      map: nextMap,
      units: nextUnits,
      properties: nextProperties,
      eliminatedPlayers: nextEliminated,
      pendingAction: null,
      traceSequence: seq,
    },
    events: [capturedEvent, hqEvent, ...elimEvents],
  };
}

/**
 * Execute `CAPTURE_PROPERTY`: decrements `capturePoints` by `ceil(hp / hpVisualDivisor)`.
 * Supports both stationary and post-move capture, HQ conquest in 2-4 player games,
 * and optional `propertyWinTarget` victory checks.
 */
export function resolveCaptureProperty(
  state: TacticalGameState,
  unitId: string,
  propertyId: string,
  config: TacticalGameConfig,
  seq: number
): ActionResolution {
  const unit = state.units[unitId];
  if (!unit) return { ok: false, reason: `unit "${unitId}" does not exist` };
  if (unit.owner !== state.activePlayerId) {
    return { ok: false, reason: 'capturing unit does not belong to active player' };
  }
  if (unit.isLoaded || unit.hasActed) {
    return { ok: false, reason: 'unit cannot capture right now' };
  }
  const unitSpec = config.units[unit.type];
  if (!unitSpec?.canCapture) return { ok: false, reason: `${unit.type} cannot capture properties` };

  const prop = state.properties[propertyId];
  if (!prop) return { ok: false, reason: `property "${propertyId}" does not exist` };
  if (!coordsEqual(prop.position, unit.position)) {
    return { ok: false, reason: 'unit must stand on the target property to capture it' };
  }
  const terrainSpec = config.terrain[prop.type];
  if (!terrainSpec?.capturable) {
    return { ok: false, reason: `property type "${prop.type}" is not capturable` };
  }
  if (prop.owner === state.activePlayerId) {
    return { ok: false, reason: 'property is already owned by active player' };
  }

  const power = Math.max(1, Math.ceil(unit.hp / Math.max(1, config.rules.hpVisualDivisor)));
  const remainingPoints = prop.capturePoints - power;
  const updatedUnit: TacticalUnit = { ...unit, hasActed: true };

  if (remainingPoints > 0) {
    const nextProp: TacticalProperty = { ...prop, capturePoints: remainingPoints };
    return {
      ok: true,
      nextState: {
        ...state,
        units: { ...state.units, [unitId]: updatedUnit },
        properties: { ...state.properties, [propertyId]: nextProp },
        pendingAction: null,
        traceSequence: seq,
      },
      events: [
        makeEvent(seq, 1, 'CAPTURE_ADVANCED', {
          unitId,
          propertyId,
          capturePower: power,
          remainingPoints,
        }),
      ],
    };
  }

  const capturedEvent = makeEvent(seq, 1, 'PROPERTY_CAPTURED', {
    unitId,
    propertyId,
    previousOwner: prop.owner,
    newOwner: state.activePlayerId,
    propertyType: prop.type,
  });

  if (terrainSpec.isHQ) {
    return resolveHqConquest(
      state,
      prop,
      state.activePlayerId,
      updatedUnit,
      config,
      seq,
      capturedEvent
    );
  }

  const nextProperties: Readonly<Record<string, TacticalProperty | undefined>> = {
    ...state.properties,
    [propertyId]: {
      ...prop,
      owner: state.activePlayerId,
      capturePoints: config.rules.capturePointsMax,
    },
  };
  const nextUnits: Readonly<Record<string, TacticalUnit | undefined>> = {
    ...state.units,
    [unitId]: updatedUnit,
  };

  if (
    state.propertyWinTarget !== null &&
    countOwnedProperties(nextProperties, state.activePlayerId) >= state.propertyWinTarget
  ) {
    const victoryEvent = makeEvent(seq, 2, 'VICTORY_DECLARED', {
      winner: state.activePlayerId,
      reason: 'property_target',
    });
    return {
      ok: true,
      nextState: {
        ...state,
        units: nextUnits,
        properties: nextProperties,
        phase: 'GAME_OVER',
        pendingAction: null,
        winState: { isGameOver: true, winner: state.activePlayerId },
        traceSequence: seq,
      },
      events: [capturedEvent, victoryEvent],
    };
  }

  return {
    ok: true,
    nextState: {
      ...state,
      units: nextUnits,
      properties: nextProperties,
      pendingAction: null,
      traceSequence: seq,
    },
    events: [capturedEvent],
  };
}
