import type {
  Coordinates,
  FogOfWarPlayerView,
  PlayerId,
  TacticalGameConfig,
  TacticalGameState,
  TacticalUnit,
  TerrainTypeId,
} from './types';

export function manhattanDistance(a: Coordinates, b: Coordinates): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function coordsEqual(a: Coordinates, b: Coordinates): boolean {
  return a.x === b.x && a.y === b.y;
}

export function inBounds(state: TacticalGameState, coord: Coordinates): boolean {
  return (
    Number.isInteger(coord.x) &&
    Number.isInteger(coord.y) &&
    coord.x >= 0 &&
    coord.y >= 0 &&
    coord.x < state.map.width &&
    coord.y < state.map.height
  );
}

export function getTerrainAt(
  state: TacticalGameState,
  coord: Coordinates
): TerrainTypeId | undefined {
  return state.map.tiles.at(coord.y)?.at(coord.x);
}

export function findOnMapUnitAt(
  state: TacticalGameState,
  coord: Coordinates
): TacticalUnit | undefined {
  return Object.values(state.units).find(
    (u): u is TacticalUnit => u !== undefined && !u.isLoaded && coordsEqual(u.position, coord)
  );
}

export function getEffectiveVision(
  state: TacticalGameState,
  config: TacticalGameConfig,
  unit: TacticalUnit
): number {
  const unitSpec = config.units[unit.type];
  if (!unitSpec) return config.rules.minVision;
  const terrainId = getTerrainAt(state, unit.position);
  const terrainSpec = terrainId ? config.terrain[terrainId] : undefined;
  const mountainBonus = unitSpec.domain === 'ground' && terrainSpec ? terrainSpec.visionBonus : 0;
  const weatherMod = config.weather[state.weather]?.visionModifier ?? 0;
  return Math.max(config.rules.minVision, unitSpec.vision + mountainBonus + weatherMod);
}

function activeUnitsOf(state: TacticalGameState, playerId: PlayerId): readonly TacticalUnit[] {
  return Object.values(state.units).filter(
    (u): u is TacticalUnit => u !== undefined && !u.isLoaded && u.owner === playerId
  );
}

function hasAdjacentViewerUnit(viewerUnits: readonly TacticalUnit[], coord: Coordinates): boolean {
  return viewerUnits.some((u) => manhattanDistance(u.position, coord) <= 1);
}

function isTileRevealedInFoW(
  state: TacticalGameState,
  config: TacticalGameConfig,
  viewerPlayerId: PlayerId,
  viewerUnits: readonly TacticalUnit[],
  coord: Coordinates
): boolean {
  const terrainId = getTerrainAt(state, coord);
  const terrainSpec = terrainId ? config.terrain[terrainId] : undefined;
  const ownsPropertyHere = Object.values(state.properties).some(
    (p) => p?.owner === viewerPlayerId && coordsEqual(p.position, coord)
  );
  if (ownsPropertyHere) return true;
  if (terrainSpec?.hidesUnitsInFoW) {
    return hasAdjacentViewerUnit(viewerUnits, coord);
  }
  return viewerUnits.some(
    (u) => manhattanDistance(u.position, coord) <= getEffectiveVision(state, config, u)
  );
}

/**
 * Pure tile visibility grid for `viewerPlayerId`.
 * When `state.fogOfWar` is false, all in-bounds tiles are visible (stealthed/submerged units
 * are still checked separately via `isUnitVisibleToPlayer`).
 */
export function computeVisibilityMap(
  state: TacticalGameState,
  config: TacticalGameConfig,
  viewerPlayerId: PlayerId
): readonly (readonly boolean[])[] {
  if (!state.fogOfWar) {
    return Array.from({ length: state.map.height }, () =>
      Array.from({ length: state.map.width }, () => true)
    );
  }
  const viewerUnits = activeUnitsOf(state, viewerPlayerId);
  return Array.from({ length: state.map.height }, (_, y) =>
    Array.from({ length: state.map.width }, (_, x) =>
      isTileRevealedInFoW(state, config, viewerPlayerId, viewerUnits, { x, y })
    )
  );
}

/**
 * Pure unit visibility check enforcing:
 * - Own on-map units are always visible; loaded cargo is never visible on-map.
 * - Submerged submarines and stealthed aircraft require an orthogonally adjacent friendly unit
 *   even when Fog of War is disabled.
 * - Forest/Reef concealment requires orthogonal adjacency when Fog of War is enabled.
 */
export function isUnitVisibleToPlayer(
  state: TacticalGameState,
  config: TacticalGameConfig,
  unitId: string,
  viewerPlayerId: PlayerId
): boolean {
  const unit = state.units[unitId];
  if (!unit || unit.isLoaded) return false;
  if (unit.owner === viewerPlayerId) return true;

  const viewerUnits = activeUnitsOf(state, viewerPlayerId);
  if (unit.isSubmerged || unit.isStealthed) {
    return hasAdjacentViewerUnit(viewerUnits, unit.position);
  }
  if (!state.fogOfWar) return true;
  return isTileRevealedInFoW(state, config, viewerPlayerId, viewerUnits, unit.position);
}

/**
 * Project a strictly sanitized Fog-of-War observation for `viewerPlayerId`.
 * Only includes the viewer's own units (including own loaded cargo) and enemy units that
 * pass `isUnitVisibleToPlayer`. External AI FSMs consume this view exclusively so they can
 * never inspect hidden enemy units.
 */
export function projectFogOfWarView(
  state: TacticalGameState,
  config: TacticalGameConfig,
  viewerPlayerId: PlayerId
): FogOfWarPlayerView {
  const visibilityMap = computeVisibilityMap(state, config, viewerPlayerId);
  const visibleUnits = Object.entries(state.units).reduce<
    Readonly<Record<string, TacticalUnit | undefined>>
  >((acc, [id, unit]) => {
    if (!unit) return acc;
    if (unit.owner === viewerPlayerId) return { ...acc, [id]: unit };
    if (isUnitVisibleToPlayer(state, config, id, viewerPlayerId)) {
      return { ...acc, [id]: unit };
    }
    return acc;
  }, {});

  return {
    viewerPlayerId,
    turn: state.turn,
    playerOrder: state.playerOrder,
    eliminatedPlayers: state.eliminatedPlayers,
    activePlayerId: state.activePlayerId,
    phase: state.phase,
    fogOfWar: state.fogOfWar,
    luckEnabled: state.luckEnabled,
    weather: state.weather,
    propertyWinTarget: state.propertyWinTarget,
    maxTurns: state.maxTurns,
    pendingAction: state.pendingAction,
    configHash: state.configHash,
    map: state.map,
    visibilityMap,
    visibleUnits,
    properties: state.properties,
    funds: state.funds[viewerPlayerId],
    winState: state.winState,
  };
}
