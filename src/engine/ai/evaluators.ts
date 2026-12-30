/**
 * Pure, Fog-of-War-honest tactical action evaluators for AI FSMs.
 * Every function consumes ONLY `FogOfWarPlayerView` + `AiMemorySnapshot` and imports
 * the tactical engine strictly via `src/engine/tactics/index.ts`.
 */
import {
  canLoadCargo,
  CARDINAL_DELTAS,
  findShortestPath,
  getEffectiveMoveCost,
  getReachableTiles,
  manhattanDistance,
  previewCombat,
  type Coordinates,
  type FogOfWarPlayerView,
  type TacticalCommand,
  type TacticalGameConfig,
  type TacticalGameState,
  type TacticalProperty,
  type TacticalUnit,
} from '../tactics/index';
import type { AiDifficultyConfig, AiMemorySnapshot, AiStrategyConfig } from './types';

export interface AiActionPlan {
  readonly unitId: string;
  readonly score: number;
  readonly firstCommand: TacticalCommand;
  readonly followUpCommand: TacticalCommand | null;
  readonly summary: string;
}

function coordsEqual(a: Coordinates, b: Coordinates): boolean {
  return a.x === b.x && a.y === b.y;
}

function inBounds(view: FogOfWarPlayerView, coord: Coordinates): boolean {
  return coord.x >= 0 && coord.y >= 0 && coord.x < view.map.width && coord.y < view.map.height;
}

function terrainAt(view: FogOfWarPlayerView, coord: Coordinates): string | null {
  return view.map.tiles[coord.y]?.[coord.x] ?? null;
}

function unitAt(view: FogOfWarPlayerView, coord: Coordinates): TacticalUnit | undefined {
  return Object.values(view.visibleUnits).find(
    (u): u is TacticalUnit => u !== undefined && !u.isLoaded && coordsEqual(u.position, coord)
  );
}

/**
 * Construct a strictly FoW-sanitized synthetic state containing ONLY `view.visibleUnits`
 * so engine pathfinding & combat preview queries never see hidden enemies.
 */
export function createObservationState(view: FogOfWarPlayerView): TacticalGameState {
  return {
    turn: view.turn,
    playerOrder: view.playerOrder,
    eliminatedPlayers: view.eliminatedPlayers,
    activePlayerId: view.activePlayerId,
    phase: view.phase,
    fogOfWar: view.fogOfWar,
    luckEnabled: view.luckEnabled,
    weather: view.weather,
    propertyWinTarget: view.propertyWinTarget,
    maxTurns: view.maxTurns,
    pendingAction: view.pendingAction,
    rngState: { seed: 0, callCount: 0 },
    configHash: view.configHash,
    map: view.map,
    units: view.visibleUnits,
    properties: view.properties,
    funds: {
      p1: view.viewerPlayerId === 'p1' ? view.funds : 0,
      p2: view.viewerPlayerId === 'p2' ? view.funds : 0,
      p3: view.viewerPlayerId === 'p3' ? view.funds : 0,
      p4: view.viewerPlayerId === 'p4' ? view.funds : 0,
    },
    winState: view.winState,
    traceSequence: 0,
    nextUnitSeq: 1,
  };
}

export function getReadyOwnUnits(
  view: FogOfWarPlayerView,
  actedUnitIds: readonly string[]
): readonly TacticalUnit[] {
  const actedSet = new Set(actedUnitIds);
  return Object.values(view.visibleUnits)
    .filter(
      (u): u is TacticalUnit =>
        u?.owner === view.viewerPlayerId && !u.isLoaded && !u.hasActed && !actedSet.has(u.id)
    )
    .toSorted((a, b) => a.id.localeCompare(b.id));
}

function getVisibleEnemies(view: FogOfWarPlayerView): readonly TacticalUnit[] {
  return Object.values(view.visibleUnits)
    .filter(
      (u): u is TacticalUnit => u !== undefined && !u.isLoaded && u.owner !== view.viewerPlayerId
    )
    .toSorted((a, b) => a.id.localeCompare(b.id));
}

function getUnownedProperties(view: FogOfWarPlayerView): readonly TacticalProperty[] {
  return Object.values(view.properties)
    .filter((p): p is TacticalProperty => p !== undefined && p.owner !== view.viewerPlayerId)
    .toSorted((a, b) => a.id.localeCompare(b.id));
}

function pickByRank(plans: readonly AiActionPlan[], skipRank: number): AiActionPlan | null {
  if (plans.length === 0) return null;
  const sorted = plans.toSorted((a, b) =>
    b.score !== a.score ? b.score - a.score : a.unitId.localeCompare(b.unitId)
  );
  const idx = Math.min(skipRank, sorted.length - 1);
  return sorted.at(idx) ?? null;
}

function buildMoveThenActionPlan(
  obsState: TacticalGameState,
  config: TacticalGameConfig,
  unit: TacticalUnit,
  dest: Coordinates,
  action: TacticalCommand,
  score: number,
  summary: string
): AiActionPlan | null {
  if (coordsEqual(unit.position, dest)) {
    return {
      unitId: unit.id,
      score,
      firstCommand: action,
      followUpCommand: null,
      summary,
    };
  }
  const path = findShortestPath(obsState, config, unit.id, dest);
  if (!path || path.length < 2) return null;
  return {
    unitId: unit.id,
    score,
    firstCommand: { type: 'MOVE_UNIT', unitId: unit.id, path },
    followUpCommand: action,
    summary,
  };
}

/** 1. SILO evaluator: launch unspent Missile Silos at high-value enemy clusters. */
export function evaluateSiloAction(
  view: FogOfWarPlayerView,
  obsState: TacticalGameState,
  config: TacticalGameConfig,
  diff: AiDifficultyConfig,
  actedUnitIds: readonly string[]
): AiActionPlan | null {
  if (!diff.useSilos) return null;
  const enemies = getVisibleEnemies(view);
  if (enemies.length < diff.siloMinClusterTargets) return null;

  const readySilos = Object.values(view.properties).filter(
    (p): p is TacticalProperty =>
      p !== undefined && Boolean(config.terrain[p.type]?.isSilo) && !p.siloSpent
  );
  if (readySilos.length === 0) return null;

  const radius = config.rules.combat.siloRadius;
  const bestCluster = enemies
    .map((center) => {
      const hits = enemies.filter((e) => manhattanDistance(e.position, center.position) <= radius);
      const friendHits = Object.values(view.visibleUnits).filter(
        (u): u is TacticalUnit =>
          u !== undefined &&
          !u.isLoaded &&
          u.owner === view.viewerPlayerId &&
          manhattanDistance(u.position, center.position) <= radius
      );
      return {
        coord: center.position,
        count: hits.length,
        score: hits.length * 100 - friendHits.length * 90,
      };
    })
    .filter((c) => c.count >= diff.siloMinClusterTargets && c.score > 0)
    .toSorted((a, b) => b.score - a.score)
    .at(0);
  if (!bestCluster) return null;

  const capturers = getReadyOwnUnits(view, actedUnitIds).filter(
    (u) => config.units[u.type]?.canCapture
  );
  const plans = capturers.reduce<readonly AiActionPlan[]>((acc, unit) => {
    const reachable = getReachableTiles(obsState, config, unit.id);
    const matchingSilo = readySilos.find((silo) =>
      reachable.some((r) => coordsEqual(r.coord, silo.position))
    );
    if (!matchingSilo) return acc;
    const plan = buildMoveThenActionPlan(
      obsState,
      config,
      unit,
      matchingSilo.position,
      { type: 'FIRE_SILO', unitId: unit.id, targetCoord: bestCluster.coord },
      bestCluster.score,
      `AI launching silo at (${bestCluster.coord.x},${bestCluster.coord.y})`
    );
    return plan ? [...acc, plan] : acc;
  }, []);

  return pickByRank(plans, 0);
}

/** 2. CAPTURE evaluator: finish or begin capturing unowned HQs and properties. */
export function evaluateCaptureAction(
  view: FogOfWarPlayerView,
  obsState: TacticalGameState,
  config: TacticalGameConfig,
  strat: AiStrategyConfig,
  actedUnitIds: readonly string[]
): AiActionPlan | null {
  const unowned = getUnownedProperties(view).filter((p) => config.terrain[p.type]?.capturable);
  if (unowned.length === 0) return null;

  const capturers = getReadyOwnUnits(view, actedUnitIds).filter(
    (u) => config.units[u.type]?.canCapture
  );

  const plans = capturers.reduce<readonly AiActionPlan[]>((acc, unit) => {
    const reachable = getReachableTiles(obsState, config, unit.id);
    const unitPlans = unowned.reduce<readonly AiActionPlan[]>((inner, prop) => {
      if (!reachable.some((r) => coordsEqual(r.coord, prop.position))) return inner;
      const terrainSpec = config.terrain[prop.type];
      const isHq = Boolean(terrainSpec?.isHQ);
      const finishBonus = prop.capturePoints <= Math.ceil(unit.hp / 10) ? 120 : 0;
      const score =
        strat.captureWeight +
        (isHq ? strat.hqCaptureBonus : 0) +
        finishBonus +
        (terrainSpec?.produces.length ? 55 : 0) +
        (coordsEqual(unit.position, prop.position) ? 0.5 : 0);
      const plan = buildMoveThenActionPlan(
        obsState,
        config,
        unit,
        prop.position,
        { type: 'CAPTURE_PROPERTY', unitId: unit.id, propertyId: prop.id },
        score,
        `AI capturing ${prop.type}`
      );
      return plan ? [...inner, plan] : inner;
    }, []);
    return [...acc, ...unitPlans];
  }, []);

  return pickByRank(plans, 0);
}

function findBestSupplyPlan(
  view: FogOfWarPlayerView,
  obsState: TacticalGameState,
  config: TacticalGameConfig,
  readyUnits: readonly TacticalUnit[]
): AiActionPlan | null {
  const allies = Object.values(view.visibleUnits).filter(
    (u): u is TacticalUnit => u !== undefined && !u.isLoaded && u.owner === view.viewerPlayerId
  );
  const suppliers = readyUnits.filter((u) => config.units[u.type]?.canSupply);

  const plans = suppliers.reduce<readonly AiActionPlan[]>((acc, sup) => {
    const supSpec = config.units[sup.type];
    if (!supSpec) return acc;
    const reachable = getReachableTiles(obsState, config, sup.id);
    const tilePlans = reachable.reduce<readonly AiActionPlan[]>((inner, tile) => {
      const needy = allies.filter((a) => {
        if (a.id === sup.id || manhattanDistance(tile.coord, a.position) !== 1) return false;
        const aSpec = config.units[a.type];
        if (!aSpec || !supSpec.resupplyDomains.includes(aSpec.domain)) return false;
        return a.fuel <= Math.ceil(aSpec.maxFuel * 0.45) || (aSpec.maxAmmo > 0 && a.ammo <= 1);
      });
      if (needy.length === 0) return inner;
      const plan = buildMoveThenActionPlan(
        obsState,
        config,
        sup,
        tile.coord,
        { type: 'SUPPLY_ADJACENT', unitId: sup.id },
        needy.length * 90 - manhattanDistance(sup.position, tile.coord) * 0.5,
        'AI resupplying adjacent units'
      );
      return plan ? [...inner, plan] : inner;
    }, []);
    return [...acc, ...tilePlans];
  }, []);
  return pickByRank(plans, 0);
}

function findBestUnloadPlan(
  view: FogOfWarPlayerView,
  obsState: TacticalGameState,
  config: TacticalGameConfig,
  readyUnits: readonly TacticalUnit[]
): AiActionPlan | null {
  const unowned = getUnownedProperties(view);
  const carriers = readyUnits.filter((u) => u.loadedUnitIds.length > 0);

  const plans = carriers.reduce<readonly AiActionPlan[]>((acc, carrier) => {
    const cargoId = carrier.loadedUnitIds.at(0);
    const cargo = cargoId ? view.visibleUnits[cargoId] : undefined;
    const carrierSpec = config.units[carrier.type];
    if (!cargoId || !cargo || !carrierSpec) return acc;

    const reachable = getReachableTiles(obsState, config, carrier.id);
    const carrierPlans = reachable.reduce<readonly AiActionPlan[]>((inner, tile) => {
      const drop = CARDINAL_DELTAS.reduce<{
        readonly coord: Coordinates;
        readonly score: number;
      } | null>((bestDrop, delta) => {
        const dest: Coordinates = { x: tile.coord.x + delta.x, y: tile.coord.y + delta.y };
        if (!inBounds(view, dest) || unitAt(view, dest)) return bestDrop;
        const tId = terrainAt(view, dest);
        if (!tId) return bestDrop;
        if (
          carrierSpec.unloadTerrainAllowlist &&
          !carrierSpec.unloadTerrainAllowlist.includes(tId)
        ) {
          return bestDrop;
        }
        if (getEffectiveMoveCost(config, cargo.type, tId, view.weather) === null) return bestDrop;
        const nearestGoal = unowned.reduce(
          (minD, p) => Math.min(minD, manhattanDistance(dest, p.position)),
          99
        );
        const score = 120 - nearestGoal * 5 - manhattanDistance(carrier.position, tile.coord) * 0.1;
        if (!bestDrop || score > bestDrop.score) return { coord: dest, score };
        return bestDrop;
      }, null);
      if (!drop) return inner;
      const plan = buildMoveThenActionPlan(
        obsState,
        config,
        carrier,
        tile.coord,
        {
          type: 'UNLOAD_UNIT',
          transportId: carrier.id,
          cargoUnitId: cargoId,
          destination: drop.coord,
        },
        drop.score,
        'AI unloading cargo near objective'
      );
      return plan ? [...inner, plan] : inner;
    }, []);
    return [...acc, ...carrierPlans];
  }, []);

  return pickByRank(plans, 0);
}

function findBestLoadOrJoinPlan(
  view: FogOfWarPlayerView,
  obsState: TacticalGameState,
  config: TacticalGameConfig,
  diff: AiDifficultyConfig,
  strat: AiStrategyConfig,
  readyUnits: readonly TacticalUnit[]
): AiActionPlan | null {
  const allies = Object.values(view.visibleUnits).filter(
    (u): u is TacticalUnit => u !== undefined && !u.isLoaded && u.owner === view.viewerPlayerId
  );

  const plans = readyUnits.reduce<readonly AiActionPlan[]>((acc, unit) => {
    const unitPlans = allies.reduce<readonly AiActionPlan[]>((inner, ally) => {
      if (ally.id === unit.id) return inner;
      // Low-HP Join
      if (
        unit.type === ally.type &&
        unit.hp <= strat.lowHpJoinThreshold &&
        ally.hp < config.rules.hpMax &&
        unit.loadedUnitIds.length + ally.loadedUnitIds.length <=
          (config.units[ally.type]?.carryCapacity ?? 0)
      ) {
        const path = findShortestPath(obsState, config, unit.id, ally.position, true);
        if (path && path.length >= 2) {
          return [
            ...inner,
            {
              unitId: unit.id,
              score: 95,
              firstCommand: {
                type: 'JOIN_UNITS',
                sourceUnitId: unit.id,
                targetUnitId: ally.id,
                path,
              },
              followUpCommand: null,
              summary: 'AI joining damaged squads',
            },
          ];
        }
      }
      // Load capturer onto empty transport when far from unowned properties
      if (
        diff.useTransports &&
        config.units[unit.type]?.canCapture &&
        canLoadCargo(obsState, ally.id, unit.id, config).ok
      ) {
        const nearbyUnowned = getUnownedProperties(view).some(
          (p) => manhattanDistance(unit.position, p.position) <= 2
        );
        if (!nearbyUnowned) {
          const path = findShortestPath(obsState, config, unit.id, ally.position, true);
          if (path && path.length >= 2) {
            return [
              ...inner,
              {
                unitId: unit.id,
                score: 70,
                firstCommand: {
                  type: 'LOAD_UNIT',
                  cargoUnitId: unit.id,
                  transportId: ally.id,
                  path,
                },
                followUpCommand: null,
                summary: 'AI boarding transport',
              },
            ];
          }
        }
      }
      return inner;
    }, []);
    return [...acc, ...unitPlans];
  }, []);

  return pickByRank(plans, 0);
}

/** 3. LOGISTICS evaluator: resupply, transport unload/load, and low-HP merges. */
export function evaluateLogisticsAction(
  view: FogOfWarPlayerView,
  obsState: TacticalGameState,
  config: TacticalGameConfig,
  diff: AiDifficultyConfig,
  strat: AiStrategyConfig,
  actedUnitIds: readonly string[]
): AiActionPlan | null {
  const ready = getReadyOwnUnits(view, actedUnitIds);
  if (diff.useResupply) {
    const supply = findBestSupplyPlan(view, obsState, config, ready);
    if (supply) return supply;
  }
  if (diff.useTransports) {
    const unload = findBestUnloadPlan(view, obsState, config, ready);
    if (unload) return unload;
  }
  return findBestLoadOrJoinPlan(view, obsState, config, diff, strat, ready);
}

function scoreAttackFromTile(
  obsState: TacticalGameState,
  config: TacticalGameConfig,
  diff: AiDifficultyConfig,
  strat: AiStrategyConfig,
  attacker: TacticalUnit,
  dest: Coordinates,
  enemy: TacticalUnit
): number | null {
  const movedState: TacticalGameState = coordsEqual(attacker.position, dest)
    ? obsState
    : {
        ...obsState,
        units: { ...obsState.units, [attacker.id]: { ...attacker, position: dest } },
      };
  const preview = previewCombat(movedState, config, attacker.id, enemy.id);
  if (!preview.canAttack) return null;

  const kills = preview.expectedAttackerDamage >= enemy.hp;
  const destTerrain = terrainAt(
    {
      ...obsState,
      viewerPlayerId: attacker.owner,
      visibilityMap: [],
      visibleUnits: obsState.units,
      funds: 0,
    },
    dest
  );
  const defStars = destTerrain ? (config.terrain[destTerrain]?.defenseStars ?? 0) : 0;
  const rawCombat =
    preview.expectedAttackerDamage * strat.damageWeight +
    (kills ? strat.killBonus : 0) -
    (preview.willCounter ? preview.expectedCounterDamage * strat.counterPenaltyWeight : 0);

  return (
    rawCombat * diff.attackScoreScale +
    defStars * strat.terrainDefenseWeight -
    manhattanDistance(attacker.position, dest) * 0.05
  );
}

/** 4. COMBAT evaluator: direct/indirect attacks + stealth/submerge concealment toggles. */
export function evaluateCombatAction(
  view: FogOfWarPlayerView,
  obsState: TacticalGameState,
  config: TacticalGameConfig,
  diff: AiDifficultyConfig,
  strat: AiStrategyConfig,
  actedUnitIds: readonly string[]
): AiActionPlan | null {
  const enemies = getVisibleEnemies(view);
  const ready = getReadyOwnUnits(view, actedUnitIds);

  const attackPlans = ready.reduce<readonly AiActionPlan[]>((acc, unit) => {
    const spec = config.units[unit.type];
    if (!spec?.range || enemies.length === 0) return acc;
    const tiles = spec.canMoveAndFire
      ? getReachableTiles(obsState, config, unit.id).map((t) => t.coord)
      : [unit.position];

    const bestForUnit = tiles.reduce<AiActionPlan | null>((best, dest) => {
      return enemies.reduce<AiActionPlan | null>((innerBest, enemy) => {
        const score = scoreAttackFromTile(obsState, config, diff, strat, unit, dest, enemy);
        if (score === null || score < diff.minAttackScore) return innerBest;
        if (innerBest && score <= innerBest.score) return innerBest;
        const plan = buildMoveThenActionPlan(
          obsState,
          config,
          unit,
          dest,
          { type: 'ATTACK_UNIT', attackerId: unit.id, defenderId: enemy.id },
          score,
          `AI engaging ${enemy.type}`
        );
        return plan ?? innerBest;
      }, best);
    }, null);

    return bestForUnit ? [...acc, bestForUnit] : acc;
  }, []);

  const chosenAttack = pickByRank(attackPlans, diff.suboptimalSkipRank);
  if (chosenAttack) return chosenAttack;

  if (!diff.useStealthSubmerge || enemies.length === 0) return null;
  const cloakUnit = ready.find((u) => {
    const spec = config.units[u.type];
    if (!spec || u.fuel <= Math.ceil(spec.maxFuel * 0.4)) return false;
    return (spec.canSubmerge && !u.isSubmerged) || (spec.canStealth && !u.isStealthed);
  });
  if (!cloakUnit) return null;
  const spec = config.units[cloakUnit.type];
  const cmd: TacticalCommand = spec?.canSubmerge
    ? { type: 'SUBMERGE_UNIT', unitId: cloakUnit.id }
    : { type: 'ENABLE_STEALTH', unitId: cloakUnit.id };
  return {
    unitId: cloakUnit.id,
    score: 40,
    firstCommand: cmd,
    followUpCommand: null,
    summary: 'AI engaging concealment',
  };
}

function collectAdvanceTargets(
  view: FogOfWarPlayerView,
  config: TacticalGameConfig,
  unit: TacticalUnit,
  strat: AiStrategyConfig,
  memory: AiMemorySnapshot
): readonly { readonly coord: Coordinates; readonly weight: number }[] {
  const spec = config.units[unit.type];
  const unowned = getUnownedProperties(view);
  const enemies = getVisibleEnemies(view);
  const remembered = Object.values(memory.lastSeenEnemies).filter(
    (m): m is NonNullable<typeof m> => m !== undefined
  );

  if (spec?.canCapture && unowned.length > 0) {
    return unowned.map((p) => ({
      coord: p.position,
      weight: config.terrain[p.type]?.isHQ ? strat.hqCaptureBonus : strat.captureWeight,
    }));
  }

  const visibleTargets = enemies.map((e) => ({
    coord: e.position,
    weight: strat.advanceWeight * 10,
  }));
  const memoryTargets = remembered.map((m) => ({
    coord: m.lastPos,
    weight: strat.memoryHuntWeight * 8,
  }));
  const hqTargets = unowned
    .filter((p) => config.terrain[p.type]?.isHQ)
    .map((p) => ({ coord: p.position, weight: strat.hqCaptureBonus * 0.5 }));

  return [...visibleTargets, ...memoryTargets, ...hqTargets];
}

/** 5. ADVANCE evaluator: move remaining units toward visible threats, remembered FoW targets, or HQs. */
export function evaluateAdvanceAction(
  view: FogOfWarPlayerView,
  obsState: TacticalGameState,
  config: TacticalGameConfig,
  strat: AiStrategyConfig,
  memory: AiMemorySnapshot,
  actedUnitIds: readonly string[]
): AiActionPlan | null {
  const ready = getReadyOwnUnits(view, actedUnitIds);
  const unit = ready.at(0);
  if (!unit) return null;

  const targets = collectAdvanceTargets(view, config, unit, strat, memory);
  const reachable = getReachableTiles(obsState, config, unit.id);
  const ambushSet = new Set(memory.ambushCoords.map((c) => `${c.x},${c.y}`));

  const bestTile = reachable.reduce<{ readonly coord: Coordinates; readonly score: number } | null>(
    (best, tile) => {
      const tId = terrainAt(view, tile.coord);
      const stars = tId ? (config.terrain[tId]?.defenseStars ?? 0) : 0;
      const ambushPenalty = ambushSet.has(`${tile.coord.x},${tile.coord.y}`)
        ? strat.terrainDefenseWeight * 4
        : 0;
      const targetScore = targets.reduce((bestT, target) => {
        const d = manhattanDistance(tile.coord, target.coord);
        const s = target.weight - d * strat.advanceWeight;
        return Math.max(bestT, s);
      }, -999);
      const score = targetScore + stars * strat.terrainDefenseWeight - ambushPenalty;
      if (!best || score > best.score) return { coord: tile.coord, score };
      return best;
    },
    null
  );

  if (!bestTile || coordsEqual(bestTile.coord, unit.position)) {
    return {
      unitId: unit.id,
      score: 0,
      firstCommand: { type: 'WAIT_UNIT', unitId: unit.id },
      followUpCommand: null,
      summary: 'AI holding position',
    };
  }

  const plan = buildMoveThenActionPlan(
    obsState,
    config,
    unit,
    bestTile.coord,
    { type: 'WAIT_UNIT', unitId: unit.id },
    bestTile.score,
    'AI advancing formation'
  );
  return (
    plan ?? {
      unitId: unit.id,
      score: 0,
      firstCommand: { type: 'WAIT_UNIT', unitId: unit.id },
      followUpCommand: null,
      summary: 'AI holding position',
    }
  );
}
