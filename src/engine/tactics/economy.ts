import { resetCapturesAtCoords } from './capture';
import type {
  Coordinates,
  DomainEvent,
  PlayerId,
  TacticalGameConfig,
  TacticalGameState,
  TacticalProperty,
  TacticalUnit,
  UnitTypeId,
} from './types';
import { manhattanDistance } from './visibility';

function makeEvent(
  seq: number,
  idx: number,
  type: string,
  payload: Readonly<Record<string, unknown>>
): DomainEvent {
  return { eventId: `evt-${seq}-${idx}`, type, payload };
}

function unitAtCoord(state: TacticalGameState, coord: Coordinates): TacticalUnit | undefined {
  return Object.values(state.units).find(
    (u): u is TacticalUnit =>
      u !== undefined && !u.isLoaded && u.position.x === coord.x && u.position.y === coord.y
  );
}

function propertyAtCoord(
  state: TacticalGameState,
  coord: Coordinates
): TacticalProperty | undefined {
  return Object.values(state.properties).find(
    (p): p is TacticalProperty => p?.position.x === coord.x && p.position.y === coord.y
  );
}

/** Collect a unit ID and all recursively nested cargo unit IDs (for deep transport destruction). */
export function collectNestedCargoIds(
  units: Readonly<Record<string, TacticalUnit | undefined>>,
  rootId: string,
  visited: readonly string[] = []
): readonly string[] {
  if (visited.includes(rootId)) return [];
  const unit = units[rootId];
  if (!unit) return [rootId];
  const nextVisited = [...visited, rootId];
  return unit.loadedUnitIds.reduce<readonly string[]>(
    (acc, childId) => [...acc, ...collectNestedCargoIds(units, childId, nextVisited)],
    [rootId]
  );
}

/** Depth of cargo tree inside a unit (0 = empty, 1 = holds direct cargo, 2 = holds transport with cargo...). */
function cargoSubtreeDepth(
  units: Readonly<Record<string, TacticalUnit | undefined>>,
  unitId: string,
  visited: readonly string[] = []
): number {
  if (visited.includes(unitId)) return 0;
  const unit = units[unitId];
  if (!unit?.loadedUnitIds.length) return 0;
  const nextVisited = [...visited, unitId];
  return 1 + Math.max(...unit.loadedUnitIds.map((c) => cargoSubtreeDepth(units, c, nextVisited)));
}

/** Ancestor nesting depth above a carrier (0 = top-level on map, 1 = inside another carrier...). */
function carrierAncestorDepth(
  units: Readonly<Record<string, TacticalUnit | undefined>>,
  unitId: string,
  visited: readonly string[] = []
): number {
  if (visited.includes(unitId)) return 0;
  const parent = Object.values(units).find((u): u is TacticalUnit =>
    Boolean(u?.loadedUnitIds.includes(unitId))
  );
  if (!parent) return 0;
  return 1 + carrierAncestorDepth(units, parent.id, [...visited, unitId]);
}

/**
 * Pure check for composable nested transports (e.g. Destroyer -> Osprey -> Bradley -> Rifleman),
 * enforcing transportClass, carryCapacity, ownership, anti-cycle, and config.rules.maxCarryNestingDepth.
 */
export function canLoadCargo(
  state: TacticalGameState,
  carrierId: string,
  cargoId: string,
  config: TacticalGameConfig
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  if (carrierId === cargoId) return { ok: false, reason: 'unit cannot load into itself' };
  const carrier = state.units[carrierId];
  const cargo = state.units[cargoId];
  if (!carrier || !cargo) return { ok: false, reason: 'carrier or cargo unit not found' };
  if (carrier.owner !== cargo.owner) return { ok: false, reason: 'cannot load opposing unit' };
  if (cargo.isLoaded) return { ok: false, reason: 'cargo unit is already loaded' };

  const carrierSpec = config.units[carrier.type];
  const cargoSpec = config.units[cargo.type];
  if (!carrierSpec || !cargoSpec) return { ok: false, reason: 'unknown unit archetype in config' };
  if (carrier.loadedUnitIds.length >= carrierSpec.carryCapacity) {
    return { ok: false, reason: 'carrier is at maximum cargo capacity' };
  }
  if (!carrierSpec.canCarry.includes(cargoSpec.transportClass)) {
    return {
      ok: false,
      reason: `${carrier.type} cannot carry transportClass "${cargoSpec.transportClass}"`,
    };
  }
  if (collectNestedCargoIds(state.units, cargoId).includes(carrierId)) {
    return { ok: false, reason: 'cyclic transport nesting is forbidden' };
  }
  const totalDepth =
    carrierAncestorDepth(state.units, carrierId) + 1 + cargoSubtreeDepth(state.units, cargoId);
  if (totalDepth > config.rules.maxCarryNestingDepth) {
    return {
      ok: false,
      reason: `nesting depth ${totalDepth} exceeds maxCarryNestingDepth (${config.rules.maxCarryNestingDepth})`,
    };
  }
  return { ok: true };
}

export function computePropertyIncome(
  state: TacticalGameState,
  playerId: PlayerId,
  config: TacticalGameConfig
): number {
  return Object.values(state.properties).reduce((sum, prop) => {
    if (prop?.owner !== playerId) return sum;
    const terrainSpec = config.terrain[prop.type];
    const income = terrainSpec ? terrainSpec.income : config.rules.defaultPropertyIncome;
    return sum + income;
  }, 0);
}

export interface TurnStartEconomyResult {
  readonly units: Readonly<Record<string, TacticalUnit | undefined>>;
  readonly properties: Readonly<Record<string, TacticalProperty | undefined>>;
  readonly funds: Readonly<Record<PlayerId, number>>;
  readonly events: readonly DomainEvent[];
}

function shouldDestroyOnZeroFuel(
  unit: TacticalUnit,
  domain: 'ground' | 'air' | 'sea',
  config: TacticalGameConfig
): boolean {
  if (config.rules.outOfFuelDestroyDomains.includes(domain)) return true;
  if (unit.isSubmerged && config.rules.outOfFuelDestroyWhenSubmerged) return true;
  if (unit.isStealthed && config.rules.outOfFuelDestroyWhenStealthed) return true;
  return false;
}

/**
 * Pure helper shared by `TURN_START` auto-supply and manual `SUPPLY_ADJACENT`.
 * Refills fuel & ammo of all orthogonally adjacent friendly units matching `resupplyDomains`.
 */
export function resupplyAdjacentUnits(
  units: Readonly<Record<string, TacticalUnit | undefined>>,
  supplier: TacticalUnit,
  config: TacticalGameConfig
): {
  readonly units: Readonly<Record<string, TacticalUnit | undefined>>;
  readonly suppliedIds: readonly string[];
} {
  const supplierSpec = config.units[supplier.type];
  if (!supplierSpec?.canSupply || supplierSpec.resupplyDomains.length === 0) {
    return { units, suppliedIds: [] };
  }
  const candidateIds = Object.keys(units).toSorted((a, b) => a.localeCompare(b));
  return candidateIds.reduce<{
    readonly units: Readonly<Record<string, TacticalUnit | undefined>>;
    readonly suppliedIds: readonly string[];
  }>(
    (acc, id) => {
      const target = acc.units[id];
      if (!target || target.id === supplier.id || target.isLoaded) return acc;
      if (target.owner !== supplier.owner) return acc;
      if (manhattanDistance(supplier.position, target.position) !== 1) return acc;
      const targetSpec = config.units[target.type];
      if (!targetSpec || !supplierSpec.resupplyDomains.includes(targetSpec.domain)) return acc;

      const needsFuel = target.fuel < targetSpec.maxFuel;
      const needsAmmo = targetSpec.maxAmmo > 0 && target.ammo < targetSpec.maxAmmo;
      if (!needsFuel && !needsAmmo) return acc;

      const refilled: TacticalUnit = {
        ...target,
        fuel: targetSpec.maxFuel,
        ammo: targetSpec.maxAmmo > 0 ? targetSpec.maxAmmo : target.ammo,
      };
      return {
        units: { ...acc.units, [id]: refilled },
        suppliedIds: [...acc.suppliedIds, id],
      };
    },
    { units, suppliedIds: [] }
  );
}

export function resolveTurnStartEconomy(
  state: TacticalGameState,
  playerId: PlayerId,
  config: TacticalGameConfig,
  seq: number
): TurnStartEconomyResult {
  const income = computePropertyIncome(state, playerId, config);
  const fundsAfterIncome = Math.max(0, state.funds[playerId] + income);
  const incomeEvent = makeEvent(seq, 1, 'INCOME_ACQUIRED', {
    playerId,
    income,
    totalFunds: fundsAfterIncome,
  });

  const fuelMult = config.weather[state.weather]?.fuelBurnMultiplier ?? 1;

  // Pass 1: Fuel upkeep & 0-fuel crashes/sinkings (including nested cargo of destroyed transports)
  const upkeep = Object.values(state.units).reduce<{
    readonly updated: Readonly<Record<string, TacticalUnit | undefined>>;
    readonly destroyedIds: readonly string[];
  }>(
    (acc, unit) => {
      if (!unit) return acc;
      if (unit.owner !== playerId) {
        return { ...acc, updated: { ...acc.updated, [unit.id]: unit } };
      }
      const spec = config.units[unit.type];
      if (!spec) return { ...acc, updated: { ...acc.updated, [unit.id]: unit } };
      // Loaded cargo does not burn independent fuel while stowed inside a carrier
      const baseBurn = unit.isLoaded
        ? 0
        : unit.isSubmerged || unit.isStealthed
          ? Math.max(spec.dailyFuelBurn, spec.stealthFuelBurn)
          : spec.dailyFuelBurn;
      const burn = baseBurn > 0 ? Math.max(1, Math.round(baseBurn * fuelMult)) : 0;
      const nextFuel = Math.max(0, unit.fuel - burn);
      const nextUnit: TacticalUnit = { ...unit, fuel: nextFuel, hasActed: false };
      if (
        !unit.isLoaded &&
        nextFuel === 0 &&
        burn > 0 &&
        shouldDestroyOnZeroFuel(nextUnit, spec.domain, config)
      ) {
        const lost = collectNestedCargoIds(state.units, unit.id);
        return { ...acc, destroyedIds: [...acc.destroyedIds, ...lost] };
      }
      return { ...acc, updated: { ...acc.updated, [unit.id]: nextUnit } };
    },
    { updated: {}, destroyedIds: [] }
  );

  const destroyedSet = new Set(upkeep.destroyedIds);
  const survivingUnits = Object.entries(upkeep.updated).reduce<
    Readonly<Record<string, TacticalUnit | undefined>>
  >((acc, [id, unit]) => {
    if (!unit || destroyedSet.has(id)) return acc;
    return { ...acc, [id]: unit };
  }, {});

  // Pass 2: Start-of-turn property resupply & proportional-cost repairs (funds strictly >= 0)
  const visualDivisor = config.rules.hpVisualDivisor;
  const maxVisualHp = Math.max(1, Math.round(config.rules.hpMax / visualDivisor));
  const repairStep = config.rules.repairHpPerTurn;

  const sortedIds = Object.keys(survivingUnits).toSorted((a, b) => a.localeCompare(b));
  const repairPass = sortedIds.reduce<{
    readonly units: Readonly<Record<string, TacticalUnit | undefined>>;
    readonly funds: number;
    readonly repairedIds: readonly string[];
  }>(
    (acc, id) => {
      const unit = survivingUnits[id];
      if (unit?.owner !== playerId || unit.isLoaded) return acc;
      const spec = config.units[unit.type];
      const prop = propertyAtCoord(state, unit.position);
      const tSpec = prop ? config.terrain[prop.type] : undefined;
      if (!spec || prop?.owner !== playerId || !tSpec) return acc;

      const canResupply = tSpec.resupplies.includes(spec.domain);
      const canRepair = tSpec.repairs.includes(spec.domain) && unit.hp < config.rules.hpMax;

      const nextFuel = canResupply ? spec.maxFuel : unit.fuel;
      const nextAmmo = canResupply && spec.maxAmmo > 0 ? spec.maxAmmo : unit.ammo;

      if (!canRepair || repairStep <= 0) {
        return {
          ...acc,
          units: { ...acc.units, [id]: { ...unit, fuel: nextFuel, ammo: nextAmmo } },
        };
      }

      const desiredGain = Math.min(repairStep, config.rules.hpMax - unit.hp);
      const desiredVisualSteps = Math.max(1, Math.ceil(desiredGain / visualDivisor));
      const costPerVisualStep = Math.floor(spec.cost / maxVisualHp);
      const affordableVisualSteps =
        costPerVisualStep <= 0
          ? desiredVisualSteps
          : Math.min(desiredVisualSteps, Math.floor(acc.funds / costPerVisualStep));
      const actualGain = Math.min(desiredGain, affordableVisualSteps * visualDivisor);
      const repairCost = affordableVisualSteps * costPerVisualStep;
      const nextHp = Math.min(config.rules.hpMax, unit.hp + actualGain);

      return {
        units: { ...acc.units, [id]: { ...unit, hp: nextHp, fuel: nextFuel, ammo: nextAmmo } },
        funds: Math.max(0, acc.funds - repairCost),
        repairedIds: actualGain > 0 ? [...acc.repairedIds, id] : acc.repairedIds,
      };
    },
    { units: survivingUnits, funds: fundsAfterIncome, repairedIds: [] }
  );

  // Pass 3: Automatic start-of-turn adjacent resupply from friendly supply units
  const autoSupplyPass = sortedIds.reduce<{
    readonly units: Readonly<Record<string, TacticalUnit | undefined>>;
    readonly supplyRecords: readonly {
      readonly supplierId: string;
      readonly suppliedIds: readonly string[];
    }[];
  }>(
    (acc, id) => {
      const supplier = acc.units[id];
      if (supplier?.owner !== playerId || supplier.isLoaded) return acc;
      const res = resupplyAdjacentUnits(acc.units, supplier, config);
      if (res.suppliedIds.length === 0) return acc;
      return {
        units: res.units,
        supplyRecords: [...acc.supplyRecords, { supplierId: id, suppliedIds: res.suppliedIds }],
      };
    },
    { units: repairPass.units, supplyRecords: [] }
  );

  const destroyEvents = [...destroyedSet]
    .toSorted((a, b) => a.localeCompare(b))
    .map((unitId, idx) =>
      makeEvent(seq, 2 + idx, 'UNIT_DESTROYED', { unitId, reason: 'out_of_fuel' })
    );

  const supplyEvents = autoSupplyPass.supplyRecords.map((rec, idx) =>
    makeEvent(seq, 2 + destroyEvents.length + idx, 'UNITS_SUPPLIED', {
      supplierId: rec.supplierId,
      suppliedUnitIds: rec.suppliedIds,
      source: 'auto',
    })
  );

  const upkeepEvent = makeEvent(
    seq,
    2 + destroyEvents.length + supplyEvents.length,
    'UPKEEP_RESOLVED',
    {
      playerId,
      destroyedCount: destroyedSet.size,
      repairedUnitIds: repairPass.repairedIds,
      remainingFunds: repairPass.funds,
    }
  );

  const destroyedCoords = [...destroyedSet]
    .map((id) => state.units[id]?.position)
    .filter((pos): pos is Coordinates => pos !== undefined);
  const nextProperties =
    destroyedCoords.length > 0
      ? resetCapturesAtCoords(state.properties, destroyedCoords, config)
      : state.properties;

  return {
    units: autoSupplyPass.units,
    properties: nextProperties,
    funds: { ...state.funds, [playerId]: repairPass.funds },
    events: [incomeEvent, ...destroyEvents, ...supplyEvents, upkeepEvent],
  };
}

export type ProduceUnitResult =
  | {
      readonly ok: true;
      readonly nextState: TacticalGameState;
      readonly events: readonly DomainEvent[];
    }
  | { readonly ok: false; readonly reason: string };

export function resolveProduceUnit(
  state: TacticalGameState,
  factoryId: string,
  unitType: UnitTypeId,
  config: TacticalGameConfig,
  seq: number
): ProduceUnitResult {
  const prop = state.properties[factoryId];
  if (!prop) return { ok: false, reason: `property "${factoryId}" does not exist` };
  if (prop.owner !== state.activePlayerId) {
    return { ok: false, reason: `property "${factoryId}" is not owned by ${state.activePlayerId}` };
  }
  const terrainSpec = config.terrain[prop.type];
  const unitSpec = config.units[unitType];
  if (!terrainSpec || !unitSpec) {
    return { ok: false, reason: `unknown terrain "${prop.type}" or unit "${unitType}"` };
  }
  if (!terrainSpec.produces.includes(unitSpec.domain)) {
    return { ok: false, reason: `${prop.type} cannot produce ${unitSpec.domain} units` };
  }
  if (unitAtCoord(state, prop.position) !== undefined) {
    return {
      ok: false,
      reason: `production tile (${prop.position.x},${prop.position.y}) is occupied`,
    };
  }
  const currentFunds = state.funds[state.activePlayerId];
  if (currentFunds < unitSpec.cost) {
    return {
      ok: false,
      reason: `insufficient funds (${currentFunds} < ${unitSpec.cost})`,
    };
  }

  const newId = `${state.activePlayerId}-${unitType}-${state.nextUnitSeq}`;
  const spawned: TacticalUnit = {
    id: newId,
    owner: state.activePlayerId,
    type: unitType,
    hp: config.rules.hpMax,
    ammo: unitSpec.maxAmmo,
    fuel: unitSpec.maxFuel,
    position: prop.position,
    hasActed: true,
    isLoaded: false,
    loadedUnitIds: [],
    isSubmerged: false,
    isStealthed: false,
  };

  const nextFunds = currentFunds - unitSpec.cost;
  const nextState: TacticalGameState = {
    ...state,
    units: { ...state.units, [newId]: spawned },
    funds: { ...state.funds, [state.activePlayerId]: nextFunds },
    nextUnitSeq: state.nextUnitSeq + 1,
    traceSequence: seq,
  };

  return {
    ok: true,
    nextState,
    events: [
      makeEvent(seq, 1, 'FUNDS_DEDUCTED', {
        playerId: state.activePlayerId,
        amount: unitSpec.cost,
        remainingFunds: nextFunds,
      }),
      makeEvent(seq, 2, 'UNIT_PRODUCED', {
        unitId: newId,
        unitType,
        playerId: state.activePlayerId,
        factoryId,
        position: prop.position,
      }),
    ],
  };
}
