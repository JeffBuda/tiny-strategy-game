import { useMemo } from 'react';
import type {
  BattleState,
  DamageForecast,
  GridCoord,
  TileState,
  UnitState,
} from '@/engine/battle.types';
import {
  computeAttackableTargets,
  computeAttackRangeCoords,
  computeReachableCoords,
  coordKey,
  forecastCombat,
  getTileAt,
  getUnitAt,
  getUnitById,
  manhattan,
  validatePathCost,
} from '@/engine/battlePathing';
import {
  CO_POWER_THRESHOLD,
  TERRAIN_SPECS,
  UNIT_SPECS,
  type TerrainSpec,
  type UnitSpec,
} from '@/engine/battleSpecs';

export interface BattleDerivedView {
  readonly selectedUnit: UnitState | null;
  readonly cursorTile: TileState | null;
  readonly cursorTerrain: TerrainSpec | null;
  readonly inspectedUnit: UnitState | null;
  readonly inspectedUnitSpec: UnitSpec | null;
  readonly reachableCoords: readonly GridCoord[];
  readonly attackRangeCoords: readonly GridCoord[];
  readonly attackableTargets: readonly UnitState[];
  readonly lockedForecast: DamageForecast | null;
  readonly canFire: boolean;
  readonly canCapture: boolean;
  readonly canDive: boolean;
  readonly canWait: boolean;
  readonly canCancel: boolean;
  readonly canActivateCoPower: boolean;
  readonly coMeterPercent: number;
  readonly extendDragPath: (
    currentPath: readonly GridCoord[],
    nextCoord: GridCoord
  ) => readonly GridCoord[] | null;
}

function didUnitMove(battle: BattleState): boolean {
  const pm = battle.pendingMove;
  return pm !== null && (pm.from.x !== pm.to.x || pm.from.y !== pm.to.y);
}

function canSelectedCapture(battle: BattleState, selectedUnit: UnitState | null): boolean {
  if (!selectedUnit || selectedUnit.acted || !UNIT_SPECS[selectedUnit.type].canCapture) {
    return false;
  }
  const tile = getTileAt(battle, selectedUnit.x, selectedUnit.y);
  return (
    tile !== undefined &&
    TERRAIN_SPECS[tile.terrain].capturable &&
    tile.owner !== selectedUnit.faction
  );
}

function extendDragPathForUnit(
  battle: BattleState,
  selectedUnit: UnitState | null,
  currentPath: readonly GridCoord[],
  nextCoord: GridCoord
): readonly GridCoord[] | null {
  if (!selectedUnit || selectedUnit.acted || battle.pendingMove !== null) return null;
  const basePath =
    currentPath.length > 0 ? currentPath : [{ x: selectedUnit.x, y: selectedUnit.y }];
  const existingIdx = basePath.findIndex((c) => coordKey(c) === coordKey(nextCoord));
  if (existingIdx >= 0) return basePath.slice(0, existingIdx + 1);
  const last = basePath.at(-1);
  if (!last || manhattan(last, nextCoord) !== 1) return null;
  const candidate = [...basePath, nextCoord];
  return validatePathCost(battle, selectedUnit, candidate) !== null ? candidate : null;
}

interface RangesAndForecast {
  readonly reachableCoords: readonly GridCoord[];
  readonly attackableTargets: readonly UnitState[];
  readonly attackRangeCoords: readonly GridCoord[];
  readonly lockedForecast: DamageForecast | null;
}

function computeRangesAndForecast(
  battle: BattleState,
  activeSel: UnitState | null
): RangesAndForecast {
  if (!activeSel) {
    return {
      reachableCoords: [],
      attackableTargets: [],
      attackRangeCoords: [],
      lockedForecast: null,
    };
  }
  const hasMoved = didUnitMove(battle);
  const reachableCoords =
    battle.pendingMove === null ? computeReachableCoords(battle, activeSel) : [];
  const attackableTargets = computeAttackableTargets(battle, activeSel, activeSel, hasMoved);
  const attackRangeCoords =
    !hasMoved || UNIT_SPECS[activeSel.type].canMoveAndFire
      ? computeAttackRangeCoords(battle, activeSel, activeSel)
      : [];
  const lockedTarget = getUnitById(battle, battle.lockedTargetId) ?? null;
  const lockedForecast =
    lockedTarget && attackableTargets.some((t) => t.id === lockedTarget.id)
      ? forecastCombat(battle, activeSel, lockedTarget)
      : null;
  return { reachableCoords, attackableTargets, attackRangeCoords, lockedForecast };
}

function deriveTacticalState(battle: BattleState): BattleDerivedView {
  const selectedUnit = getUnitById(battle, battle.selectedUnitId) ?? null;
  const cursorTile = getTileAt(battle, battle.cursor.x, battle.cursor.y) ?? null;
  const cursorTerrain = cursorTile ? TERRAIN_SPECS[cursorTile.terrain] : null;
  const inspectedUnit = getUnitAt(battle, battle.cursor.x, battle.cursor.y) ?? selectedUnit;
  const inspectedUnitSpec = inspectedUnit ? UNIT_SPECS[inspectedUnit.type] : null;

  const activeSel = selectedUnit && !selectedUnit.acted ? selectedUnit : null;
  const { reachableCoords, attackableTargets, attackRangeCoords, lockedForecast } =
    computeRangesAndForecast(battle, activeSel);

  const eco = battle.economies[battle.activeFaction];
  const coMeterPercent = Math.min(100, Math.round((eco.coMeter / CO_POWER_THRESHOLD) * 100));

  return {
    selectedUnit,
    cursorTile,
    cursorTerrain,
    inspectedUnit,
    inspectedUnitSpec,
    reachableCoords,
    attackRangeCoords,
    attackableTargets,
    lockedForecast,
    canFire: lockedForecast !== null,
    canCapture: canSelectedCapture(battle, selectedUnit),
    canDive: activeSel !== null && UNIT_SPECS[activeSel.type].canDive,
    canWait: activeSel !== null,
    canCancel: selectedUnit !== null || battle.pendingMove !== null,
    canActivateCoPower:
      battle.winner === null && eco.coMeter >= CO_POWER_THRESHOLD && !eco.coPowerActive,
    coMeterPercent,
    extendDragPath: (path, next) => extendDragPathForUnit(battle, selectedUnit, path, next),
  };
}

export function useBattleDerived(battle: BattleState): BattleDerivedView {
  return useMemo(() => deriveTacticalState(battle), [battle]);
}
