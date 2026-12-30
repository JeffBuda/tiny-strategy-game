import { resetPropertyCaptureAtCoord } from './capture';
import { resupplyAdjacentUnits } from './economy';
import { validateMovePath } from './pathfinding';
import { syncNestedCargoPositions } from './transport';
import type {
  ActionResolution,
  Coordinates,
  DomainEvent,
  TacticalGameConfig,
  TacticalGameState,
  TacticalUnit,
  WeatherId,
} from './types';

function makeEvent(
  seq: number,
  idx: number,
  type: string,
  payload: Readonly<Record<string, unknown>>
): DomainEvent {
  return { eventId: `evt-${seq}-${idx}`, type, payload };
}

/**
 * Execute `MOVE_UNIT`: validates path, burns fuel, syncs nested cargo positions,
 * enters `pendingAction` (allowing follow-up Wait/Unload/Supply/Stealth/Undo),
 * or halts early with `UNIT_AMBUSHED` when colliding with a hidden enemy.
 */
export function resolveMoveUnit(
  state: TacticalGameState,
  unitId: string,
  path: readonly Coordinates[],
  config: TacticalGameConfig,
  seq: number
): ActionResolution {
  const unit = state.units[unitId];
  if (!unit) return { ok: false, reason: `unit "${unitId}" does not exist` };
  if (unit.owner !== state.activePlayerId) {
    return { ok: false, reason: `unit "${unitId}" does not belong to active player` };
  }
  if (unit.hasActed) return { ok: false, reason: `unit "${unitId}" has already acted this turn` };

  const validated = validateMovePath(state, config, unitId, path);
  if (!validated.ok) return validated;

  const nextFuel = Math.max(0, unit.fuel - validated.fuelSpent);
  const ambushed = validated.ambushedBy !== null;
  const movedUnit: TacticalUnit = {
    ...unit,
    position: validated.finalCoord,
    fuel: nextFuel,
    hasActed: ambushed ? true : unit.hasActed,
  };
  const syncedUnits = syncNestedCargoPositions(
    { ...state.units, [unitId]: movedUnit },
    unitId,
    validated.finalCoord
  );

  const movedOffTile = validated.traversedPath.length > 1;
  const captureReset = movedOffTile
    ? resetPropertyCaptureAtCoord(state.properties, unit.position, config)
    : { properties: state.properties, interrupted: null };

  const movedEvent = makeEvent(seq, 1, 'UNIT_MOVED', {
    unitId,
    from: unit.position,
    to: validated.finalCoord,
    path: validated.traversedPath,
    moveCost: validated.moveCost,
    fuelSpent: validated.fuelSpent,
  });
  const fuelEvent = makeEvent(seq, 2, 'FUEL_CONSUMED', {
    unitId,
    fuelSpent: validated.fuelSpent,
    remainingFuel: nextFuel,
  });

  if (validated.ambushedBy) {
    const ambushEvent = makeEvent(seq, 3, 'UNIT_AMBUSHED', {
      unitId,
      ambushedByUnitId: validated.ambushedBy.unitId,
      ambushCoord: validated.ambushedBy.coord,
      stoppedAt: validated.finalCoord,
    });
    return {
      ok: true,
      nextState: {
        ...state,
        units: syncedUnits,
        properties: captureReset.properties,
        pendingAction: null,
        traceSequence: seq,
      },
      events: [movedEvent, fuelEvent, ambushEvent],
    };
  }

  return {
    ok: true,
    nextState: {
      ...state,
      units: syncedUnits,
      properties: captureReset.properties,
      pendingAction: {
        unitId,
        from: unit.position,
        path: validated.traversedPath,
        fuelSpent: validated.fuelSpent,
        moved: movedOffTile,
        canUndo: true,
        interruptedCapture: captureReset.interrupted,
      },
      traceSequence: seq,
    },
    events: [movedEvent, fuelEvent],
  };
}

/** Revert an uncommitted `MOVE_UNIT` (restores exact position, nested cargo, capture progress, and fuel). */
export function resolveUndoMove(state: TacticalGameState, seq: number): ActionResolution {
  const pending = state.pendingAction;
  if (!pending) return { ok: false, reason: 'no pending move to undo' };
  if (!pending.canUndo) {
    return { ok: false, reason: 'cannot undo move after committing a transport/board action' };
  }
  const unit = state.units[pending.unitId];
  if (!unit) return { ok: false, reason: 'pending unit no longer exists' };

  const restored: TacticalUnit = {
    ...unit,
    position: pending.from,
    fuel: unit.fuel + pending.fuelSpent,
  };
  const syncedUnits = syncNestedCargoPositions(
    { ...state.units, [pending.unitId]: restored },
    pending.unitId,
    pending.from
  );
  const ic = pending.interruptedCapture;
  const restoredProp = ic ? state.properties[ic.propertyId] : undefined;
  const restoredProperties =
    ic && restoredProp
      ? {
          ...state.properties,
          [ic.propertyId]: { ...restoredProp, capturePoints: ic.priorCapturePoints },
        }
      : state.properties;

  return {
    ok: true,
    nextState: {
      ...state,
      units: syncedUnits,
      properties: restoredProperties,
      pendingAction: null,
      traceSequence: seq,
    },
    events: [
      makeEvent(seq, 1, 'MOVE_UNDONE', {
        unitId: pending.unitId,
        restoredPosition: pending.from,
        fuelRestored: pending.fuelSpent,
      }),
    ],
  };
}

/** Finalize a unit's turn (`WAIT_UNIT`), clearing any `pendingAction` for that unit. */
export function resolveWaitUnit(
  state: TacticalGameState,
  unitId: string,
  seq: number
): ActionResolution {
  const unit = state.units[unitId];
  if (!unit) return { ok: false, reason: `unit "${unitId}" does not exist` };
  if (unit.owner !== state.activePlayerId) {
    return { ok: false, reason: `unit "${unitId}" does not belong to active player` };
  }
  if (unit.isLoaded) return { ok: false, reason: `loaded unit "${unitId}" cannot wait` };
  if (unit.hasActed) return { ok: false, reason: `unit "${unitId}" has already acted this turn` };

  const updated: TacticalUnit = { ...unit, hasActed: true };
  return {
    ok: true,
    nextState: {
      ...state,
      units: { ...state.units, [unitId]: updated },
      pendingAction: null,
      traceSequence: seq,
    },
    events: [makeEvent(seq, 1, 'UNIT_WAITED', { unitId, position: unit.position })],
  };
}

type ConcealmentMode = 'submerge' | 'surface' | 'stealth_on' | 'stealth_off';

function validateConcealmentChange(
  unit: TacticalUnit,
  mode: ConcealmentMode,
  canSubmerge: boolean,
  canStealth: boolean
): string | null {
  if (mode === 'submerge') {
    if (!canSubmerge) return `${unit.type} does not support submerge/surface`;
    return unit.isSubmerged ? 'unit is already submerged' : null;
  }
  if (mode === 'surface') {
    if (!canSubmerge) return `${unit.type} does not support submerge/surface`;
    return !unit.isSubmerged ? 'unit is already surfaced' : null;
  }
  if (!canStealth) return `${unit.type} does not support stealth mode`;
  if (mode === 'stealth_on') return unit.isStealthed ? 'unit is already stealthed' : null;
  return !unit.isStealthed ? 'unit is not stealthed' : null;
}

/** Toggle submarine submerge or aircraft stealth mode, ending the unit's turn. */
export function resolveToggleConcealment(
  state: TacticalGameState,
  unitId: string,
  mode: ConcealmentMode,
  config: TacticalGameConfig,
  seq: number
): ActionResolution {
  const unit = state.units[unitId];
  if (!unit) return { ok: false, reason: `unit "${unitId}" does not exist` };
  if (unit.owner !== state.activePlayerId) {
    return { ok: false, reason: `unit "${unitId}" does not belong to active player` };
  }
  if (unit.isLoaded || unit.hasActed) {
    return { ok: false, reason: `unit "${unitId}" cannot change concealment right now` };
  }
  const spec = config.units[unit.type];
  if (!spec) return { ok: false, reason: `unknown unit archetype "${unit.type}"` };

  const validationError = validateConcealmentChange(unit, mode, spec.canSubmerge, spec.canStealth);
  if (validationError !== null) return { ok: false, reason: validationError };

  const isSubMode = mode === 'submerge' || mode === 'surface';
  const updated: TacticalUnit = {
    ...unit,
    isSubmerged: isSubMode ? mode === 'submerge' : unit.isSubmerged,
    isStealthed: !isSubMode ? mode === 'stealth_on' : unit.isStealthed,
    hasActed: true,
  };

  return {
    ok: true,
    nextState: {
      ...state,
      units: { ...state.units, [unitId]: updated },
      pendingAction: null,
      traceSequence: seq,
    },
    events: [
      makeEvent(seq, 1, 'UNIT_STEALTH_CHANGED', {
        unitId,
        mode,
        isSubmerged: updated.isSubmerged,
        isStealthed: updated.isStealthed,
      }),
    ],
  };
}

/** Manual `SUPPLY_ADJACENT` command during `ORDERS` (ends supplier's turn). */
export function resolveSupplyAdjacent(
  state: TacticalGameState,
  unitId: string,
  config: TacticalGameConfig,
  seq: number
): ActionResolution {
  const supplier = state.units[unitId];
  if (!supplier) return { ok: false, reason: `unit "${unitId}" does not exist` };
  if (supplier.owner !== state.activePlayerId) {
    return { ok: false, reason: `unit "${unitId}" does not belong to active player` };
  }
  if (supplier.isLoaded || supplier.hasActed) {
    return { ok: false, reason: `unit "${unitId}" cannot supply right now` };
  }
  const spec = config.units[supplier.type];
  if (!spec?.canSupply) return { ok: false, reason: `${supplier.type} cannot supply units` };

  const resupplied = resupplyAdjacentUnits(state.units, supplier, config);
  if (resupplied.suppliedIds.length === 0) {
    return { ok: false, reason: 'no adjacent friendly units require resupply' };
  }
  const finalizedSupplier: TacticalUnit = { ...supplier, hasActed: true };
  return {
    ok: true,
    nextState: {
      ...state,
      units: { ...resupplied.units, [unitId]: finalizedSupplier },
      pendingAction: null,
      traceSequence: seq,
    },
    events: [
      makeEvent(seq, 1, 'UNITS_SUPPLIED', {
        supplierId: unitId,
        suppliedUnitIds: resupplied.suppliedIds,
        source: 'manual',
      }),
    ],
  };
}

/** Data-driven weather transition (`SET_WEATHER`) validated against `config/weather.json`. */
export function resolveSetWeather(
  state: TacticalGameState,
  weather: WeatherId,
  config: TacticalGameConfig,
  seq: number
): ActionResolution {
  if (config.weather[weather] === undefined) {
    return { ok: false, reason: `unknown weather "${weather}" in config` };
  }
  return {
    ok: true,
    nextState: { ...state, weather, traceSequence: seq },
    events: [
      makeEvent(seq, 1, 'WEATHER_CHANGED', {
        previousWeather: state.weather,
        weather,
      }),
    ],
  };
}
