import { resetPropertyCaptureAtCoord } from './capture';
import { canLoadCargo } from './economy';
import { findShortestPath, getEffectiveMoveCost, validateMovePath } from './pathfinding';
import type {
  ActionResolution,
  Coordinates,
  DomainEvent,
  TacticalGameConfig,
  TacticalGameState,
  TacticalUnit,
} from './types';
import {
  coordsEqual,
  findOnMapUnitAt,
  getTerrainAt,
  inBounds,
  manhattanDistance,
} from './visibility';

function makeEvent(
  seq: number,
  idx: number,
  type: string,
  payload: Readonly<Record<string, unknown>>
): DomainEvent {
  return { eventId: `evt-${seq}-${idx}`, type, payload };
}

/** Recursively synchronize `position` of a carrier and all nested cargo descendants. */
export function syncNestedCargoPositions(
  units: Readonly<Record<string, TacticalUnit | undefined>>,
  rootId: string,
  position: Coordinates,
  visited: readonly string[] = []
): Readonly<Record<string, TacticalUnit | undefined>> {
  if (visited.includes(rootId)) return units;
  const root = units[rootId];
  if (!root) return units;
  const nextVisited = [...visited, rootId];
  const withRoot: Readonly<Record<string, TacticalUnit | undefined>> = {
    ...units,
    [rootId]: { ...root, position },
  };
  return root.loadedUnitIds.reduce<Readonly<Record<string, TacticalUnit | undefined>>>(
    (acc, childId) => syncNestedCargoPositions(acc, childId, position, nextVisited),
    withRoot
  );
}

function resolveApproachPath(
  state: TacticalGameState,
  config: TacticalGameConfig,
  unitId: string,
  targetCoord: Coordinates,
  explicitPath?: readonly Coordinates[]
):
  | { readonly ok: true; readonly path: readonly Coordinates[] }
  | { readonly ok: false; readonly reason: string } {
  if (explicitPath) {
    const last = explicitPath.at(-1);
    if (!last || !coordsEqual(last, targetCoord)) {
      return { ok: false, reason: 'explicit path must end on target unit tile' };
    }
    return { ok: true, path: explicitPath };
  }
  const autoPath = findShortestPath(state, config, unitId, targetCoord, true);
  if (!autoPath) {
    return { ok: false, reason: 'target unit is outside reachable move/fuel range' };
  }
  return { ok: true, path: autoPath };
}

/**
 * Cargo-initiated composable loading (`LOAD_UNIT`), supporting nested chains
 * (e.g. Destroyer -> Osprey -> Bradley -> Infantry) while enforcing anti-stacking & ambush.
 */
export function resolveLoadUnit(
  state: TacticalGameState,
  cargoUnitId: string,
  transportId: string,
  explicitPath: readonly Coordinates[] | undefined,
  config: TacticalGameConfig,
  seq: number
): ActionResolution {
  const cargo = state.units[cargoUnitId];
  const transport = state.units[transportId];
  if (!cargo || !transport) return { ok: false, reason: 'cargo or transport unit not found' };
  if (cargo.owner !== state.activePlayerId) {
    return { ok: false, reason: 'cargo unit does not belong to active player' };
  }
  if (cargo.hasActed) return { ok: false, reason: 'cargo unit has already acted this turn' };
  if (transport.isLoaded)
    return { ok: false, reason: 'cannot load directly into a stowed transport' };

  const eligibility = canLoadCargo(state, transportId, cargoUnitId, config);
  if (!eligibility.ok) return eligibility;

  const pathRes = resolveApproachPath(state, config, cargoUnitId, transport.position, explicitPath);
  if (!pathRes.ok) return pathRes;

  const validated = validateMovePath(state, config, cargoUnitId, pathRes.path, {
    allowOccupiedEnd: true,
  });
  if (!validated.ok) return validated;

  const captureReset = resetPropertyCaptureAtCoord(state.properties, cargo.position, config);
  if (validated.ambushedBy) {
    const stoppedUnit: TacticalUnit = {
      ...cargo,
      position: validated.finalCoord,
      fuel: Math.max(0, cargo.fuel - validated.fuelSpent),
      hasActed: true,
    };
    const unitsSynced = syncNestedCargoPositions(
      { ...state.units, [cargoUnitId]: stoppedUnit },
      cargoUnitId,
      validated.finalCoord
    );
    return {
      ok: true,
      nextState: {
        ...state,
        units: unitsSynced,
        properties: captureReset.properties,
        pendingAction: null,
        traceSequence: seq,
      },
      events: [
        makeEvent(seq, 1, 'UNIT_MOVED', {
          unitId: cargoUnitId,
          path: validated.traversedPath,
          fuelSpent: validated.fuelSpent,
        }),
        makeEvent(seq, 2, 'UNIT_AMBUSHED', {
          unitId: cargoUnitId,
          ambushedByUnitId: validated.ambushedBy.unitId,
          ambushCoord: validated.ambushedBy.coord,
          stoppedAt: validated.finalCoord,
        }),
      ],
    };
  }

  const updatedCargo: TacticalUnit = {
    ...cargo,
    position: transport.position,
    fuel: Math.max(0, cargo.fuel - validated.fuelSpent),
    hasActed: true,
    isLoaded: true,
  };
  const updatedTransport: TacticalUnit = {
    ...transport,
    loadedUnitIds: [...transport.loadedUnitIds, cargoUnitId],
  };
  const baseUnits: Readonly<Record<string, TacticalUnit | undefined>> = {
    ...state.units,
    [cargoUnitId]: updatedCargo,
    [transportId]: updatedTransport,
  };
  const syncedUnits = syncNestedCargoPositions(baseUnits, cargoUnitId, transport.position);

  return {
    ok: true,
    nextState: {
      ...state,
      units: syncedUnits,
      properties: captureReset.properties,
      pendingAction: null,
      traceSequence: seq,
    },
    events: [
      makeEvent(seq, 1, 'UNIT_LOADED', {
        cargoUnitId,
        transportId,
        path: validated.traversedPath,
        fuelSpent: validated.fuelSpent,
      }),
    ],
  };
}

/**
 * Multi-slot, recursively composable unloading (`UNLOAD_UNIT`).
 * Preserves any nested cargo inside the unloaded unit and enforces `unloadTerrainAllowlist`
 * and `config.rules.unloadedUnitCanAct`.
 */
export function resolveUnloadUnit(
  state: TacticalGameState,
  transportId: string,
  cargoUnitId: string,
  destination: Coordinates,
  config: TacticalGameConfig,
  seq: number
): ActionResolution {
  const transport = state.units[transportId];
  const cargo = state.units[cargoUnitId];
  if (!transport || !cargo) return { ok: false, reason: 'transport or cargo unit not found' };
  if (transport.owner !== state.activePlayerId) {
    return { ok: false, reason: 'transport does not belong to active player' };
  }
  if (transport.isLoaded) return { ok: false, reason: 'stowed transport cannot unload directly' };
  if (transport.hasActed) return { ok: false, reason: 'transport has already acted this turn' };
  if (!transport.loadedUnitIds.includes(cargoUnitId)) {
    return { ok: false, reason: `unit "${cargoUnitId}" is not carried by "${transportId}"` };
  }
  if (!inBounds(state, destination) || manhattanDistance(transport.position, destination) !== 1) {
    return {
      ok: false,
      reason: 'unload destination must be an orthogonally adjacent in-bounds tile',
    };
  }
  if (findOnMapUnitAt(state, destination) !== undefined) {
    return { ok: false, reason: 'unload destination tile is occupied' };
  }

  const terrainId = getTerrainAt(state, destination);
  if (!terrainId) return { ok: false, reason: 'invalid unload destination terrain' };
  const transportSpec = config.units[transport.type];
  if (
    transportSpec?.unloadTerrainAllowlist &&
    !transportSpec.unloadTerrainAllowlist.includes(terrainId)
  ) {
    return {
      ok: false,
      reason: `${transport.type} cannot unload onto terrain "${terrainId}"`,
    };
  }
  if (getEffectiveMoveCost(config, cargo.type, terrainId, state.weather) === null) {
    return {
      ok: false,
      reason: `cargo "${cargo.type}" cannot enter terrain "${terrainId}"`,
    };
  }

  const remainingCargo = transport.loadedUnitIds.filter((id) => id !== cargoUnitId);
  const updatedTransport: TacticalUnit = {
    ...transport,
    loadedUnitIds: remainingCargo,
  };
  const unloadedCargo: TacticalUnit = {
    ...cargo,
    position: destination,
    isLoaded: false,
    hasActed: !config.rules.unloadedUnitCanAct,
  };
  const nextUnitsBase: Readonly<Record<string, TacticalUnit | undefined>> = {
    ...state.units,
    [transportId]: updatedTransport,
    [cargoUnitId]: unloadedCargo,
  };
  const syncedUnits = syncNestedCargoPositions(nextUnitsBase, cargoUnitId, destination);

  // Lock pendingAction with canUndo: false so multi-slot carriers can unload remaining passengers
  // or finalize with WAIT_UNIT.
  const nextPending = state.pendingAction
    ? { ...state.pendingAction, canUndo: false }
    : {
        unitId: transportId,
        from: transport.position,
        path: [transport.position],
        fuelSpent: 0,
        moved: false,
        canUndo: false,
      };

  return {
    ok: true,
    nextState: {
      ...state,
      units: syncedUnits,
      pendingAction: nextPending,
      traceSequence: seq,
    },
    events: [
      makeEvent(seq, 1, 'UNIT_UNLOADED', {
        transportId,
        cargoUnitId,
        destination,
        remainingCargoCount: remainingCargo.length,
      }),
    ],
  };
}

/**
 * Merge two damaged same-owner, same-type units (`JOIN_UNITS`):
 * caps HP at hpMax, refunds proportional excess funds, sums fuel/ammo up to max,
 * and merges carried cargo if combined count fits within `carryCapacity`.
 */
export function resolveJoinUnits(
  state: TacticalGameState,
  sourceUnitId: string,
  targetUnitId: string,
  explicitPath: readonly Coordinates[] | undefined,
  config: TacticalGameConfig,
  seq: number
): ActionResolution {
  if (sourceUnitId === targetUnitId) return { ok: false, reason: 'unit cannot join with itself' };
  const source = state.units[sourceUnitId];
  const target = state.units[targetUnitId];
  if (!source || !target) return { ok: false, reason: 'source or target unit not found' };
  if (source.owner !== state.activePlayerId || target.owner !== state.activePlayerId) {
    return { ok: false, reason: 'both units must belong to active player' };
  }
  if (source.isLoaded || target.isLoaded) {
    return { ok: false, reason: 'loaded units cannot join' };
  }
  if (source.hasActed) return { ok: false, reason: 'source unit has already acted this turn' };
  if (source.type !== target.type)
    return { ok: false, reason: 'units must share the same type to join' };
  if (target.hp >= config.rules.hpMax) {
    return { ok: false, reason: 'target unit is already at full HP' };
  }
  const spec = config.units[source.type];
  if (!spec) return { ok: false, reason: `unknown unit archetype "${source.type}"` };

  const combinedCargo = [...target.loadedUnitIds, ...source.loadedUnitIds];
  if (combinedCargo.length > spec.carryCapacity) {
    return {
      ok: false,
      reason: `combined cargo (${combinedCargo.length}) exceeds carryCapacity (${spec.carryCapacity})`,
    };
  }

  const pathRes = resolveApproachPath(state, config, sourceUnitId, target.position, explicitPath);
  if (!pathRes.ok) return pathRes;
  const validated = validateMovePath(state, config, sourceUnitId, pathRes.path, {
    allowOccupiedEnd: true,
  });
  if (!validated.ok) return validated;

  const captureReset = resetPropertyCaptureAtCoord(state.properties, source.position, config);
  if (validated.ambushedBy) {
    const haltedSource: TacticalUnit = {
      ...source,
      position: validated.finalCoord,
      fuel: Math.max(0, source.fuel - validated.fuelSpent),
      hasActed: true,
    };
    const syncedUnits = syncNestedCargoPositions(
      { ...state.units, [sourceUnitId]: haltedSource },
      sourceUnitId,
      validated.finalCoord
    );
    return {
      ok: true,
      nextState: {
        ...state,
        units: syncedUnits,
        properties: captureReset.properties,
        pendingAction: null,
        traceSequence: seq,
      },
      events: [
        makeEvent(seq, 1, 'UNIT_MOVED', {
          unitId: sourceUnitId,
          path: validated.traversedPath,
          fuelSpent: validated.fuelSpent,
        }),
        makeEvent(seq, 2, 'UNIT_AMBUSHED', {
          unitId: sourceUnitId,
          ambushedByUnitId: validated.ambushedBy.unitId,
          ambushCoord: validated.ambushedBy.coord,
          stoppedAt: validated.finalCoord,
        }),
      ],
    };
  }

  const rawHp = source.hp + target.hp;
  const nextHp = Math.min(config.rules.hpMax, rawHp);
  const excessHp = Math.max(0, rawHp - config.rules.hpMax);
  const refund =
    excessHp > 0 ? Math.floor((spec.cost * excessHp) / Math.max(1, config.rules.hpMax)) : 0;
  const sourceFuelAfterMove = Math.max(0, source.fuel - validated.fuelSpent);
  const nextFuel = Math.min(spec.maxFuel, target.fuel + sourceFuelAfterMove);
  const nextAmmo =
    spec.maxAmmo < 0 ? spec.maxAmmo : Math.min(spec.maxAmmo, target.ammo + source.ammo);

  const mergedTarget: TacticalUnit = {
    ...target,
    hp: nextHp,
    fuel: nextFuel,
    ammo: nextAmmo,
    hasActed: true,
    loadedUnitIds: combinedCargo,
  };
  const withoutSource = Object.entries(state.units).reduce<
    Readonly<Record<string, TacticalUnit | undefined>>
  >((acc, [id, u]) => {
    if (id === sourceUnitId) return acc;
    if (id === targetUnitId) return { ...acc, [id]: mergedTarget };
    return { ...acc, [id]: u };
  }, {});
  const syncedUnits = syncNestedCargoPositions(withoutSource, targetUnitId, target.position);
  const nextFunds = {
    ...state.funds,
    [state.activePlayerId]: state.funds[state.activePlayerId] + refund,
  };

  const joinEvent = makeEvent(seq, 1, 'UNITS_JOINED', {
    sourceUnitId,
    targetUnitId,
    resultingHp: nextHp,
    mergedCargoCount: combinedCargo.length,
    refund,
  });
  const events: readonly DomainEvent[] =
    refund > 0
      ? [
          joinEvent,
          makeEvent(seq, 2, 'FUNDS_REFUNDED', {
            playerId: state.activePlayerId,
            amount: refund,
            totalFunds: nextFunds[state.activePlayerId],
          }),
        ]
      : [joinEvent];

  return {
    ok: true,
    nextState: {
      ...state,
      units: syncedUnits,
      properties: captureReset.properties,
      funds: nextFunds,
      pendingAction: null,
      traceSequence: seq,
    },
    events,
  };
}
