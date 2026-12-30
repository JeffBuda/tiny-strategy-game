import { describe, expect, it } from 'vitest';
import type { BattleUnit, GridCoord } from '@/engine/battle.types';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import type { GameState } from '@/engine/gameStateMachine.types';
import { getTacticalConfig } from '@/engine/tacticsCatalog';
import { computeBattleStateHash, exportBattleReplayJson } from '@/engine/tacticsSession';
import {
  asTacticalState,
  canUnitCaptureAtPosition,
  canUnitFireSiloAtPosition,
  coordsEqual,
  findOnMapUnitAtCoord,
  findPropertyAtCoord,
  findUnitReachableTiles,
  findValidUnloadCoords,
  getOnMapUnits,
  getProducibleUnitsForProperty,
  isReadyActiveUnit,
} from '@/engine/tacticsSessionHelpers';
import {
  canLoadCargo,
  deserializeReplay,
  findShortestPath,
  manhattanDistance,
  previewCombat,
  replay,
  type TacticalGameConfig,
  type TacticalGameState,
  type TacticalProperty,
} from '@/engine/tactics/index';

const reduce = createGameReducer();
const CONFIG = getTacticalConfig();

interface SolverMetrics {
  readonly turnsPlayed: number;
  readonly humanMoves: number;
  readonly maxMovesInSingleTurn: number;
  readonly autoCommittedSwitches: number;
  readonly humanAttacks: number;
  readonly humanCaptures: number;
  readonly humanProductions: number;
  readonly siloLaunches: number;
  readonly everReadyUnitIds: ReadonlySet<string>;
  readonly utilizedUnitIds: ReadonlySet<string>;
}

interface SolverStep {
  readonly state: GameState;
  readonly metrics: SolverMetrics;
}

function addId(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  return set.has(id) ? set : new Set([...set, id]);
}

function markUtilized(metrics: SolverMetrics, unitId: string): SolverMetrics {
  return { ...metrics, utilizedUnitIds: addId(metrics.utilizedUnitIds, unitId) };
}

function recordReadyHumanUnits(state: GameState, metrics: SolverMetrics): SolverMetrics {
  const nextReady = getOnMapUnits(state.battle.tactical).reduce<ReadonlySet<string>>(
    (acc, unit) => (isReadyActiveUnit(state.battle.tactical, unit) ? addId(acc, unit.id) : acc),
    metrics.everReadyUnitIds
  );
  return { ...metrics, everReadyUnitIds: nextReady };
}

function selectReadyUnit(state: GameState, unitId: string, metrics: SolverMetrics): SolverStep {
  const unit = state.battle.tactical.units[unitId];
  if (!unit || !isReadyActiveUnit(state.battle.tactical, unit)) return { state, metrics };
  const hadOtherPending =
    state.battle.tactical.pendingAction !== null &&
    state.battle.tactical.pendingAction.unitId !== unitId;
  const next = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: unit.position });
  expect(next.battle.tactical.pendingAction).toBeNull();
  expect(next.battle.selectedUnitId).toBe(unitId);

  const switched = hadOtherPending && next.battle.selectedUnitId === unitId;
  return {
    state: next,
    metrics: switched
      ? { ...metrics, autoCommittedSwitches: metrics.autoCommittedSwitches + 1 }
      : metrics,
  };
}

function moveSelectedUnitTo(
  state: GameState,
  unitId: string,
  dest: GridCoord,
  metrics: SolverMetrics
): SolverStep {
  const unit = state.battle.tactical.units[unitId];
  if (!unit || coordsEqual(unit.position, dest)) return { state, metrics };
  const next = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: dest });
  const movedUnit = next.battle.tactical.units[unitId];
  const didMove = movedUnit !== undefined && coordsEqual(movedUnit.position, dest);
  return {
    state: next,
    metrics: didMove
      ? markUtilized({ ...metrics, humanMoves: metrics.humanMoves + 1 }, unitId)
      : metrics,
  };
}

function executeAttackAt(
  state: GameState,
  attackerId: string,
  defenderId: string,
  metrics: SolverMetrics
): SolverStep {
  const defender = state.battle.tactical.units[defenderId];
  if (!defender) return { state, metrics };
  let next = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: defender.position });
  if (next.battle.tactical.units[attackerId]?.hasActed !== true) {
    next = reduce(next, { type: 'BATTLE_SELECT_TILE', payload: defender.position });
  }
  if (next.battle.tactical.units[attackerId]?.hasActed !== true) {
    next = reduce(next, { type: 'BATTLE_ATTACK', payload: { targetId: defenderId } });
  }
  return {
    state: next,
    metrics: markUtilized({ ...metrics, humanAttacks: metrics.humanAttacks + 1 }, attackerId),
  };
}

function findBestSiloTarget(state: GameState, config: TacticalGameConfig): GridCoord {
  const enemies = getOnMapUnits(state.battle.tactical).filter((u) => u.owner !== 'p1');
  let bestCoord: GridCoord = enemies.at(0)?.position ?? { x: 8, y: 3 };
  let bestValue = -1;
  for (let y = 0; y < state.battle.tactical.map.height; y += 1) {
    for (let x = 0; x < state.battle.tactical.map.width; x += 1) {
      const value = enemies.reduce((sum, e) => {
        if (manhattanDistance({ x, y }, e.position) > 2) return sum;
        const cost = config.units[e.type]?.cost ?? 5000;
        const dmgRatio = Math.min(e.hp - 10, 30) / 100;
        return sum + Math.max(0, dmgRatio) * cost;
      }, 0);
      if (value > bestValue) {
        bestValue = value;
        bestCoord = { x, y };
      }
    }
  }
  return bestCoord;
}

function getOwnHqCoord(state: GameState, config: TacticalGameConfig): GridCoord {
  const hq = Object.values(state.battle.tactical.properties).find(
    (p): p is TacticalProperty => p?.owner === 'p1' && Boolean(config.terrain[p.type]?.isHQ)
  );
  return hq?.position ?? { x: 0, y: 4 };
}

function getEnemyHqCoord(state: GameState, config: TacticalGameConfig): GridCoord {
  const hq = Object.values(state.battle.tactical.properties).find(
    (p): p is TacticalProperty =>
      p !== undefined && p.owner !== 'p1' && Boolean(config.terrain[p.type]?.isHQ)
  );
  return hq?.position ?? { x: state.battle.tactical.map.width - 1, y: 4 };
}

function resolveNavigationGoal(
  unit: BattleUnit,
  goal: GridCoord,
  config: TacticalGameConfig
): GridCoord {
  const domain = config.units[unit.type]?.domain;
  if (domain !== 'ground') return goal;
  // On Island Strait, columns 4..7 are sea except for the north (y=2) and south (y=6) bridges.
  if (unit.position.x <= 4 && goal.x >= 7) {
    const bridgeY = Math.abs(unit.position.y - 2) <= Math.abs(unit.position.y - 6) ? 2 : 6;
    if (unit.position.y !== bridgeY) return { x: 4, y: bridgeY };
    return { x: 7, y: bridgeY };
  }
  if (unit.position.x >= 7 && goal.x <= 4) {
    const bridgeY = Math.abs(unit.position.y - 2) <= Math.abs(unit.position.y - 6) ? 2 : 6;
    if (unit.position.y !== bridgeY) return { x: 7, y: bridgeY };
    return { x: 4, y: bridgeY };
  }
  return goal;
}

function pickClosestTile(
  tiles: readonly GridCoord[],
  unit: BattleUnit,
  goal: GridCoord,
  state: GameState,
  config: TacticalGameConfig,
  requireMove: boolean,
  avoidCoord: GridCoord | null = null
): GridCoord | null {
  const navGoal = resolveNavigationGoal(unit, goal, config);
  const filtered = avoidCoord ? tiles.filter((c) => !coordsEqual(c, avoidCoord)) : tiles;
  const candidates = requireMove
    ? filtered.filter((c) => !coordsEqual(c, unit.position))
    : filtered;
  let best: GridCoord | null = null;
  let bestScore = -Infinity;
  for (const tile of candidates) {
    const terrainId = state.battle.tactical.map.tiles[tile.y]?.[tile.x] ?? 'plain';
    const stars = config.terrain[terrainId]?.defenseStars ?? 0;
    const score = -manhattanDistance(tile, navGoal) * 10 + stars * 1.5;
    if (score > bestScore) {
      bestScore = score;
      best = tile;
    }
  }
  return best;
}

interface AttackCandidate {
  readonly from: GridCoord;
  readonly defenderId: string;
  readonly score: number;
}

function findBestAttackForUnit(
  state: GameState,
  unit: BattleUnit,
  reachable: readonly GridCoord[],
  config: TacticalGameConfig
): AttackCandidate | null {
  const spec = config.units[unit.type];
  if (!spec?.range) return null;
  const enemies = getOnMapUnits(state.battle.tactical).filter((u) => u.owner !== 'p1');
  if (enemies.length === 0) return null;

  const baseTac = asTacticalState(state.battle.tactical);
  const ownHq = getOwnHqCoord(state, config);
  const attackTiles = spec.canMoveAndFire ? reachable : [unit.position];
  const [minR, maxR] = spec.range;

  let best: AttackCandidate | null = null;
  for (const tile of attackTiles) {
    const simState: TacticalGameState = coordsEqual(tile, unit.position)
      ? baseTac
      : {
          ...baseTac,
          units: { ...baseTac.units, [unit.id]: { ...unit, position: tile } },
        };
    for (const enemy of enemies) {
      const dist = manhattanDistance(tile, enemy.position);
      if (dist < minR || dist > maxR) continue;
      const preview = previewCombat(simState, config, unit.id, enemy.id);
      if (!preview.canAttack || preview.expectedAttackerDamage <= 0) continue;
      const enemyCost = config.units[enemy.type]?.cost ?? 5000;
      const myCost = config.units[unit.type]?.cost ?? 5000;
      const dmgValue = (Math.min(enemy.hp, preview.expectedAttackerDamage) / 100) * enemyCost;
      const counterValue = preview.willCounter
        ? (Math.min(unit.hp, preview.expectedCounterDamage) / 100) * myCost * 0.85
        : 0;
      const killBonus = preview.expectedAttackerDamage >= enemy.hp ? enemyCost * 0.45 + 1500 : 0;
      const hqThreatBonus = manhattanDistance(enemy.position, ownHq) <= 6 ? 5000 : 0;
      const capturerBonus =
        config.units[enemy.type]?.canCapture && manhattanDistance(enemy.position, ownHq) <= 7
          ? 3500
          : 0;
      const enemyHqBonus =
        findPropertyAtCoord(state.battle.tactical, enemy.position)?.type === 'hq' ? 5000 : 0;
      const score =
        dmgValue * 1.25 +
        killBonus +
        hqThreatBonus +
        capturerBonus +
        enemyHqBonus -
        counterValue * 0.65;
      if (!best || score > best.score) {
        best = { from: tile, defenderId: enemy.id, score };
      }
    }
  }
  return best;
}

function solveCapturerUnit(
  state: GameState,
  unit: BattleUnit,
  reachable: readonly GridCoord[],
  metrics: SolverMetrics,
  config: TacticalGameConfig
): SolverStep {
  const hqCoord = getEnemyHqCoord(state, config);

  // 1. Capture enemy HQ immediately if reachable
  if (reachable.some((c) => coordsEqual(c, hqCoord))) {
    const moved = moveSelectedUnitTo(state, unit.id, hqCoord, metrics);
    if (canUnitCaptureAtPosition(moved.state.battle.tactical, unit.id, config)) {
      return {
        state: reduce(moved.state, { type: 'BATTLE_CAPTURE' }),
        metrics: markUtilized(
          { ...moved.metrics, humanCaptures: moved.metrics.humanCaptures + 1 },
          unit.id
        ),
      };
    }
  }

  // 2. Launch an unspent missile silo if reachable
  const siloTile = reachable.find((c) => {
    const prop = findPropertyAtCoord(state.battle.tactical, c);
    return prop?.type === 'silo' && !prop.siloSpent;
  });
  if (siloTile) {
    const moved = moveSelectedUnitTo(state, unit.id, siloTile, metrics);
    if (canUnitFireSiloAtPosition(moved.state.battle.tactical, unit.id, config)) {
      const target = findBestSiloTarget(moved.state, config);
      const started = reduce(moved.state, { type: 'BATTLE_START_SILO' });
      const aimed = reduce(started, { type: 'BATTLE_SELECT_TILE', payload: target });
      return {
        state: reduce(aimed, { type: 'BATTLE_CONFIRM_SILO' }),
        metrics: markUtilized(
          { ...moved.metrics, siloLaunches: moved.metrics.siloLaunches + 1 },
          unit.id
        ),
      };
    }
  }

  // 3. Capture any reachable unowned property (prioritizing HQ / production facilities)
  const capturableTile = reachable.find((c) => {
    const prop = findPropertyAtCoord(state.battle.tactical, c);
    return prop !== null && prop.owner !== 'p1' && Boolean(config.terrain[prop.type]?.capturable);
  });
  if (capturableTile) {
    const moved = moveSelectedUnitTo(state, unit.id, capturableTile, metrics);
    if (canUnitCaptureAtPosition(moved.state.battle.tactical, unit.id, config)) {
      return {
        state: reduce(moved.state, { type: 'BATTLE_CAPTURE' }),
        metrics: markUtilized(
          { ...moved.metrics, humanCaptures: moved.metrics.humanCaptures + 1 },
          unit.id
        ),
      };
    }
  }

  // 4. Board an empty reachable air transport when far from enemy HQ to airlift across the strait
  if (manhattanDistance(unit.position, hqCoord) > 5) {
    const tac = asTacticalState(state.battle.tactical);
    const carrier = getOnMapUnits(state.battle.tactical).find(
      (u) =>
        u.owner === 'p1' &&
        u.type === 'heavy_tiltrotor' &&
        u.loadedUnitIds.length === 0 &&
        canLoadCargo(tac, u.id, unit.id, config).ok &&
        findShortestPath(tac, config, unit.id, u.position, true) !== null
    );
    if (carrier) {
      const loaded = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: carrier.position });
      if (loaded.battle.tactical.units[unit.id]?.isLoaded) {
        return {
          state: loaded,
          metrics: markUtilized({ ...metrics, humanMoves: metrics.humanMoves + 1 }, unit.id),
        };
      }
    }
  }

  // 5. Advance toward nearest unowned neutral city first for economy, then enemy HQ
  const unownedCity = Object.values(state.battle.tactical.properties)
    .filter(
      (p): p is TacticalProperty =>
        p?.owner === null &&
        Boolean(config.terrain[p.type]?.capturable) &&
        findOnMapUnitAtCoord(state.battle.tactical, p.position) === null
    )
    .sort(
      (a, b) =>
        manhattanDistance(unit.position, a.position) - manhattanDistance(unit.position, b.position)
    )
    .at(0);
  const goal =
    unownedCity && manhattanDistance(unit.position, unownedCity.position) <= 5
      ? unownedCity.position
      : hqCoord;
  const dest = pickClosestTile(reachable, unit, goal, state, config, true);
  if (dest) {
    return moveSelectedUnitTo(state, unit.id, dest, metrics);
  }
  return { state: reduce(state, { type: 'BATTLE_WAIT' }), metrics };
}

function solveTransportUnit(
  state: GameState,
  unit: BattleUnit,
  reachable: readonly GridCoord[],
  metrics: SolverMetrics,
  config: TacticalGameConfig
): SolverStep {
  const hqCoord = getEnemyHqCoord(state, config);
  const cargoId = unit.loadedUnitIds.at(0);

  if (cargoId) {
    // Fly as close to enemy HQ as possible; unload once within striking range of HQ (or on HQ itself)
    const sorted = [...reachable].sort(
      (a, b) => manhattanDistance(a, hqCoord) - manhattanDistance(b, hqCoord)
    );
    const bestTile = sorted.find((t) => !coordsEqual(t, hqCoord)) ?? sorted.at(0);
    if (bestTile) {
      const moved = moveSelectedUnitTo(state, unit.id, bestTile, metrics);
      const dropCoords = findValidUnloadCoords(
        moved.state.battle.tactical,
        unit.id,
        cargoId,
        config
      );
      const bestDrop = [...dropCoords]
        .sort((a, b) => manhattanDistance(a, hqCoord) - manhattanDistance(b, hqCoord))
        .at(0);
      if (bestDrop && manhattanDistance(bestDrop, hqCoord) <= 3) {
        const started = reduce(moved.state, {
          type: 'BATTLE_START_UNLOAD',
          payload: { cargoUnitId: cargoId },
        });
        const unloaded = reduce(started, { type: 'BATTLE_SELECT_TILE', payload: bestDrop });
        return {
          state: unloaded,
          metrics: markUtilized(moved.metrics, unit.id),
        };
      }
      return moved;
    }
  }

  // Empty transport: move adjacent to a friendly infantry squad to stage an airlift, or advance toward HQ
  const infantry = getOnMapUnits(state.battle.tactical).find(
    (u) =>
      u.owner === 'p1' &&
      Boolean(config.units[u.type]?.canCapture) &&
      manhattanDistance(u.position, hqCoord) > 5
  );
  const goal = infantry?.position ?? hqCoord;
  const dest = pickClosestTile(reachable, unit, goal, state, config, true, hqCoord);
  if (dest) {
    return moveSelectedUnitTo(state, unit.id, dest, metrics);
  }
  return { state: reduce(state, { type: 'BATTLE_WAIT' }), metrics };
}

function solveCombatUnit(
  state: GameState,
  unit: BattleUnit,
  reachable: readonly GridCoord[],
  metrics: SolverMetrics,
  config: TacticalGameConfig
): SolverStep {
  const spec = config.units[unit.type];
  // Cloak stealth aircraft before engaging when enemy AA/fighters are still active
  if (spec?.canStealth && !unit.isStealthed && unit.fuel > 45) {
    const hqCoord = getEnemyHqCoord(state, config);
    const dest = pickClosestTile(reachable, unit, hqCoord, state, config, true, hqCoord);
    const moved = dest ? moveSelectedUnitTo(state, unit.id, dest, metrics) : { state, metrics };
    return {
      state: reduce(moved.state, { type: 'BATTLE_TOGGLE_STEALTH' }),
      metrics: markUtilized(moved.metrics, unit.id),
    };
  }

  const bestAttack = findBestAttackForUnit(state, unit, reachable, config);
  if (bestAttack && bestAttack.score > -2000) {
    const moved = moveSelectedUnitTo(state, unit.id, bestAttack.from, metrics);
    return executeAttackAt(moved.state, unit.id, bestAttack.defenderId, moved.metrics);
  }

  const enemies = getOnMapUnits(state.battle.tactical).filter((u) => u.owner !== 'p1');
  const hqCoord = getEnemyHqCoord(state, config);
  const ownHq = getOwnHqCoord(state, config);
  const hqThreat = enemies
    .filter((e) => manhattanDistance(e.position, ownHq) <= 6)
    .sort((a, b) => manhattanDistance(a.position, ownHq) - manhattanDistance(b.position, ownHq))
    .at(0);
  const nearestEnemy = enemies.reduce<BattleUnit | null>((best, cand) => {
    if (!best) return cand;
    return manhattanDistance(unit.position, cand.position) <
      manhattanDistance(unit.position, best.position)
      ? cand
      : best;
  }, null);
  const goal = hqThreat?.position ?? nearestEnemy?.position ?? hqCoord;

  // Keep indirect units at standoff range (2-3) instead of walking into melee
  const indirectMinRange = spec && !spec.canMoveAndFire && spec.range ? spec.range[0] : null;
  const dest =
    indirectMinRange !== null
      ? (pickClosestTile(
          reachable.filter((c) => manhattanDistance(c, goal) >= indirectMinRange),
          unit,
          goal,
          state,
          config,
          true,
          hqCoord
        ) ?? pickClosestTile(reachable, unit, goal, state, config, true, hqCoord))
      : pickClosestTile(reachable, unit, goal, state, config, true, hqCoord);
  if (dest) {
    const moved = moveSelectedUnitTo(state, unit.id, dest, metrics);
    const enemyNavalAlive = enemies.some((e) => config.units[e.type]?.domain === 'sea');
    if (spec?.canStealth && unit.isStealthed && unit.fuel <= 25) {
      return {
        state: reduce(moved.state, { type: 'BATTLE_TOGGLE_STEALTH' }),
        metrics: markUtilized(moved.metrics, unit.id),
      };
    }
    if (spec?.canSubmerge && !unit.isSubmerged && enemyNavalAlive && unit.fuel > 40) {
      return {
        state: reduce(moved.state, { type: 'BATTLE_TOGGLE_SUBMERGE' }),
        metrics: markUtilized(moved.metrics, unit.id),
      };
    }
    if (spec?.canSubmerge && unit.isSubmerged && (!enemyNavalAlive || unit.fuel <= 20)) {
      return {
        state: reduce(moved.state, { type: 'BATTLE_TOGGLE_SUBMERGE' }),
        metrics: markUtilized(moved.metrics, unit.id),
      };
    }
    return moved;
  }

  return { state: reduce(state, { type: 'BATTLE_WAIT' }), metrics };
}

function pickUnitToProduce(
  prop: TacticalProperty,
  funds: number,
  producible: readonly string[],
  ownUnits: readonly BattleUnit[],
  enemyAirCombatCount: number,
  enemyFighterCount: number,
  config: TacticalGameConfig
): string | null {
  const canAfford = (id: string) => {
    const cost = config.units[id]?.cost;
    return producible.includes(id) && cost !== undefined && funds >= cost;
  };
  const countOf = (id: string) => ownUnits.filter((u) => u.type === id).length;
  const capturerCount = ownUnits.filter((u) => Boolean(config.units[u.type]?.canCapture)).length;

  if (prop.type === 'airport') {
    if (enemyFighterCount === 0 && canAfford('attack_copter')) return 'attack_copter';
    if (enemyFighterCount > 0 && canAfford('air_superiority_fighter')) {
      return 'air_superiority_fighter';
    }
    return null;
  }
  if (prop.type !== 'factory') return null;

  if (capturerCount < 2 && canAfford('infantry_squad')) return 'infantry_squad';
  if (enemyAirCombatCount > 0 && countOf('mobile_aa') < 2 && canAfford('mobile_aa')) {
    return 'mobile_aa';
  }
  if (canAfford('main_battle_tank')) return 'main_battle_tank';
  if (canAfford('ifv')) return 'ifv';
  if (countOf('sp_artillery') < 2 && canAfford('sp_artillery')) return 'sp_artillery';
  if (canAfford('anti_armor_squad')) return 'anti_armor_squad';
  return null;
}

function solveProductionPhase(
  state: GameState,
  metrics: SolverMetrics,
  config: TacticalGameConfig
): SolverStep {
  let current = state;
  let nextMetrics = metrics;

  const facilities = Object.values(current.battle.tactical.properties)
    .filter(
      (p): p is TacticalProperty =>
        p?.owner === 'p1' &&
        findOnMapUnitAtCoord(current.battle.tactical, p.position) === null &&
        getProducibleUnitsForProperty(current.battle.tactical, p.id, config).length > 0
    )
    .sort((a, b) => (a.type === 'airport' ? -1 : b.type === 'airport' ? 1 : 0));

  for (const prop of facilities) {
    const funds = current.battle.tactical.funds.p1;
    const allUnits = getOnMapUnits(current.battle.tactical);
    const ownUnits = allUnits.filter((u) => u.owner === 'p1');
    const enemyAirCombatCount = allUnits.filter(
      (u) =>
        u.owner !== 'p1' &&
        config.units[u.type]?.domain === 'air' &&
        Boolean(config.units[u.type]?.range)
    ).length;
    const enemyFighterCount = allUnits.filter(
      (u) =>
        u.owner !== 'p1' && (u.type === 'air_superiority_fighter' || u.type === 'stealth_multirole')
    ).length;
    const producible = getProducibleUnitsForProperty(current.battle.tactical, prop.id, config);
    const pick = pickUnitToProduce(
      prop,
      funds,
      producible,
      ownUnits,
      enemyAirCombatCount,
      enemyFighterCount,
      config
    );
    if (!pick) continue;

    const hadPending = current.battle.tactical.pendingAction !== null;
    const opened = reduce(current, { type: 'BATTLE_SELECT_TILE', payload: prop.position });
    expect(opened.battle.productionPropertyId).toBe(prop.id);
    const switched = hadPending && opened.battle.tactical.pendingAction === null;
    current = reduce(opened, {
      type: 'BATTLE_PRODUCE_UNIT',
      payload: { factoryId: prop.id, unitType: pick },
    });
    nextMetrics = {
      ...nextMetrics,
      autoCommittedSwitches: nextMetrics.autoCommittedSwitches + (switched ? 1 : 0),
      humanProductions: nextMetrics.humanProductions + 1,
    };
  }

  return { state: current, metrics: nextMetrics };
}

function unitActionPriority(unit: BattleUnit, config: TacticalGameConfig): number {
  const spec = config.units[unit.type];
  if (spec?.canCapture) return 0;
  if (unit.loadedUnitIds.length > 0) return 1;
  if (spec?.range) return 2;
  return 3;
}

function solveHumanTurn(
  state: GameState,
  metrics: SolverMetrics,
  config: TacticalGameConfig
): SolverStep {
  let current = state;
  let nextMetrics = recordReadyHumanUnits(state, metrics);
  const movesBefore = nextMetrics.humanMoves;

  const readyIds = [...getOnMapUnits(current.battle.tactical)]
    .filter((u) => isReadyActiveUnit(current.battle.tactical, u))
    .sort((a, b) => unitActionPriority(a, config) - unitActionPriority(b, config))
    .map((u) => u.id);

  for (const unitId of readyIds) {
    if (current.battle.tactical.winState.isGameOver) break;
    const live = current.battle.tactical.units[unitId];
    if (!live || !isReadyActiveUnit(current.battle.tactical, live)) continue;

    const selected = selectReadyUnit(current, unitId, nextMetrics);
    current = selected.state;
    nextMetrics = selected.metrics;

    const reachable = findUnitReachableTiles(current.battle.tactical, unitId, config);
    expect(reachable.length).toBeGreaterThan(0);

    const spec = config.units[live.type];
    const stepResult = spec?.canCapture
      ? solveCapturerUnit(current, live, reachable, nextMetrics, config)
      : !spec?.range && (spec?.carryCapacity ?? 0) > 0
        ? solveTransportUnit(current, live, reachable, nextMetrics, config)
        : solveCombatUnit(current, live, reachable, nextMetrics, config);

    current = stepResult.state;
    nextMetrics = stepResult.metrics;
  }

  if (!current.battle.tactical.winState.isGameOver) {
    const produced = solveProductionPhase(current, nextMetrics, config);
    current = produced.state;
    nextMetrics = produced.metrics;
  }

  if (
    !current.battle.tactical.winState.isGameOver &&
    current.battle.tactical.activePlayerId === 'p1'
  ) {
    current = reduce(current, { type: 'BATTLE_END_TURN' });
  }

  const movesThisTurn = nextMetrics.humanMoves - movesBefore;
  return {
    state: current,
    metrics: {
      ...nextMetrics,
      turnsPlayed: nextMetrics.turnsPlayed + 1,
      maxMovesInSingleTurn: Math.max(nextMetrics.maxMovesInSingleTurn, movesThisTurn),
    },
  };
}

function solveIslandStraitMatch(seed: string): {
  readonly startingHumanUnitIds: readonly string[];
  readonly finalState: GameState;
  readonly metrics: SolverMetrics;
  readonly finalHash: string;
} {
  let state = createInitialGameState(seed);
  expect(state.battle.mapId).toBe('island-strait');
  expect(state.battle.controllers.p1.kind).toBe('human');
  expect(state.battle.controllers.p2.kind).toBe('ai');

  const startingHumanUnitIds = getOnMapUnits(state.battle.tactical)
    .filter((u) => u.owner === 'p1')
    .map((u) => u.id);
  expect(startingHumanUnitIds).toHaveLength(8);

  let metrics: SolverMetrics = {
    turnsPlayed: 0,
    humanMoves: 0,
    maxMovesInSingleTurn: 0,
    autoCommittedSwitches: 0,
    humanAttacks: 0,
    humanCaptures: 0,
    humanProductions: 0,
    siloLaunches: 0,
    everReadyUnitIds: new Set<string>(),
    utilizedUnitIds: new Set<string>(),
  };

  const MAX_TURNS = 60;
  for (let round = 0; round < MAX_TURNS && !state.battle.tactical.winState.isGameOver; round += 1) {
    if (state.battle.tactical.activePlayerId === 'p1') {
      const turnResult = solveHumanTurn(state, metrics, CONFIG);
      state = turnResult.state;
      metrics = turnResult.metrics;
    } else {
      state = reduce(state, { type: 'BATTLE_SKIP_AI_TURN' });
    }
  }

  return {
    startingHumanUnitIds,
    finalState: state,
    metrics,
    finalHash: computeBattleStateHash(state.battle),
  };
}

describe('Island Strait full-match solver playthrough', () => {
  it('plays Island Strait Skirmish from Turn 1 to end game utilizing every unit with deterministic replay', () => {
    const runA = solveIslandStraitMatch('starter-seed-1');
    const { startingHumanUnitIds, finalState, metrics, finalHash } = runA;

    expect(finalState.battle.tactical.winState.isGameOver).toBe(true);
    expect(['p1', 'p2']).toContain(finalState.battle.tactical.winState.winner);
    expect(['HQ Captured', 'All Rivals Eliminated']).toContain(finalState.battle.victoryReason);

    // Every single one of the 8 starting units and every reinforcement that became ready was utilized
    for (const unitId of startingHumanUnitIds) {
      expect(metrics.utilizedUnitIds.has(unitId)).toBe(true);
    }
    for (const unitId of metrics.everReadyUnitIds) {
      expect(metrics.utilizedUnitIds.has(unitId)).toBe(true);
    }

    // Proves all ready units can be selected & moved back-to-back via tile taps without getting stuck
    expect(metrics.maxMovesInSingleTurn).toBeGreaterThanOrEqual(6);
    expect(metrics.autoCommittedSwitches).toBeGreaterThan(0);
    expect(metrics.humanMoves).toBeGreaterThanOrEqual(startingHumanUnitIds.length);
    expect(metrics.humanAttacks).toBeGreaterThan(0);

    // Full portable replay verification from initial state through every recorded command
    const replayJson = exportBattleReplayJson(finalState.battle);
    const parsedReplay = deserializeReplay(replayJson, CONFIG);
    expect(parsedReplay.ok).toBe(true);
    if (parsedReplay.ok) {
      const replayed = replay(parsedReplay.initialState, parsedReplay.commands, CONFIG);
      expect(replayed.isValid).toBe(true);
      expect(replayed.finalHash).toBe(finalHash);

      const replayedAgain = replay(parsedReplay.initialState, parsedReplay.commands, CONFIG);
      expect(replayedAgain.finalHash).toBe(finalHash);
    }
  }, 60_000);
});
