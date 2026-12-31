import type {
  Coordinates,
  TacticalGameConfig,
  TacticalGameState,
  TacticalUnit,
  TerrainTypeId,
  UnitTypeId,
  WeatherId,
} from './types';
import {
  coordsEqual,
  findOnMapUnitAt,
  getTerrainAt,
  inBounds,
  isUnitVisibleToPlayer,
  manhattanDistance,
} from './visibility';

export interface ReachableTile {
  readonly coord: Coordinates;
  readonly moveCost: number;
  readonly fuelCost: number;
  readonly steps: number;
}

export interface MovePathValidationOptions {
  readonly allowOccupiedEnd?: boolean;
}

export interface MoveAmbushInfo {
  readonly unitId: string;
  readonly coord: Coordinates;
}

export type MovePathValidationResult =
  | {
      readonly ok: true;
      readonly finalCoord: Coordinates;
      readonly traversedPath: readonly Coordinates[];
      readonly moveCost: number;
      readonly fuelSpent: number;
      readonly ambushedBy: MoveAmbushInfo | null;
    }
  | { readonly ok: false; readonly reason: string };

/** Canonical cardinal tie-break order: North, East, South, West. */
export const CARDINAL_DELTAS: readonly Coordinates[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

function coordKey(c: Coordinates): string {
  return `${c.x},${c.y}`;
}

/**
 * Data-driven movement cost for a unit entering `terrainId` under `weatherId`.
 * Returns `null` when the terrain is impassable for the unit's `moveType`.
 */
export function getEffectiveMoveCost(
  config: TacticalGameConfig,
  unitType: UnitTypeId,
  terrainId: TerrainTypeId,
  weatherId: WeatherId
): number | null {
  const unitSpec = config.units[unitType];
  const terrainSpec = config.terrain[terrainId];
  if (!unitSpec || !terrainSpec) return null;
  const baseCost = terrainSpec.moveCosts[unitSpec.moveType];
  if (typeof baseCost !== 'number') return null;

  const weatherSpec = config.weather[weatherId];
  if (!weatherSpec) return baseCost;
  const override = weatherSpec.terrainMoveOverrides[terrainId]?.[unitSpec.moveType];
  if (override !== undefined) return override;
  const mult = weatherSpec.moveCostMultipliers[unitSpec.moveType] ?? 1;
  return Math.max(1, Math.round(baseCost * mult));
}

export function getStepFuelCost(moveCost: number, config: TacticalGameConfig): number {
  return config.rules.fuelCostMode === 'perTile' ? 1 : moveCost;
}

function enemyBlocksPassThrough(
  config: TacticalGameConfig,
  movingUnit: TacticalUnit,
  occupant: TacticalUnit
): boolean {
  const moveSpec = config.units[movingUnit.type];
  const occSpec = config.units[occupant.type];
  if (!moveSpec || !occSpec) return true;
  if (
    config.rules.airPassesOverSurfaceEnemies &&
    moveSpec.domain === 'air' &&
    occSpec.domain !== 'air'
  ) {
    return false;
  }
  return true;
}

interface SearchNode {
  readonly coord: Coordinates;
  readonly moveCost: number;
  readonly fuelCost: number;
  readonly steps: number;
  readonly parentKey: string | null;
}

interface SearchState {
  readonly best: Readonly<Record<string, SearchNode | undefined>>;
  readonly buckets: Readonly<Record<number, readonly SearchNode[] | undefined>>;
}

function isStrictlyBetter(candidate: SearchNode, existing: SearchNode | undefined): boolean {
  if (!existing) return true;
  if (candidate.moveCost !== existing.moveCost) return candidate.moveCost < existing.moveCost;
  if (candidate.steps !== existing.steps) return candidate.steps < existing.steps;
  return false;
}

function canExpandInto(
  state: TacticalGameState,
  config: TacticalGameConfig,
  unit: TacticalUnit,
  nextCoord: Coordinates,
  allowOccupiedDest?: Coordinates
): boolean {
  const occupant = findOnMapUnitAt(state, nextCoord);
  if (!occupant || occupant.id === unit.id || occupant.owner === unit.owner) return true;
  if (allowOccupiedDest && coordsEqual(nextCoord, allowOccupiedDest)) return true;
  const visible = isUnitVisibleToPlayer(state, config, occupant.id, unit.owner);
  if (!visible) return true;
  return !enemyBlocksPassThrough(config, unit, occupant);
}

function expandNeighbors(
  state: TacticalGameState,
  config: TacticalGameConfig,
  unit: TacticalUnit,
  maxMove: number,
  node: SearchNode,
  search: SearchState,
  allowOccupiedDest?: Coordinates
): SearchState {
  const nodeKey = coordKey(node.coord);
  const currentBest = search.best[nodeKey];
  if (
    currentBest &&
    (currentBest.moveCost < node.moveCost ||
      (currentBest.moveCost === node.moveCost && currentBest.steps < node.steps))
  ) {
    return search;
  }

  return CARDINAL_DELTAS.reduce<SearchState>((acc, delta) => {
    const nextCoord: Coordinates = { x: node.coord.x + delta.x, y: node.coord.y + delta.y };
    if (!inBounds(state, nextCoord)) return acc;
    const terrainId = getTerrainAt(state, nextCoord);
    if (!terrainId) return acc;
    const stepMove = getEffectiveMoveCost(config, unit.type, terrainId, state.weather);
    if (stepMove === null) return acc;
    const nextMove = node.moveCost + stepMove;
    const nextFuel = node.fuelCost + getStepFuelCost(stepMove, config);
    if (nextMove > maxMove || nextFuel > unit.fuel) return acc;
    if (!canExpandInto(state, config, unit, nextCoord, allowOccupiedDest)) return acc;

    const nextNode: SearchNode = {
      coord: nextCoord,
      moveCost: nextMove,
      fuelCost: nextFuel,
      steps: node.steps + 1,
      parentKey: nodeKey,
    };
    const nextKey = coordKey(nextCoord);
    if (!isStrictlyBetter(nextNode, acc.best[nextKey])) return acc;
    const existingBucket = acc.buckets[nextMove] ?? [];
    return {
      best: { ...acc.best, [nextKey]: nextNode },
      buckets: { ...acc.buckets, [nextMove]: [...existingBucket, nextNode] },
    };
  }, search);
}

function runCanonicalSearch(
  state: TacticalGameState,
  config: TacticalGameConfig,
  unit: TacticalUnit,
  allowOccupiedDest?: Coordinates
): Readonly<Record<string, SearchNode | undefined>> {
  const spec = config.units[unit.type];
  if (!spec || unit.isLoaded || unit.fuel <= 0 || spec.move <= 0) {
    const startKey = coordKey(unit.position);
    return {
      [startKey]: {
        coord: unit.position,
        moveCost: 0,
        fuelCost: 0,
        steps: 0,
        parentKey: null,
      },
    };
  }
  const maxMove = spec.move;
  const startNode: SearchNode = {
    coord: unit.position,
    moveCost: 0,
    fuelCost: 0,
    steps: 0,
    parentKey: null,
  };
  const startKey = coordKey(unit.position);
  const initial: SearchState = {
    best: { [startKey]: startNode },
    buckets: { 0: [startNode] },
  };
  const finalState = Array.from({ length: maxMove + 1 }, (_, cost) => cost).reduce<SearchState>(
    (acc, cost) => {
      const bucket = acc.buckets[cost] ?? [];
      return bucket.reduce<SearchState>(
        (inner, node) =>
          expandNeighbors(state, config, unit, maxMove, node, inner, allowOccupiedDest),
        acc
      );
    },
    initial
  );
  return finalState.best;
}

function canEndOnTile(
  state: TacticalGameState,
  config: TacticalGameConfig,
  unit: TacticalUnit,
  coord: Coordinates
): boolean {
  if (coordsEqual(coord, unit.position)) return true;
  const occupant = findOnMapUnitAt(state, coord);
  if (!occupant) return true;
  if (occupant.owner === unit.owner) return false;
  return !isUnitVisibleToPlayer(state, config, occupant.id, unit.owner);
}

/**
 * Pure canonical reachability query sorted deterministically by (y, x).
 * Units with 0 fuel or loaded cargo can only occupy their current tile (or none if loaded).
 */
export function getReachableTiles(
  state: TacticalGameState,
  config: TacticalGameConfig,
  unitId: string
): readonly ReachableTile[] {
  const unit = state.units[unitId];
  if (!unit || unit.isLoaded) return [];
  const best = runCanonicalSearch(state, config, unit);
  return Object.values(best)
    .filter((n): n is SearchNode => n !== undefined && canEndOnTile(state, config, unit, n.coord))
    .map((n) => ({
      coord: n.coord,
      moveCost: n.moveCost,
      fuelCost: n.fuelCost,
      steps: n.steps,
    }))
    .toSorted((a, b) => (a.coord.y !== b.coord.y ? a.coord.y - b.coord.y : a.coord.x - b.coord.x));
}

function reconstructPath(
  best: Readonly<Record<string, SearchNode | undefined>>,
  destKey: string,
  acc: readonly Coordinates[] = []
): readonly Coordinates[] {
  const node = best[destKey];
  if (!node) return acc;
  const nextAcc = [node.coord, ...acc];
  if (node.parentKey === null) return nextAcc;
  return reconstructPath(best, node.parentKey, nextAcc);
}

/**
 * Pure canonical shortest path finder (`[start, ..., destination]`).
 * Returns `null` when destination is unreachable within move/fuel limits.
 */
export function findShortestPath(
  state: TacticalGameState,
  config: TacticalGameConfig,
  unitId: string,
  destination: Coordinates,
  allowOccupiedDestination = false
): readonly Coordinates[] | null {
  const unit = state.units[unitId];
  if (!unit || unit.isLoaded || !inBounds(state, destination)) return null;
  if (!allowOccupiedDestination && !canEndOnTile(state, config, unit, destination)) return null;

  const best = runCanonicalSearch(
    state,
    config,
    unit,
    allowOccupiedDestination ? destination : undefined
  );
  const destKey = coordKey(destination);
  if (!best[destKey]) return null;
  return reconstructPath(best, destKey);
}

interface TraversedStep {
  readonly coord: Coordinates;
  readonly moveCost: number;
  readonly fuelSpent: number;
}

interface WalkState {
  readonly ok: boolean;
  readonly reason: string;
  readonly halted: boolean;
  readonly moveCost: number;
  readonly fuelSpent: number;
  readonly traversed: readonly TraversedStep[];
  readonly ambushedBy: MoveAmbushInfo | null;
}

function backtrackToUnoccupiedStep(
  traversed: readonly TraversedStep[],
  state: TacticalGameState,
  unit: TacticalUnit
): readonly TraversedStep[] {
  const lastFreeIdx = traversed.reduce((bestIdx, entry, idx) => {
    if (coordsEqual(entry.coord, unit.position)) return idx;
    const occupant = findOnMapUnitAt(state, entry.coord);
    return !occupant || occupant.id === unit.id ? idx : bestIdx;
  }, 0);
  return traversed.slice(0, lastFreeIdx + 1);
}

function resolveOccupiedStep(
  acc: WalkState,
  nextCoord: Coordinates,
  isLast: boolean,
  state: TacticalGameState,
  config: TacticalGameConfig,
  unit: TacticalUnit,
  occupant: TacticalUnit,
  allowOccupiedEnd: boolean
): WalkState | null {
  if (occupant.owner === unit.owner) {
    return isLast && !allowOccupiedEnd
      ? { ...acc, ok: false, reason: 'cannot end move on an occupied friendly tile' }
      : null;
  }
  const visible = isUnitVisibleToPlayer(state, config, occupant.id, unit.owner);
  const blocks = enemyBlocksPassThrough(config, unit, occupant);
  if (!visible) {
    if (!blocks && !isLast) return null;
    const safeTraversed = backtrackToUnoccupiedStep(acc.traversed, state, unit);
    const safeLast = safeTraversed.at(-1);
    return {
      ...acc,
      halted: true,
      moveCost: safeLast?.moveCost ?? 0,
      fuelSpent: safeLast?.fuelSpent ?? 0,
      traversed: safeTraversed,
      ambushedBy: { unitId: occupant.id, coord: nextCoord },
    };
  }
  return isLast || blocks
    ? { ...acc, ok: false, reason: `path blocked by enemy unit "${occupant.id}"` }
    : null;
}

function walkPathStep(
  acc: WalkState,
  nextCoord: Coordinates,
  idx: number,
  totalSteps: number,
  state: TacticalGameState,
  config: TacticalGameConfig,
  unit: TacticalUnit,
  maxMove: number,
  allowOccupiedEnd: boolean
): WalkState {
  if (!acc.ok || acc.halted) return acc;
  const prevCoord = acc.traversed.at(-1)?.coord ?? unit.position;
  if (!inBounds(state, nextCoord)) {
    return {
      ...acc,
      ok: false,
      reason: `path coordinate (${nextCoord.x},${nextCoord.y}) out of bounds`,
    };
  }
  if (manhattanDistance(prevCoord, nextCoord) !== 1) {
    return { ...acc, ok: false, reason: 'path steps must be orthogonally adjacent' };
  }
  const terrainId = getTerrainAt(state, nextCoord);
  if (!terrainId) return { ...acc, ok: false, reason: 'unknown terrain tile' };
  const stepMove = getEffectiveMoveCost(config, unit.type, terrainId, state.weather);
  if (stepMove === null) {
    return { ...acc, ok: false, reason: `terrain "${terrainId}" is impassable for ${unit.type}` };
  }
  const nextMove = acc.moveCost + stepMove;
  const nextFuel = acc.fuelSpent + getStepFuelCost(stepMove, config);
  if (nextMove > maxMove) {
    return { ...acc, ok: false, reason: `path move cost ${nextMove} exceeds unit move ${maxMove}` };
  }
  if (nextFuel > unit.fuel) {
    return {
      ...acc,
      ok: false,
      reason: `path fuel cost ${nextFuel} exceeds unit fuel ${unit.fuel}`,
    };
  }

  const occupant = findOnMapUnitAt(state, nextCoord);
  if (occupant && occupant.id !== unit.id) {
    const blocked = resolveOccupiedStep(
      acc,
      nextCoord,
      idx === totalSteps - 1,
      state,
      config,
      unit,
      occupant,
      allowOccupiedEnd
    );
    if (blocked) return blocked;
  }

  return {
    ...acc,
    moveCost: nextMove,
    fuelSpent: nextFuel,
    traversed: [...acc.traversed, { coord: nextCoord, moveCost: nextMove, fuelSpent: nextFuel }],
  };
}

/**
 * Pure step-by-step path validator with hidden-unit ambush detection.
 * Rejects invalid/unaffordable/blocked paths with a descriptive reason; halts early on ambush.
 */
export function validateMovePath(
  state: TacticalGameState,
  config: TacticalGameConfig,
  unitId: string,
  path: readonly Coordinates[],
  options: MovePathValidationOptions = {}
): MovePathValidationResult {
  const unit = state.units[unitId];
  if (!unit) return { ok: false, reason: `unit "${unitId}" does not exist` };
  if (unit.isLoaded) return { ok: false, reason: `unit "${unitId}" is loaded inside a transport` };
  const spec = config.units[unit.type];
  if (!spec) return { ok: false, reason: `unknown unit archetype "${unit.type}"` };
  if (path.length === 0) return { ok: false, reason: 'move path must not be empty' };
  const first = path.at(0);
  if (!first || !coordsEqual(first, unit.position)) {
    return { ok: false, reason: 'move path must start at unit current position' };
  }
  if (path.length === 1) {
    return {
      ok: true,
      finalCoord: unit.position,
      traversedPath: [unit.position],
      moveCost: 0,
      fuelSpent: 0,
      ambushedBy: null,
    };
  }
  if (unit.fuel <= 0) {
    return { ok: false, reason: `unit "${unitId}" has 0 fuel and cannot move` };
  }

  const steps = path.slice(1);
  const initial: WalkState = {
    ok: true,
    reason: '',
    halted: false,
    moveCost: 0,
    fuelSpent: 0,
    traversed: [{ coord: unit.position, moveCost: 0, fuelSpent: 0 }],
    ambushedBy: null,
  };
  const walked = steps.reduce<WalkState>(
    (acc, coord, idx) =>
      walkPathStep(
        acc,
        coord,
        idx,
        steps.length,
        state,
        config,
        unit,
        spec.move,
        Boolean(options.allowOccupiedEnd)
      ),
    initial
  );
  if (!walked.ok) return { ok: false, reason: walked.reason };
  const traversedCoords = walked.traversed.map((entry) => entry.coord);
  return {
    ok: true,
    finalCoord: traversedCoords.at(-1) ?? unit.position,
    traversedPath: traversedCoords,
    moveCost: walked.moveCost,
    fuelSpent: walked.fuelSpent,
    ambushedBy: walked.ambushedBy,
  };
}
