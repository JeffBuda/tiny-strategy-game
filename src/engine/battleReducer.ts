import type {
  BattleState,
  CombatEvent,
  FacingDir,
  GridCoord,
  PlayableFactionKind,
  TileState,
  UnitKind,
  UnitState,
} from './battle.types';
import {
  CAPTURE_POINTS_MAX,
  CITY_INCOME,
  CO_POWER_THRESHOLD,
  TERRAIN_SPECS,
  UNIT_SPECS,
} from './battleSpecs';
import {
  computeAttackableTargets,
  computeDamagePercent,
  computeReachablePaths,
  coordKey,
  damagePercentToHp,
  getTileAt,
  getUnitAt,
  getUnitById,
  validatePathCost,
} from './battlePathing';
import { nextRandomInt } from './prng';

export interface BattleReducerResult {
  readonly battle: BattleState;
  readonly rngState: number;
}

function clearSelection(battle: BattleState): BattleState {
  return {
    ...battle,
    selectedUnitId: null,
    plannedPath: [],
    pendingMove: null,
    lockedTargetId: null,
  };
}

function updateUnit(
  units: readonly UnitState[],
  id: string,
  updater: (unit: UnitState) => UnitState
): readonly UnitState[] {
  return units.map((u) => (u.id === id ? updater(u) : u));
}

function updateTile(
  tiles: readonly TileState[],
  x: number,
  y: number,
  updater: (tile: TileState) => TileState
): readonly TileState[] {
  return tiles.map((t) => (t.x === x && t.y === y ? updater(t) : t));
}

function facingToward(from: GridCoord, to: GridCoord, fallback: FacingDir): FacingDir {
  if (to.x > from.x) return 'east';
  if (to.x < from.x) return 'west';
  return fallback;
}

function checkWinner(battle: BattleState): PlayableFactionKind | null {
  if (battle.winner !== null) return battle.winner;
  const orangeAlive = battle.units.some((u) => u.faction === 'crimson');
  const blueAlive = battle.units.some((u) => u.faction === 'cobalt');
  if (!blueAlive) return 'crimson';
  if (!orangeAlive) return 'cobalt';
  return null;
}

export function handleBattleCancel(battle: BattleState): BattleState {
  if (battle.lockedTargetId !== null) {
    return { ...battle, lockedTargetId: null, statusMessage: 'Target lock cleared.' };
  }
  if (battle.pendingMove !== null) {
    const pm = battle.pendingMove;
    const restoredUnits = updateUnit(battle.units, pm.unitId, (u) => ({
      ...u,
      x: pm.from.x,
      y: pm.from.y,
      fuel: u.fuel + pm.fuelCost,
    }));
    return {
      ...battle,
      units: restoredUnits,
      pendingMove: null,
      plannedPath: [{ x: pm.from.x, y: pm.from.y }],
      cursor: pm.from,
      statusMessage: 'Move undone. Choose a destination.',
    };
  }
  return clearSelection(battle);
}

export function handleBattleSetPath(battle: BattleState, path: readonly GridCoord[]): BattleState {
  if (battle.winner !== null || battle.pendingMove !== null) return battle;
  const selected = getUnitById(battle, battle.selectedUnitId);
  if (!selected || selected.acted) return battle;
  const cost = validatePathCost(battle, selected, path);
  if (cost === null) return battle;
  const dest = path[path.length - 1] ?? battle.cursor;
  return {
    ...battle,
    plannedPath: path,
    cursor: dest,
  };
}

export function handleBattleMove(
  battle: BattleState,
  dest: GridCoord,
  explicitPath?: readonly GridCoord[]
): BattleState {
  if (battle.winner !== null || battle.pendingMove !== null) return battle;
  const selected = getUnitById(battle, battle.selectedUnitId);
  if (!selected || selected.acted || selected.faction !== battle.activeFaction) return battle;

  const reachable = computeReachablePaths(battle, selected);
  const entry = reachable[coordKey(dest)];
  if (!entry) return battle;

  const chosenPath =
    explicitPath && validatePathCost(battle, selected, explicitPath) !== null
      ? explicitPath
      : entry.path;
  const fuelCost = validatePathCost(battle, selected, chosenPath) ?? entry.cost;
  const nextFacing = facingToward(selected, dest, selected.facing);
  const moved = dest.x !== selected.x || dest.y !== selected.y;

  const nextUnits = updateUnit(battle.units, selected.id, (u) => ({
    ...u,
    x: dest.x,
    y: dest.y,
    fuel: Math.max(0, u.fuel - fuelCost),
    facing: nextFacing,
    capturing: moved ? false : u.capturing,
  }));

  const nextBattle: BattleState = {
    ...battle,
    units: nextUnits,
    cursor: dest,
    plannedPath: chosenPath,
    pendingMove: {
      unitId: selected.id,
      from: { x: selected.x, y: selected.y },
      to: dest,
      fuelCost,
    },
    lockedTargetId: null,
    statusMessage: `${UNIT_SPECS[selected.type].label} ready: Attack, Capture, Dive, or Wait.`,
  };

  return nextBattle;
}

export function handleBattleSelectTile(battle: BattleState, coord: GridCoord): BattleState {
  if (battle.winner !== null) return { ...battle, cursor: coord };
  const tile = getTileAt(battle, coord.x, coord.y);
  if (!tile) return battle;

  const tappedUnit = getUnitAt(battle, coord.x, coord.y);
  const selected = getUnitById(battle, battle.selectedUnitId);

  // If a unit has a pending move, tapping an attackable enemy locks it; tapping locked target keeps it locked
  if (battle.pendingMove !== null && selected) {
    const moved =
      battle.pendingMove.from.x !== battle.pendingMove.to.x ||
      battle.pendingMove.from.y !== battle.pendingMove.to.y;
    const targets = computeAttackableTargets(battle, selected, selected, moved);
    if (tappedUnit && targets.some((t) => t.id === tappedUnit.id)) {
      return {
        ...battle,
        cursor: coord,
        lockedTargetId: tappedUnit.id,
        statusMessage: `Target locked: ${UNIT_SPECS[tappedUnit.type].label}. Tap Fire to engage.`,
      };
    }
    return { ...battle, cursor: coord };
  }

  // If a unit is selected (before moving), check if player tapped an enemy currently in firing range
  if (selected && tappedUnit && tappedUnit.faction !== battle.activeFaction) {
    const targetsInPlace = computeAttackableTargets(battle, selected, selected, false);
    if (targetsInPlace.some((t) => t.id === tappedUnit.id)) {
      return {
        ...battle,
        cursor: coord,
        pendingMove: {
          unitId: selected.id,
          from: { x: selected.x, y: selected.y },
          to: { x: selected.x, y: selected.y },
          fuelCost: 0,
        },
        lockedTargetId: tappedUnit.id,
        statusMessage: `Target locked: ${UNIT_SPECS[tappedUnit.type].label}. Tap Fire to engage.`,
      };
    }
  }

  // If a unit is selected and player tapped a reachable destination tile (including its own tile), stage move
  if (selected) {
    const reachable = computeReachablePaths(battle, selected);
    const key = coordKey(coord);
    if (reachable[key] !== undefined && (!tappedUnit || tappedUnit.id === selected.id)) {
      return handleBattleMove(battle, coord);
    }
  }

  // Select a ready friendly unit
  if (tappedUnit?.faction === battle.activeFaction && !tappedUnit.acted) {
    return {
      ...battle,
      cursor: coord,
      selectedUnitId: tappedUnit.id,
      plannedPath: [{ x: tappedUnit.x, y: tappedUnit.y }],
      pendingMove: null,
      lockedTargetId: null,
      statusMessage: `Selected ${UNIT_SPECS[tappedUnit.type].label} (HP ${tappedUnit.hp}). Drag or tap tile to move.`,
    };
  }

  // Otherwise inspect tile/enemy unit
  return {
    ...clearSelection(battle),
    cursor: coord,
    statusMessage: tappedUnit
      ? `${UNIT_SPECS[tappedUnit.type].label} (${tappedUnit.hp} HP) on ${TERRAIN_SPECS[tile.terrain].label}.`
      : `${TERRAIN_SPECS[tile.terrain].label} (DEF ★${TERRAIN_SPECS[tile.terrain].defense}).`,
  };
}

export function handleBattleWait(battle: BattleState): BattleState {
  const selected = getUnitById(battle, battle.selectedUnitId);
  if (!selected || selected.acted) return battle;
  const nextUnits = updateUnit(battle.units, selected.id, (u) => ({
    ...u,
    acted: true,
    repairedThisTurn: false,
  }));
  return {
    ...clearSelection(battle),
    units: nextUnits,
    statusMessage: `${UNIT_SPECS[selected.type].label} waiting.`,
  };
}

export function handleBattleCapture(battle: BattleState): BattleState {
  const selected = getUnitById(battle, battle.selectedUnitId);
  if (!selected || selected.acted || !UNIT_SPECS[selected.type].canCapture) return battle;
  const tile = getTileAt(battle, selected.x, selected.y);
  if (!tile || !TERRAIN_SPECS[tile.terrain].capturable || tile.owner === selected.faction) {
    return battle;
  }

  const remaining = Math.max(0, tile.capturePoints - selected.hp);
  const captured = remaining === 0;
  const nextTiles = updateTile(battle.tiles, tile.x, tile.y, (t) =>
    captured
      ? { ...t, owner: selected.faction, capturePoints: CAPTURE_POINTS_MAX }
      : { ...t, capturePoints: remaining }
  );
  const nextUnits = updateUnit(battle.units, selected.id, (u) => ({
    ...u,
    acted: true,
    capturing: !captured,
  }));
  const winner = captured && tile.terrain === 'hq' ? selected.faction : battle.winner;
  const curEco = battle.economies[selected.faction];
  const nextEconomies = {
    ...battle.economies,
    [selected.faction]: {
      ...curEco,
      coMeter: Math.min(CO_POWER_THRESHOLD, curEco.coMeter + (captured ? 25 : 10)),
    },
  };

  return {
    ...clearSelection(battle),
    tiles: nextTiles,
    units: nextUnits,
    economies: nextEconomies,
    winner,
    statusMessage: captured
      ? tile.terrain === 'hq'
        ? `HQ captured! ${selected.faction} wins!`
        : `Captured ${TERRAIN_SPECS[tile.terrain].label}!`
      : `Capturing ${TERRAIN_SPECS[tile.terrain].label} (${remaining}/${CAPTURE_POINTS_MAX} left).`,
  };
}

export function handleBattleToggleDive(battle: BattleState): BattleState {
  const selected = getUnitById(battle, battle.selectedUnitId);
  if (!selected || selected.acted || !UNIT_SPECS[selected.type].canDive) return battle;
  const nextSubmerged = !selected.submerged;
  const nextUnits = updateUnit(battle.units, selected.id, (u) => ({
    ...u,
    submerged: nextSubmerged,
    acted: true,
  }));
  return {
    ...clearSelection(battle),
    units: nextUnits,
    statusMessage: nextSubmerged ? 'Submarine submerged!' : 'Submarine surfaced!',
  };
}

export function handleBattleAttack(
  battle: BattleState,
  rngState: number,
  targetId?: string
): BattleReducerResult {
  const attacker = getUnitById(battle, battle.selectedUnitId);
  const resolvedTargetId = targetId ?? battle.lockedTargetId;
  const defender = getUnitById(battle, resolvedTargetId);
  if (!attacker || !defender || attacker.acted) return { battle, rngState };

  const moved =
    battle.pendingMove !== null &&
    (battle.pendingMove.from.x !== battle.pendingMove.to.x ||
      battle.pendingMove.from.y !== battle.pendingMove.to.y);
  const legalTargets = computeAttackableTargets(battle, attacker, attacker, moved);
  if (!legalTargets.some((t) => t.id === defender.id)) return { battle, rngState };

  const luck1 = nextRandomInt(rngState, 0, 9);
  const dmgPercent = computeDamagePercent(battle, attacker, defender, luck1.value);
  const dmgHp = damagePercentToHp(dmgPercent);
  const defRemaining = Math.max(0, defender.hp - dmgHp);
  const defenderSurvived = defRemaining > 0;

  const isIndirect = UNIT_SPECS[attacker.type].minRange > 1;
  const canCounter =
    !isIndirect &&
    defenderSurvived &&
    UNIT_SPECS[defender.type].minRange === 1 &&
    computeAttackableTargets(battle, defender, defender, false).some((t) => t.id === attacker.id);

  const luck2 = canCounter
    ? nextRandomInt(luck1.nextState, 0, 9)
    : { value: 0, nextState: luck1.nextState };
  const counterPercent = canCounter
    ? computeDamagePercent(battle, { ...defender, hp: defRemaining }, attacker, luck2.value)
    : 0;
  const counterHp = canCounter ? damagePercentToHp(counterPercent) : 0;
  const attRemaining = Math.max(0, attacker.hp - counterHp);
  const attackerSurvived = attRemaining > 0;

  const attSpec = UNIT_SPECS[attacker.type];
  const defSpec = UNIT_SPECS[defender.type];
  const attFacing = facingToward(attacker, defender, attacker.facing);
  const defFacing = facingToward(defender, attacker, defender.facing);

  const nextUnits = battle.units.reduce<readonly UnitState[]>((acc, u) => {
    if (u.id === attacker.id) {
      if (!attackerSurvived) return acc;
      return [
        ...acc,
        {
          ...u,
          hp: attRemaining,
          ammo: attSpec.maxAmmo > 0 ? Math.max(0, u.ammo - 1) : u.ammo,
          acted: true,
          facing: attFacing,
        },
      ];
    }
    if (u.id === defender.id) {
      if (!defenderSurvived) return acc;
      return [
        ...acc,
        {
          ...u,
          hp: defRemaining,
          ammo: canCounter && defSpec.maxAmmo > 0 ? Math.max(0, u.ammo - 1) : u.ammo,
          facing: defFacing,
        },
      ];
    }
    return [...acc, u];
  }, []);

  // Reset capture progress if a capturing unit was destroyed
  const nextTiles =
    !defenderSurvived && defender.capturing
      ? updateTile(battle.tiles, defender.x, defender.y, (t) => ({
          ...t,
          capturePoints: CAPTURE_POINTS_MAX,
        }))
      : battle.tiles;

  const attEco = battle.economies[attacker.faction];
  const defEco = battle.economies[defender.faction];
  const nextEconomies = {
    ...battle.economies,
    [attacker.faction]: {
      ...attEco,
      coMeter: Math.min(CO_POWER_THRESHOLD, attEco.coMeter + dmgHp * 4),
    },
    [defender.faction]: {
      ...defEco,
      coMeter: Math.min(CO_POWER_THRESHOLD, defEco.coMeter + dmgHp * 6),
    },
  };

  const combatEvent: CombatEvent = {
    eventId: battle.nextEventId,
    attackerId: attacker.id,
    defenderId: defender.id,
    attackerType: attacker.type,
    defenderType: defender.type,
    attackerFaction: attacker.faction,
    defenderFaction: defender.faction,
    attackerPos: { x: attacker.x, y: attacker.y },
    defenderPos: { x: defender.x, y: defender.y },
    isIndirect,
    damageHp: dmgHp,
    damagePercent: dmgPercent,
    defenderSurvived,
    counterDamageHp: counterHp,
    counterDamagePercent: counterPercent,
    attackerSurvived,
  };

  const updated: BattleState = {
    ...clearSelection(battle),
    tiles: nextTiles,
    units: nextUnits,
    economies: nextEconomies,
    nextEventId: battle.nextEventId + 1,
    lastCombatEvent: combatEvent,
    cursor: { x: defender.x, y: defender.y },
    statusMessage: defenderSurvived
      ? `${attSpec.label} dealt -${dmgHp} HP (${dmgPercent}%)${counterHp > 0 ? `, counter -${counterHp} HP` : ''}.`
      : `${attSpec.label} destroyed ${defSpec.label}!`,
  };

  const winner = checkWinner(updated);
  return {
    battle: winner
      ? { ...updated, winner, statusMessage: `${winner} achieves total victory!` }
      : updated,
    rngState: luck2.nextState,
  };
}

export function handleBattleActivateCoPower(battle: BattleState): BattleState {
  if (battle.winner !== null) return battle;
  const eco = battle.economies[battle.activeFaction];
  if (eco.coMeter < CO_POWER_THRESHOLD || eco.coPowerActive) return battle;
  return {
    ...battle,
    economies: {
      ...battle.economies,
      [battle.activeFaction]: {
        ...eco,
        coMeter: 0,
        coPowerActive: true,
      },
    },
    statusMessage: `${battle.activeFaction} FIRED UP! CO Power active (+25% ATK / +10% DEF)!`,
  };
}

export function handleBattleEndTurn(battle: BattleState): BattleState {
  if (battle.winner !== null) return battle;
  const nextFaction: PlayableFactionKind =
    battle.activeFaction === 'crimson' ? 'cobalt' : 'crimson';
  const nextDay = nextFaction === 'crimson' ? battle.day + 1 : battle.day;

  const ownedProps = battle.tiles.filter(
    (t) => TERRAIN_SPECS[t.terrain].capturable && t.owner === nextFaction
  ).length;

  const prevEco = battle.economies[nextFaction];
  const nextEconomies = {
    ...battle.economies,
    [battle.activeFaction]: {
      ...battle.economies[battle.activeFaction],
      coPowerActive: false,
    },
    [nextFaction]: {
      ...prevEco,
      funds: prevEco.funds + ownedProps * CITY_INCOME,
      coPowerActive: false,
    },
  };

  const nextUnits = battle.units.reduce<readonly UnitState[]>((acc, u) => {
    if (u.faction !== nextFaction) {
      return [...acc, { ...u, repairedThisTurn: false }];
    }
    const spec = UNIT_SPECS[u.type];
    const tile = getTileAt(battle, u.x, u.y);
    const onFriendlyProperty =
      tile !== undefined && TERRAIN_SPECS[tile.terrain].capturable && tile.owner === nextFaction;
    const fuelBurn = spec.dailyFuelBurn + (u.submerged ? 4 : 0);
    const nextFuel = onFriendlyProperty ? spec.maxFuel : Math.max(0, u.fuel - fuelBurn);
    const canRepair = onFriendlyProperty && u.hp < 10;
    const nextHp = canRepair ? Math.min(10, u.hp + 2) : u.hp;
    const nextAmmo = onFriendlyProperty ? spec.maxAmmo : u.ammo;
    return [
      ...acc,
      {
        ...u,
        hp: nextHp,
        fuel: nextFuel,
        ammo: nextAmmo,
        acted: false,
        repairedThisTurn: canRepair,
      },
    ];
  }, []);

  const firstUnit = nextUnits.find((u) => u.faction === nextFaction);
  return {
    ...clearSelection(battle),
    day: nextDay,
    activeFaction: nextFaction,
    units: nextUnits,
    economies: nextEconomies,
    cursor: firstUnit ? { x: firstUnit.x, y: firstUnit.y } : battle.cursor,
    statusMessage: `Day ${nextDay} — ${nextFaction === 'crimson' ? 'Crimson' : 'Cobalt'} turn (+${ownedProps * CITY_INCOME}G).`,
  };
}

/** Deterministic debug helpers for tactical console commands. */
export function handleBattleDebugFiredUp(
  battle: BattleState,
  faction: PlayableFactionKind,
  active: boolean
): BattleState {
  const eco = battle.economies[faction];
  return {
    ...battle,
    economies: {
      ...battle.economies,
      [faction]: {
        ...eco,
        coMeter: active ? CO_POWER_THRESHOLD : eco.coMeter,
        coPowerActive: active,
      },
    },
    statusMessage: `Debug: ${faction} Fired Up ${active ? 'ON' : 'OFF'}.`,
  };
}

export function handleBattleDebugSetHp(
  battle: BattleState,
  unitId: string,
  hp: number
): BattleState {
  const clamped = Math.max(1, Math.min(10, Math.trunc(hp)));
  return {
    ...battle,
    units: updateUnit(battle.units, unitId, (u) => ({ ...u, hp: clamped })),
    statusMessage: `Debug: set ${unitId} HP to ${clamped}.`,
  };
}

export function handleBattleDebugSpawn(
  battle: BattleState,
  type: UnitKind,
  faction: PlayableFactionKind,
  x: number,
  y: number
): BattleState {
  if (!getTileAt(battle, x, y) || getUnitAt(battle, x, y)) return battle;
  const spec = UNIT_SPECS[type];
  const spawned: UnitState = {
    id: `dbg-${type}-${battle.nextUnitSeq}`,
    type,
    faction,
    x,
    y,
    hp: 10,
    fuel: spec.maxFuel,
    ammo: spec.maxAmmo,
    acted: false,
    facing: faction === 'crimson' || faction === 'amber' ? 'east' : 'west',
    submerged: false,
    capturing: false,
    repairedThisTurn: false,
  };
  return {
    ...battle,
    units: [...battle.units, spawned],
    nextUnitSeq: battle.nextUnitSeq + 1,
    cursor: { x, y },
    statusMessage: `Debug: spawned ${faction} ${spec.label} at (${x},${y}).`,
  };
}
