/**
 * Pure read-only tactical query helpers shared by `tacticsSession.ts` and UI derived hooks.
 * Strictly functional (zero mutation, zero `let`, zero classes).
 */
import type {
  BattleCommandRecord,
  BattleEngineState,
  BattlePlayerId,
  BattleState,
  BattleUnit,
  GridCoord,
} from './battle.types';
import {
  canLoadCargo,
  CARDINAL_DELTAS,
  computeVisibilityMap,
  findShortestPath,
  getEffectiveMoveCost,
  getIndirectFireZone,
  getReachableTiles,
  isUnitVisibleToPlayer,
  manhattanDistance,
  previewCombat,
  type CombatPreview,
  type TacticalGameConfig,
  type TacticalGameState,
  type TacticalProperty,
  type TacticalUnit,
} from './tactics/index';

/** Bidirectional structural proof with zero casts and zero runtime cost. */
export function asTacticalState(state: BattleEngineState): TacticalGameState {
  return state;
}

export function asBattleEngineState(state: TacticalGameState): BattleEngineState {
  return state;
}

export function coordsEqual(a: GridCoord, b: GridCoord): boolean {
  return a.x === b.x && a.y === b.y;
}

export function inMapBounds(state: BattleEngineState, coord: GridCoord): boolean {
  return coord.x >= 0 && coord.y >= 0 && coord.x < state.map.width && coord.y < state.map.height;
}

export function getTerrainAtCoord(state: BattleEngineState, coord: GridCoord): string | null {
  return state.map.tiles[coord.y]?.[coord.x] ?? null;
}

export function toVisualHp(hp: number, config: TacticalGameConfig): number {
  if (hp <= 0) return 0;
  return Math.max(1, Math.ceil(hp / config.rules.hpVisualDivisor));
}

export function isReadyActiveUnit(
  state: BattleEngineState,
  unit: BattleUnit | null | undefined
): boolean {
  return unit?.owner === state.activePlayerId && !unit.hasActed && !unit.isLoaded;
}

export function getOnMapUnits(state: BattleEngineState): readonly BattleUnit[] {
  return Object.values(state.units).filter((u): u is BattleUnit => u !== undefined && !u.isLoaded);
}

export function findPropertyAtCoord(
  state: BattleEngineState,
  coord: GridCoord
): TacticalProperty | null {
  return (
    Object.values(state.properties).find(
      (p): p is TacticalProperty => p !== undefined && coordsEqual(p.position, coord)
    ) ?? null
  );
}

export function findOnMapUnitAtCoord(
  state: BattleEngineState,
  coord: GridCoord
): BattleUnit | null {
  return (
    Object.values(state.units).find(
      (u): u is BattleUnit => u !== undefined && !u.isLoaded && coordsEqual(u.position, coord)
    ) ?? null
  );
}

export function findVisibleUnitAtCoord(
  state: BattleEngineState,
  coord: GridCoord,
  viewerId: BattlePlayerId,
  config: TacticalGameConfig
): BattleUnit | null {
  const unit = findOnMapUnitAtCoord(state, coord);
  if (!unit) return null;
  if (unit.owner === viewerId) return unit;
  return isUnitVisibleToPlayer(asTacticalState(state), config, unit.id, viewerId) ? unit : null;
}

export function getVisibleEnemyUnits(
  state: BattleEngineState,
  viewerId: BattlePlayerId,
  config: TacticalGameConfig
): readonly BattleUnit[] {
  const tac = asTacticalState(state);
  return getOnMapUnits(state).filter(
    (u) => u.owner !== viewerId && isUnitVisibleToPlayer(tac, config, u.id, viewerId)
  );
}

export function canJoinUnitsPair(
  source: TacticalUnit,
  target: TacticalUnit,
  config: TacticalGameConfig
): boolean {
  if (source.id === target.id) return false;
  if (source.owner !== target.owner || source.type !== target.type) return false;
  if (source.isLoaded || target.isLoaded) return false;
  if (target.hp >= config.rules.hpMax) return false;
  const spec = config.units[target.type];
  const combinedCargo = source.loadedUnitIds.length + target.loadedUnitIds.length;
  return combinedCargo <= (spec?.carryCapacity ?? 0);
}

export function findUnitReachableTiles(
  state: BattleEngineState,
  unitId: string,
  config: TacticalGameConfig
): readonly GridCoord[] {
  if (state.pendingAction !== null) return [];
  const unit = state.units[unitId];
  if (!unit || !isReadyActiveUnit(state, unit)) return [];
  return getReachableTiles(asTacticalState(state), config, unitId).map((t) => t.coord);
}

export function findLoadAndJoinCoords(
  state: BattleEngineState,
  unitId: string,
  config: TacticalGameConfig
): readonly GridCoord[] {
  if (state.pendingAction !== null) return [];
  const unit = state.units[unitId];
  if (!unit || !isReadyActiveUnit(state, unit)) return [];
  const tac = asTacticalState(state);
  return getOnMapUnits(state)
    .filter((other) => {
      if (other.id === unit.id || other.owner !== unit.owner) return false;
      const canLoad = canLoadCargo(tac, other.id, unit.id, config).ok;
      const canJoin = canJoinUnitsPair(unit, other, config);
      if (!canLoad && !canJoin) return false;
      return findShortestPath(tac, config, unit.id, other.position, true) !== null;
    })
    .map((u) => u.position);
}

export function findAttackableEnemies(
  state: BattleEngineState,
  attackerId: string,
  config: TacticalGameConfig
): readonly { readonly unit: BattleUnit; readonly preview: CombatPreview }[] {
  const tac = asTacticalState(state);
  const attacker = state.units[attackerId];
  if (!attacker || !isReadyActiveUnit(state, attacker)) return [];
  return getVisibleEnemyUnits(state, attacker.owner, config).reduce<
    readonly { readonly unit: BattleUnit; readonly preview: CombatPreview }[]
  >((acc, enemy) => {
    const preview = previewCombat(tac, config, attackerId, enemy.id);
    return preview.canAttack ? [...acc, { unit: enemy, preview }] : acc;
  }, []);
}

/** Tiles a ready indirect-fire unit can hit from its current tile, with or without targets. */
export function findIndirectFireZone(
  state: BattleEngineState,
  unitId: string,
  config: TacticalGameConfig
): readonly GridCoord[] {
  const unit = state.units[unitId];
  if (!unit || !isReadyActiveUnit(state, unit)) return [];
  return getIndirectFireZone(asTacticalState(state), config, unitId);
}

export function findValidUnloadCoords(
  state: BattleEngineState,
  transportId: string,
  cargoUnitId: string,
  config: TacticalGameConfig
): readonly GridCoord[] {
  const transport = state.units[transportId];
  const cargo = state.units[cargoUnitId];
  if (!transport || !cargo || transport.isLoaded || transport.hasActed) return [];
  if (!transport.loadedUnitIds.includes(cargoUnitId)) return [];
  const transportSpec = config.units[transport.type];
  return CARDINAL_DELTAS.reduce<readonly GridCoord[]>((acc, delta) => {
    const dest: GridCoord = {
      x: transport.position.x + delta.x,
      y: transport.position.y + delta.y,
    };
    if (!inMapBounds(state, dest)) return acc;
    if (findOnMapUnitAtCoord(state, dest) !== null) return acc;
    const terrainId = getTerrainAtCoord(state, dest);
    if (!terrainId) return acc;
    if (
      transportSpec?.unloadTerrainAllowlist &&
      !transportSpec.unloadTerrainAllowlist.includes(terrainId)
    ) {
      return acc;
    }
    if (getEffectiveMoveCost(config, cargo.type, terrainId, state.weather) === null) return acc;
    return [...acc, dest];
  }, []);
}

export function canUnitCaptureAtPosition(
  state: BattleEngineState,
  unitId: string,
  config: TacticalGameConfig
): TacticalProperty | null {
  const unit = state.units[unitId];
  if (!unit || !isReadyActiveUnit(state, unit)) return null;
  if (!config.units[unit.type]?.canCapture) return null;
  const prop = findPropertyAtCoord(state, unit.position);
  if (!prop || prop.owner === unit.owner) return null;
  return config.terrain[prop.type]?.capturable ? prop : null;
}

export function canUnitFireSiloAtPosition(
  state: BattleEngineState,
  unitId: string,
  config: TacticalGameConfig
): TacticalProperty | null {
  const unit = state.units[unitId];
  if (!unit || !isReadyActiveUnit(state, unit)) return null;
  if (!config.units[unit.type]?.canCapture) return null;
  const prop = findPropertyAtCoord(state, unit.position);
  if (!prop || prop.siloSpent) return null;
  return config.terrain[prop.type]?.isSilo ? prop : null;
}

export function canUnitSupplyAtPosition(
  state: BattleEngineState,
  unitId: string,
  config: TacticalGameConfig
): boolean {
  const unit = state.units[unitId];
  if (!unit || !isReadyActiveUnit(state, unit)) return false;
  const spec = config.units[unit.type];
  if (!spec?.canSupply) return false;
  return getOnMapUnits(state).some((ally) => {
    if (ally.id === unit.id || ally.owner !== unit.owner) return false;
    if (manhattanDistance(unit.position, ally.position) !== 1) return false;
    const allySpec = config.units[ally.type];
    if (!allySpec || !spec.resupplyDomains.includes(allySpec.domain)) return false;
    return ally.fuel < allySpec.maxFuel || ally.ammo < allySpec.maxAmmo;
  });
}

export function computeSiloBlastCoords(
  state: BattleEngineState,
  center: GridCoord | null,
  config: TacticalGameConfig
): readonly GridCoord[] {
  if (!center || !inMapBounds(state, center)) return [];
  const radius = config.rules.combat.siloRadius;
  const ys = Array.from({ length: radius * 2 + 1 }, (_, i) => center.y - radius + i);
  const xs = Array.from({ length: radius * 2 + 1 }, (_, i) => center.x - radius + i);
  return ys.flatMap((y) =>
    xs.reduce<readonly GridCoord[]>((acc, x) => {
      const coord = { x, y };
      if (!inMapBounds(state, coord)) return acc;
      if (manhattanDistance(center, coord) > radius) return acc;
      return [...acc, coord];
    }, [])
  );
}

export function countNestedCargo(state: BattleEngineState, unitId: string, depth = 0): number {
  if (depth > 5) return 0;
  const unit = state.units[unitId];
  if (!unit) return 0;
  return unit.loadedUnitIds.reduce(
    (sum, childId) => sum + 1 + countNestedCargo(state, childId, depth + 1),
    0
  );
}

export function getProducibleUnitsForProperty(
  state: BattleEngineState,
  propertyId: string,
  config: TacticalGameConfig
): readonly string[] {
  const prop = state.properties[propertyId];
  if (prop?.owner !== state.activePlayerId) return [];
  if (findOnMapUnitAtCoord(state, prop.position) !== null) return [];
  const terrainSpec = config.terrain[prop.type];
  if (!terrainSpec || terrainSpec.produces.length === 0) return [];
  return config.unitIds.filter((unitType) => {
    const spec = config.units[unitType];
    return spec !== undefined && terrainSpec.produces.includes(spec.domain);
  });
}

export function computeVisibilityGridForActivePlayer(
  state: BattleEngineState,
  config: TacticalGameConfig
): readonly (readonly boolean[])[] | null {
  if (!state.fogOfWar) return null;
  return computeVisibilityMap(asTacticalState(state), config, state.activePlayerId);
}

function tryAppendAdjacentStep(
  state: BattleEngineState,
  unit: BattleUnit,
  currentPath: readonly GridCoord[],
  nextCoord: GridCoord,
  allowFriendlyDest: boolean,
  config: TacticalGameConfig
): readonly GridCoord[] | null {
  const last = currentPath.at(-1);
  if (!last || manhattanDistance(last, nextCoord) !== 1) return null;
  const tac = asTacticalState(state);
  const reachable = getReachableTiles(tac, config, unit.id);
  const canLand = allowFriendlyDest || reachable.some((t) => coordsEqual(t.coord, nextCoord));
  if (!canLand) return null;
  if (!findShortestPath(tac, config, unit.id, nextCoord, allowFriendlyDest)) return null;

  const candidate = [...currentPath, nextCoord];
  const candidateCost = candidate.slice(1).reduce<number | null>((sum, stepCoord) => {
    if (sum === null) return null;
    const terrainId = getTerrainAtCoord(state, stepCoord);
    if (!terrainId) return null;
    const cost = getEffectiveMoveCost(config, unit.type, terrainId, state.weather);
    return cost === null ? null : sum + cost;
  }, 0);
  const spec = config.units[unit.type];
  if (candidateCost !== null && spec && candidateCost <= spec.move && candidateCost <= unit.fuel) {
    return candidate;
  }
  return null;
}

export function extendUnitDragPath(
  state: BattleEngineState,
  unitId: string,
  currentPath: readonly GridCoord[],
  nextCoord: GridCoord,
  config: TacticalGameConfig
): readonly GridCoord[] | null {
  if (state.pendingAction !== null) return null;
  const unit = state.units[unitId];
  if (!unit || !isReadyActiveUnit(state, unit)) return null;
  const last = currentPath.at(-1);
  if (last && coordsEqual(last, nextCoord)) return currentPath;

  const existingIdx = currentPath.findIndex((c) => coordsEqual(c, nextCoord));
  if (existingIdx >= 0) return currentPath.slice(0, existingIdx + 1);

  const tac = asTacticalState(state);
  const occupant = findOnMapUnitAtCoord(state, nextCoord);
  const allowFriendlyDest =
    occupant !== null &&
    occupant.id !== unit.id &&
    occupant.owner === unit.owner &&
    (canLoadCargo(tac, occupant.id, unit.id, config).ok ||
      canJoinUnitsPair(unit, occupant, config));

  const appended = tryAppendAdjacentStep(
    state,
    unit,
    currentPath,
    nextCoord,
    allowFriendlyDest,
    config
  );
  if (appended) return appended;

  return findShortestPath(tac, config, unitId, nextCoord, allowFriendlyDest);
}

function compareUnitsInReadingOrder(a: BattleUnit, b: BattleUnit): number {
  if (a.position.y !== b.position.y) return a.position.y - b.position.y;
  if (a.position.x !== b.position.x) return a.position.x - b.position.x;
  return a.id.localeCompare(b.id);
}

function isCoordAtOrAfter(pos: GridCoord, ref: GridCoord): boolean {
  return pos.y > ref.y || (pos.y === ref.y && pos.x >= ref.x);
}

function isCoordAfter(pos: GridCoord, ref: GridCoord): boolean {
  return pos.y > ref.y || (pos.y === ref.y && pos.x > ref.x);
}

function isSessionFocusInteractive(session: BattleState): boolean {
  return (
    !session.tactical.winState.isGameOver &&
    !session.privacyCurtainActive &&
    session.controllers[session.tactical.activePlayerId].kind !== 'ai'
  );
}

function sliceCurrentTurnCommands(
  commandLog: readonly BattleCommandRecord[]
): readonly BattleCommandRecord[] {
  const lastBoundaryIdx = commandLog.reduce(
    (last, cmd, idx) => (cmd.type === 'BEGIN_TURN' || cmd.type === 'END_TURN' ? idx : last),
    -1
  );
  return commandLog.slice(lastBoundaryIdx + 1);
}

function extractAssignedCandidateIds(
  cmd: BattleCommandRecord,
  state: BattleEngineState
): readonly string[] {
  switch (cmd.type) {
    case 'WAIT_UNIT':
    case 'CAPTURE_PROPERTY':
    case 'SUPPLY_ADJACENT':
    case 'SUBMERGE_UNIT':
    case 'SURFACE_UNIT':
    case 'ENABLE_STEALTH':
    case 'DISABLE_STEALTH':
    case 'FIRE_SILO':
    case 'MOVE_UNIT':
      return [cmd.unitId];
    case 'ATTACK_UNIT':
      return [cmd.attackerId];
    case 'JOIN_UNITS':
      return [cmd.targetUnitId];
    case 'UNLOAD_UNIT':
      return [cmd.cargoUnitId, cmd.transportId];
    case 'PRODUCE_UNIT': {
      const prop = state.properties[cmd.factoryId];
      const spawned = prop ? findOnMapUnitAtCoord(state, prop.position) : null;
      return spawned ? [spawned.id] : [];
    }
    default:
      return [];
  }
}

export function getReadyActiveUnits(state: BattleEngineState): readonly BattleUnit[] {
  return Object.values(state.units)
    .filter((u): u is BattleUnit => u !== undefined && isReadyActiveUnit(state, u))
    .toSorted(compareUnitsInReadingOrder);
}

export function getAssignedActiveUnits(session: BattleState): readonly BattleUnit[] {
  const tac = session.tactical;
  const activePlayerId = tac.activePlayerId;
  const isAssignedOnMap = (u: BattleUnit | undefined): u is BattleUnit =>
    u?.owner === activePlayerId && !u.isLoaded && u.hasActed;

  const rawIds = sliceCurrentTurnCommands(session.commandLog).flatMap((cmd) =>
    extractAssignedCandidateIds(cmd, tac)
  );
  const dedupedIds = rawIds.reduce<readonly string[]>(
    (acc, id) => [...acc.filter((existing) => existing !== id), id],
    []
  );
  const fromLog = dedupedIds
    .map((id) => tac.units[id])
    .filter((u): u is BattleUnit => isAssignedOnMap(u));
  const loggedIdSet = new Set(fromLog.map((u) => u.id));
  const fallbackAssigned = Object.values(tac.units)
    .filter((u): u is BattleUnit => isAssignedOnMap(u) && !loggedIdSet.has(u.id))
    .toSorted(compareUnitsInReadingOrder);

  return [...fallbackAssigned, ...fromLog];
}

export function findNextReadyUnit(session: BattleState): BattleUnit | null {
  if (!isSessionFocusInteractive(session)) return null;
  const ready = getReadyActiveUnits(session.tactical);
  if (ready.length === 0) return null;

  const pendingId = session.tactical.pendingAction?.unitId ?? null;
  if (pendingId !== null) {
    const others = ready.filter((u) => u.id !== pendingId);
    if (others.length === 0) return null;
    const pendingUnit = session.tactical.units[pendingId];
    const refCoord = pendingUnit?.position ?? session.cursor;
    return others.find((u) => isCoordAfter(u.position, refCoord)) ?? others[0];
  }

  if (session.selectedUnitId !== null) {
    const selIdx = ready.findIndex((u) => u.id === session.selectedUnitId);
    if (selIdx >= 0) {
      return ready[(selIdx + 1) % ready.length] ?? null;
    }
  }

  return ready.find((u) => isCoordAtOrAfter(u.position, session.cursor)) ?? ready[0];
}

/** The ready unit that follows `finishedPos` in reading order, wrapping to the first one. */
export function findNextReadyUnitAfter(
  state: BattleEngineState,
  finishedPos: GridCoord
): BattleUnit | null {
  const ready = getReadyActiveUnits(state);
  const after = ready.find((u) => isCoordAfter(u.position, finishedPos));
  if (after) return after;
  return ready.length > 0 ? ready[0] : null;
}

/**
 * The owned, empty production property the player can still afford to build at, next after `ref`
 * in reading order (wrapping). Used to remind the player that a build is still available.
 */
export function findNextIdleProperty(
  state: BattleEngineState,
  ref: GridCoord,
  config: TacticalGameConfig
): TacticalProperty | null {
  const funds = state.funds[state.activePlayerId];
  const idle = Object.values(state.properties)
    .filter(
      (p): p is TacticalProperty =>
        p !== undefined &&
        getProducibleUnitsForProperty(state, p.id, config).some(
          (unitType) => (config.units[unitType]?.cost ?? Number.POSITIVE_INFINITY) <= funds
        )
    )
    .toSorted((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
  return idle.find((p) => isCoordAfter(p.position, ref)) ?? idle.at(0) ?? null;
}

export function findPrevAssignedUnit(session: BattleState): BattleUnit | null {
  if (!isSessionFocusInteractive(session)) return null;
  if (session.tactical.pendingAction !== null) return null;
  const assigned = getAssignedActiveUnits(session);
  if (assigned.length === 0) return null;

  const curIdx = assigned.findIndex((u) => coordsEqual(u.position, session.cursor));
  if (curIdx >= 0) {
    return assigned[(curIdx - 1 + assigned.length) % assigned.length] ?? null;
  }
  return assigned.at(-1) ?? null;
}
