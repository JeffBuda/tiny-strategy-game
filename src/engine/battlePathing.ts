import type { BattleState, DamageForecast, GridCoord, TileState, UnitState } from './battle.types';
import {
  BASE_DAMAGE,
  CO_POWER_ATTACK_BONUS,
  CO_POWER_DEFENSE_BONUS,
  TERRAIN_SPECS,
  UNIT_SPECS,
} from './battleSpecs';

export function coordKey(c: GridCoord): string {
  return `${c.x},${c.y}`;
}

export function manhattan(a: GridCoord, b: GridCoord): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function getTileAt(state: BattleState, x: number, y: number): TileState | undefined {
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) return undefined;
  return state.tiles[y * state.width + x];
}

export function getUnitAt(state: BattleState, x: number, y: number): UnitState | undefined {
  return state.units.find((u) => u.x === x && u.y === y);
}

export function getUnitById(state: BattleState, id: string | null): UnitState | undefined {
  if (id === null) return undefined;
  return state.units.find((u) => u.id === id);
}

const CARDINAL_DIRS: readonly GridCoord[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

interface SearchNode {
  readonly coord: GridCoord;
  readonly cost: number;
  readonly path: readonly GridCoord[];
}

interface ReachableEntry {
  readonly cost: number;
  readonly path: readonly GridCoord[];
}

function stepCostForUnit(state: BattleState, unit: UnitState, x: number, y: number): number | null {
  const tile = getTileAt(state, x, y);
  if (!tile) return null;
  const spec = UNIT_SPECS[unit.type];
  const terrainCost = TERRAIN_SPECS[tile.terrain].moveCost[spec.moveClass];
  if (terrainCost === null) return null;
  // Ships other than lander cannot enter shoals unless lander
  if (spec.moveClass === 'ship' && tile.terrain === 'shoal' && unit.type !== 'lander') {
    return null;
  }
  const occupant = getUnitAt(state, x, y);
  if (occupant && occupant.faction !== unit.faction) return null;
  return terrainCost;
}

function expandSearch(
  state: BattleState,
  unit: UnitState,
  maxBudget: number,
  frontier: readonly SearchNode[],
  best: Readonly<Record<string, ReachableEntry | undefined>>
): Readonly<Record<string, ReachableEntry | undefined>> {
  const current = frontier.at(0);
  if (!current) return best;
  const rest = frontier.slice(1);

  const nextStep = CARDINAL_DIRS.reduce<{
    readonly frontier: readonly SearchNode[];
    readonly best: Readonly<Record<string, ReachableEntry | undefined>>;
  }>(
    (acc, dir) => {
      const nx = current.coord.x + dir.x;
      const ny = current.coord.y + dir.y;
      const stepCost = stepCostForUnit(state, unit, nx, ny);
      if (stepCost === null) return acc;
      const nextCost = current.cost + stepCost;
      if (nextCost > maxBudget) return acc;
      const key = `${nx},${ny}`;
      const prev = acc.best[key];
      if (prev !== undefined && prev.cost <= nextCost) return acc;
      const nextCoord: GridCoord = { x: nx, y: ny };
      const nextPath = [...current.path, nextCoord];
      return {
        frontier: [...acc.frontier, { coord: nextCoord, cost: nextCost, path: nextPath }],
        best: { ...acc.best, [key]: { cost: nextCost, path: nextPath } },
      };
    },
    { frontier: rest, best }
  );

  return expandSearch(state, unit, maxBudget, nextStep.frontier, nextStep.best);
}

/** Pure functional Dijkstra returning reachable destination tiles and their shortest paths. */
export function computeReachablePaths(
  state: BattleState,
  unit: UnitState
): Readonly<Record<string, ReachableEntry | undefined>> {
  const budget = Math.min(UNIT_SPECS[unit.type].moveRange, unit.fuel);
  const start: GridCoord = { x: unit.x, y: unit.y };
  const initialBest: Readonly<Record<string, ReachableEntry | undefined>> = {
    [coordKey(start)]: { cost: 0, path: [start] },
  };
  const all = expandSearch(
    state,
    unit,
    budget,
    [{ coord: start, cost: 0, path: [start] }],
    initialBest
  );

  // Filter out tiles occupied by another friendly unit (can pass through, cannot end on)
  return Object.entries(all).reduce<Readonly<Record<string, ReachableEntry | undefined>>>(
    (acc, [key, entry]) => {
      const end = entry?.path.at(-1);
      if (!entry || !end) return acc;
      const occupant = getUnitAt(state, end.x, end.y);
      if (occupant && occupant.id !== unit.id) return acc;
      return { ...acc, [key]: entry };
    },
    {}
  );
}

export function computeReachableCoords(state: BattleState, unit: UnitState): readonly GridCoord[] {
  const paths = computeReachablePaths(state, unit);
  return Object.values(paths).reduce<readonly GridCoord[]>((acc, entry) => {
    const dest = entry?.path.at(-1);
    return dest ? [...acc, dest] : acc;
  }, []);
}

/** Validate whether a custom touch-dragged path is contiguous and within move/fuel budget. */
export function validatePathCost(
  state: BattleState,
  unit: UnitState,
  path: readonly GridCoord[]
): number | null {
  const first = path.at(0);
  if (first?.x !== unit.x || first.y !== unit.y) return null;
  const budget = Math.min(UNIT_SPECS[unit.type].moveRange, unit.fuel);

  const result = path.slice(1).reduce<{ readonly cost: number | null; readonly prev: GridCoord }>(
    (acc, step) => {
      if (acc.cost === null) return acc;
      if (manhattan(acc.prev, step) !== 1) return { cost: null, prev: step };
      const stepCost = stepCostForUnit(state, unit, step.x, step.y);
      if (stepCost === null) return { cost: null, prev: step };
      const total = acc.cost + stepCost;
      return total <= budget ? { cost: total, prev: step } : { cost: null, prev: step };
    },
    { cost: 0, prev: first }
  );
  const dest = path.at(-1);
  if (result.cost === null || !dest) return null;
  const occupant = getUnitAt(state, dest.x, dest.y);
  if (occupant && occupant.id !== unit.id) return null;
  return result.cost;
}

export function canUnitAttackTarget(attacker: UnitState, defender: UnitState): boolean {
  if (attacker.faction === defender.faction) return false;
  const spec = UNIT_SPECS[attacker.type];
  if (spec.maxRange === 0) return false;
  if (spec.maxAmmo > 0 && attacker.ammo <= 0) return false;
  // Submerged submarines can only be hit by other submarines
  if (defender.submerged && attacker.type !== 'submarine') return false;
  return BASE_DAMAGE[attacker.type][defender.type] > 0;
}

/** Tiles within firing range from `origin` (for attack overlay and target validation). */
export function computeAttackRangeCoords(
  state: BattleState,
  unit: UnitState,
  origin: GridCoord = { x: unit.x, y: unit.y }
): readonly GridCoord[] {
  const spec = UNIT_SPECS[unit.type];
  if (spec.maxRange === 0 || (spec.maxAmmo > 0 && unit.ammo <= 0)) return [];
  return state.tiles.reduce<readonly GridCoord[]>((acc, tile) => {
    const dist = manhattan(origin, tile);
    if (dist >= spec.minRange && dist <= spec.maxRange) {
      return [...acc, { x: tile.x, y: tile.y }];
    }
    return acc;
  }, []);
}

/** Enemy units attackable from `origin` (respecting indirect units not firing after moving). */
export function computeAttackableTargets(
  state: BattleState,
  unit: UnitState,
  origin: GridCoord = { x: unit.x, y: unit.y },
  hasMoved = false
): readonly UnitState[] {
  const spec = UNIT_SPECS[unit.type];
  if (hasMoved && !spec.canMoveAndFire) return [];
  return state.units.filter((target) => {
    if (!canUnitAttackTarget(unit, target)) return false;
    const dist = manhattan(origin, target);
    return dist >= spec.minRange && dist <= spec.maxRange;
  });
}

export function computeDamagePercent(
  state: BattleState,
  attacker: UnitState,
  defender: UnitState,
  luckBonus = 0
): number {
  const base = BASE_DAMAGE[attacker.type][defender.type];
  if (base <= 0) return 0;
  const attackerCo = state.economies[attacker.faction].coPowerActive ? CO_POWER_ATTACK_BONUS : 1;
  const defenderCo = state.economies[defender.faction].coPowerActive ? CO_POWER_DEFENSE_BONUS : 1;
  const defTile = getTileAt(state, defender.x, defender.y);
  // Air units do not benefit from terrain defense stars
  const defStars =
    UNIT_SPECS[defender.type].domain === 'air' || !defTile
      ? 0
      : TERRAIN_SPECS[defTile.terrain].defense;
  const attackFactor = (base * attackerCo + luckBonus) * (attacker.hp / 10);
  const defenseMultiplier = (200 - (100 * defenderCo + defStars * 10 * defender.hp)) / 100;
  const clampedDefense = Math.max(0.25, Math.min(1.1, defenseMultiplier));
  return Math.max(0, Math.min(100, Math.round(attackFactor * clampedDefense)));
}

export function damagePercentToHp(percent: number): number {
  if (percent <= 0) return 0;
  return Math.max(1, Math.min(10, Math.round(percent / 10)));
}

export function forecastCombat(
  state: BattleState,
  attacker: UnitState,
  defender: UnitState
): DamageForecast {
  const spec = UNIT_SPECS[attacker.type];
  const isIndirect = spec.minRange > 1;
  const damagePercent = computeDamagePercent(state, attacker, defender, 0);
  const damageHp = damagePercentToHp(damagePercent);
  const defenderRemaining = Math.max(0, defender.hp - damageHp);

  const canCounter =
    !isIndirect &&
    defenderRemaining > 0 &&
    UNIT_SPECS[defender.type].minRange === 1 &&
    canUnitAttackTarget(defender, attacker);

  const counterPercent = canCounter
    ? computeDamagePercent(state, { ...defender, hp: defenderRemaining }, attacker, 0)
    : 0;
  const counterHp = canCounter ? damagePercentToHp(counterPercent) : 0;

  return {
    attackerId: attacker.id,
    defenderId: defender.id,
    damagePercent,
    damageHp,
    counterPercent,
    counterHp,
    isIndirect,
  };
}
