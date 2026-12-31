import { describe, expect, it } from 'vitest';
import type { BattleUnit, GridCoord } from '@/engine/battle.types';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import type { GameAction, GameState } from '@/engine/gameStateMachine.types';
import { getTacticalConfig } from '@/engine/tacticsCatalog';
import { computeBattleStateHash, exportBattleReplayJson } from '@/engine/tacticsSession';
import {
  asTacticalState,
  canUnitCaptureAtPosition,
  canUnitFireSiloAtPosition,
  canUnitSupplyAtPosition,
  coordsEqual,
  findAttackableEnemies,
  findOnMapUnitAtCoord,
  findPropertyAtCoord,
  findUnitReachableTiles,
  findValidUnloadCoords,
  getOnMapUnits,
  getProducibleUnitsForProperty,
  isReadyActiveUnit,
} from '@/engine/tacticsSessionHelpers';
import {
  deserializeReplay,
  manhattanDistance,
  previewCombat,
  replay,
  type TacticalGameConfig,
  type TacticalGameState,
  type TacticalProperty,
} from '@/engine/tactics/index';
import {
  evaluateTutorialObjectives,
  getTutorialMission,
  TUTORIAL_MISSION_IDS,
  type TutorialMissionId,
} from '@/engine/tutorials/index';

const reduce = createGameReducer();
const CONFIG = getTacticalConfig();

function dispatch(state: GameState, action: GameAction): GameState {
  let next = reduce(state, action);
  if (next.tutorial.activePopupId !== null) {
    next = reduce(next, { type: 'TUTORIAL_DISMISS_POPUP' });
  }
  return next;
}

function selectUnit(state: GameState, unitId: string): GameState {
  const unit = state.battle.tactical.units[unitId];
  if (!unit || !isReadyActiveUnit(state.battle.tactical, unit)) return state;
  return dispatch(state, { type: 'BATTLE_SELECT_TILE', payload: unit.position });
}

function moveUnitTo(state: GameState, unitId: string, dest: GridCoord): GameState {
  const cur = selectUnit(state, unitId);
  const unit = cur.battle.tactical.units[unitId];
  if (!unit || coordsEqual(unit.position, dest)) return cur;
  return dispatch(cur, { type: 'BATTLE_MOVE_UNIT', payload: { to: dest } });
}

function getEnemyHq(state: GameState, config: TacticalGameConfig): GridCoord {
  const hq = Object.values(state.battle.tactical.properties).find(
    (p): p is TacticalProperty =>
      p !== undefined && p.owner !== 'p1' && Boolean(config.terrain[p.type]?.isHQ)
  );
  return hq?.position ?? { x: state.battle.tactical.map.width - 1, y: 0 };
}

function findBestAttackFromReachable(
  state: GameState,
  unit: BattleUnit,
  reachable: readonly GridCoord[],
  config: TacticalGameConfig
): { readonly from: GridCoord; readonly defenderId: string; readonly score: number } | null {
  const spec = config.units[unit.type];
  if (!spec?.range) return null;
  const visibleEnemies = findAttackableEnemies(state.battle.tactical, unit.id, config);
  const tac = asTacticalState(state.battle.tactical);
  const allVisibleEnemies = getOnMapUnits(state.battle.tactical).filter((u) => u.owner !== 'p1');
  if (visibleEnemies.length === 0 && allVisibleEnemies.length === 0) return null;

  const attackTiles = spec.canMoveAndFire ? reachable : [unit.position];
  const [minR, maxR] = spec.range;

  let best: {
    readonly from: GridCoord;
    readonly defenderId: string;
    readonly score: number;
  } | null = null;

  for (const tile of attackTiles) {
    const sim: TacticalGameState = coordsEqual(tile, unit.position)
      ? tac
      : { ...tac, units: { ...tac.units, [unit.id]: { ...unit, position: tile } } };
    const candidates = findAttackableEnemies(sim, unit.id, config);
    for (const { unit: enemy } of candidates) {
      const dist = manhattanDistance(tile, enemy.position);
      if (dist < minR || dist > maxR) continue;
      const preview = previewCombat(sim, config, unit.id, enemy.id);
      if (!preview.canAttack || preview.expectedAttackerDamage <= 0) continue;
      const enemyCost = config.units[enemy.type]?.cost ?? 5000;
      const myCost = config.units[unit.type]?.cost ?? 5000;
      const dmgVal = (Math.min(enemy.hp, preview.expectedAttackerDamage) / 100) * enemyCost;
      const counterVal = preview.willCounter
        ? (Math.min(unit.hp, preview.expectedCounterDamage) / 100) * myCost * 0.7
        : 0;
      const killBonus = preview.expectedAttackerDamage >= enemy.hp ? enemyCost * 0.6 + 2000 : 0;
      const score = dmgVal * 1.4 + killBonus - counterVal;
      if (!best || score > best.score) {
        best = { from: tile, defenderId: enemy.id, score };
      }
    }
  }
  return best;
}

function pickNearestTile(
  tiles: readonly GridCoord[],
  goal: GridCoord,
  state: GameState,
  config: TacticalGameConfig
): GridCoord | null {
  let best: GridCoord | null = null;
  let bestScore = -Infinity;
  for (const tile of tiles) {
    const terrainId = state.battle.tactical.map.tiles[tile.y]?.[tile.x] ?? 'plain';
    const stars = config.terrain[terrainId]?.defenseStars ?? 0;
    const score = -manhattanDistance(tile, goal) * 10 + stars;
    if (score > bestScore) {
      bestScore = score;
      best = tile;
    }
  }
  return best;
}

function executeOpeningObjectiveScript(state: GameState, missionId: TutorialMissionId): GameState {
  let cur = state;

  if (missionId === 'mission-01-boots-and-steel') {
    cur = moveUnitTo(cur, 'm1_p1_inf_1', { x: 3, y: 0 });
    cur = dispatch(cur, { type: 'BATTLE_CAPTURE' });
    return cur;
  }

  if (missionId === 'mission-02-high-ground') {
    // Climb mountain (3,0) with anti-armor squad to reveal across the river
    cur = moveUnitTo(cur, 'm2_p1_mech', { x: 3, y: 0 });
    cur = dispatch(cur, { type: 'BATTLE_WAIT' });
    // Scout advances to bridge to expose enemy armor
    cur = moveUnitTo(cur, 'm2_p1_scout', { x: 4, y: 2 });
    cur = dispatch(cur, { type: 'BATTLE_WAIT' });
    // Indirect fire from stationary SP Artillery at (3,2) onto tank at (5,2)
    cur = selectUnit(cur, 'm2_p1_arty');
    cur = dispatch(cur, { type: 'BATTLE_ATTACK', payload: { targetId: 'm2_p2_tank' } });
    // Indirect fire from stationary Rocket Artillery at (1,2) onto tank at (5,2)
    if (cur.battle.tactical.units.m2_p2_tank) {
      cur = selectUnit(cur, 'm2_p1_rocket');
      cur = dispatch(cur, { type: 'BATTLE_ATTACK', payload: { targetId: 'm2_p2_tank' } });
    }
    return cur;
  }

  if (missionId === 'mission-03-supply-and-armor') {
    // Deploy a Main Battle Tank at Factory (1,0)
    cur = dispatch(cur, { type: 'BATTLE_SELECT_TILE', payload: { x: 1, y: 0 } });
    cur = dispatch(cur, {
      type: 'BATTLE_PRODUCE_UNIT',
      payload: { factoryId: 'm3_p1_fac', unitType: 'main_battle_tank' },
    });
    // Drive Supply Truck next to Heavy Tank (2,2) and Supply
    cur = moveUnitTo(cur, 'm3_p1_truck', { x: 2, y: 2 });
    if (canUnitSupplyAtPosition(cur.battle.tactical, 'm3_p1_truck', CONFIG)) {
      cur = dispatch(cur, { type: 'BATTLE_SUPPLY' });
    } else {
      cur = dispatch(cur, { type: 'BATTLE_WAIT' });
    }
    return cur;
  }

  if (missionId === 'mission-04-sky-shield-silos') {
    // Infantry moves onto Silo (2,0) and launches at Cobalt cluster (6,2)
    cur = moveUnitTo(cur, 'm4_p1_inf', { x: 2, y: 0 });
    cur = dispatch(cur, { type: 'BATTLE_START_SILO' });
    cur = dispatch(cur, { type: 'BATTLE_CONFIRM_SILO', payload: { targetCoord: { x: 7, y: 2 } } });
    // SAM Battery at (2,2) fires stationary at Attack Copter (6,2) (dist 4, in range 3-5)
    if (cur.battle.tactical.units.m4_p2_acopter) {
      cur = selectUnit(cur, 'm4_p1_sam');
      cur = dispatch(cur, { type: 'BATTLE_ATTACK', payload: { targetId: 'm4_p2_acopter' } });
    }
    return cur;
  }

  if (missionId === 'mission-05-air-superiority') {
    // Cloak Stealth Multirole
    cur = selectUnit(cur, 'm5_p1_stealth');
    cur = dispatch(cur, { type: 'BATTLE_TOGGLE_STEALTH' });
    // Fly Strategic Airlifter east along the road (y=3) and unload its Main Battle Tank
    cur = moveUnitTo(cur, 'm5_p1_stratair', { x: 6, y: 3 });
    const unloadTiles = findValidUnloadCoords(
      cur.battle.tactical,
      'm5_p1_stratair',
      'm5_p1_cargo_tank',
      CONFIG
    );
    const dropTile = unloadTiles.find((c) => c.x === 7 && c.y === 3) ?? unloadTiles.at(0);
    if (dropTile) {
      cur = dispatch(cur, {
        type: 'BATTLE_START_UNLOAD',
        payload: { cargoUnitId: 'm5_p1_cargo_tank' },
      });
      cur = dispatch(cur, {
        type: 'BATTLE_UNLOAD_UNIT',
        payload: { cargoUnitId: 'm5_p1_cargo_tank', destination: dropTile },
      });
    }
    // Fly Tactical Airlifter near enemy HQ / road and unload Infantry
    cur = moveUnitTo(cur, 'm5_p1_tacair', { x: 7, y: 4 });
    const infDrops = findValidUnloadCoords(
      cur.battle.tactical,
      'm5_p1_tacair',
      'm5_p1_cargo_inf',
      CONFIG
    );
    if (infDrops[0]) {
      cur = dispatch(cur, {
        type: 'BATTLE_START_UNLOAD',
        payload: { cargoUnitId: 'm5_p1_cargo_inf' },
      });
      cur = dispatch(cur, {
        type: 'BATTLE_UNLOAD_UNIT',
        payload: { cargoUnitId: 'm5_p1_cargo_inf', destination: infDrops[0] },
      });
    }
    return cur;
  }

  if (missionId === 'mission-06-amphibious-assault') {
    // Submerge Attack Submarine
    cur = selectUnit(cur, 'm6_p1_sub');
    cur = dispatch(cur, { type: 'BATTLE_TOGGLE_SUBMERGE' });
    // Sail Amphibious Lander onto Shoal (8,0) and unload Infantry + Tank onto city (9,0)
    cur = moveUnitTo(cur, 'm6_p1_lander', { x: 8, y: 0 });
    const infDrops = findValidUnloadCoords(
      cur.battle.tactical,
      'm6_p1_lander',
      'm6_p1_cargo_inf',
      CONFIG
    );
    if (infDrops[0]) {
      cur = dispatch(cur, {
        type: 'BATTLE_START_UNLOAD',
        payload: { cargoUnitId: 'm6_p1_cargo_inf' },
      });
      cur = dispatch(cur, {
        type: 'BATTLE_UNLOAD_UNIT',
        payload: { cargoUnitId: 'm6_p1_cargo_inf', destination: infDrops[0] },
      });
    }
    return cur;
  }

  // Mission 7: Combined Arms Graduation
  // Produce an Attack Copter at Airport (0,1) immediately with starting 10,000 funds
  cur = dispatch(cur, { type: 'BATTLE_SELECT_TILE', payload: { x: 0, y: 1 } });
  cur = dispatch(cur, {
    type: 'BATTLE_PRODUCE_UNIT',
    payload: { factoryId: 'm7_p1_air', unitType: 'attack_copter' },
  });
  // Fly Heavy Tiltrotor across the southern sea toward (7,4) to safely drop squads on Cobalt's flank
  cur = moveUnitTo(cur, 'm7_p1_tilt', { x: 7, y: 4 });
  const cargoIds = [...(cur.battle.tactical.units.m7_p1_tilt?.loadedUnitIds ?? [])];
  for (const cid of cargoIds) {
    const drops = findValidUnloadCoords(cur.battle.tactical, 'm7_p1_tilt', cid, CONFIG);
    const preferred = drops.find((c) => c.x === 8 && c.y === 4) ?? drops.at(0);
    if (preferred) {
      cur = dispatch(cur, { type: 'BATTLE_START_UNLOAD', payload: { cargoUnitId: cid } });
      cur = dispatch(cur, {
        type: 'BATTLE_UNLOAD_UNIT',
        payload: { cargoUnitId: cid, destination: preferred },
      });
    }
  }
  // Infantry moves to Silo (4,4) on turn 1 or neutral city (3,4) to capture
  cur = moveUnitTo(cur, 'm7_p1_inf', { x: 3, y: 4 });
  if (canUnitCaptureAtPosition(cur.battle.tactical, 'm7_p1_inf', CONFIG)) {
    cur = dispatch(cur, { type: 'BATTLE_CAPTURE' });
  }
  return cur;
}

function produceReinforcements(state: GameState): GameState {
  let cur = state;
  const enemyHasAir = getOnMapUnits(cur.battle.tactical).some(
    (u) => u.owner !== 'p1' && CONFIG.units[u.type]?.domain === 'air'
  );
  const preferredOrder = enemyHasAir
    ? ['mobile_aa', 'attack_copter', 'main_battle_tank', 'heavy_tank', 'infantry_squad']
    : ['attack_copter', 'heavy_tank', 'main_battle_tank', 'infantry_squad', 'guided_destroyer'];

  for (const prop of Object.values(cur.battle.tactical.properties)) {
    if (prop?.owner !== 'p1') continue;
    if (findOnMapUnitAtCoord(cur.battle.tactical, prop.position) !== null) continue;
    const producible = getProducibleUnitsForProperty(cur.battle.tactical, prop.id, CONFIG);
    if (producible.length === 0) continue;
    const funds = cur.battle.tactical.funds.p1;
    const pickType = preferredOrder.find((t) => {
      const spec = CONFIG.units[t];
      return producible.includes(t) && spec !== undefined && spec.cost <= funds;
    });
    if (!pickType) continue;
    cur = dispatch(cur, { type: 'BATTLE_SELECT_TILE', payload: prop.position });
    cur = dispatch(cur, {
      type: 'BATTLE_PRODUCE_UNIT',
      payload: { factoryId: prop.id, unitType: pickType },
    });
  }
  return cur;
}

function playHumanTurnOrders(state: GameState, holdMountainUnitId: string | null): GameState {
  let cur = state;
  const enemyHq = getEnemyHq(cur, CONFIG);

  const readyUnits = getOnMapUnits(cur.battle.tactical).filter((u) =>
    isReadyActiveUnit(cur.battle.tactical, u)
  );

  for (const snapUnit of readyUnits) {
    if (cur.battle.tactical.winState.isGameOver) return cur;
    const unit = cur.battle.tactical.units[snapUnit.id];
    if (!unit || !isReadyActiveUnit(cur.battle.tactical, unit)) continue;

    // Keep designated mountain spotter on its ridge while spotting for indirect fire
    if (
      holdMountainUnitId === unit.id &&
      cur.battle.tactical.map.tiles[unit.position.y]?.[unit.position.x] === 'mountain'
    ) {
      cur = selectUnit(cur, unit.id);
      cur = dispatch(cur, { type: 'BATTLE_WAIT' });
      continue;
    }

    // 1. Unload any remaining transport cargo when adjacent valid tile exists
    if (unit.loadedUnitIds.length > 0) {
      const reachable = findUnitReachableTiles(cur.battle.tactical, unit.id, CONFIG);
      const nearestToHq = pickNearestTile(reachable, enemyHq, cur, CONFIG);
      if (nearestToHq && !coordsEqual(nearestToHq, unit.position)) {
        cur = moveUnitTo(cur, unit.id, nearestToHq);
      } else {
        cur = selectUnit(cur, unit.id);
      }
      const afterMove = cur.battle.tactical.units[unit.id];
      if (afterMove && !afterMove.hasActed) {
        const cargoId = afterMove.loadedUnitIds[0];
        if (cargoId) {
          const drops = findValidUnloadCoords(cur.battle.tactical, unit.id, cargoId, CONFIG);
          if (drops[0]) {
            cur = dispatch(cur, { type: 'BATTLE_START_UNLOAD', payload: { cargoUnitId: cargoId } });
            cur = dispatch(cur, {
              type: 'BATTLE_UNLOAD_UNIT',
              payload: { cargoUnitId: cargoId, destination: drops[0] },
            });
          }
        }
      }
      if (cur.battle.tactical.pendingAction !== null) {
        cur = dispatch(cur, { type: 'BATTLE_WAIT' });
      }
      continue;
    }

    const spec = CONFIG.units[unit.type];
    const reachable = findUnitReachableTiles(cur.battle.tactical, unit.id, CONFIG);

    // 2. If capturer is standing on enemy HQ or can reach enemy HQ, capture immediately!
    if (spec?.canCapture) {
      const curProp = findPropertyAtCoord(cur.battle.tactical, unit.position);
      if (curProp && curProp.owner !== 'p1' && CONFIG.terrain[curProp.type]?.capturable) {
        cur = selectUnit(cur, unit.id);
        cur = dispatch(cur, { type: 'BATTLE_CAPTURE' });
        continue;
      }
      if (reachable.some((c) => coordsEqual(c, enemyHq))) {
        cur = moveUnitTo(cur, unit.id, enemyHq);
        if (canUnitCaptureAtPosition(cur.battle.tactical, unit.id, CONFIG)) {
          cur = dispatch(cur, { type: 'BATTLE_CAPTURE' });
          continue;
        }
      }
      // Capture any reachable unowned property if no attack available
      const capturableTile = reachable.find((c) => {
        const p = findPropertyAtCoord(cur.battle.tactical, c);
        return p !== null && p.owner !== 'p1' && Boolean(CONFIG.terrain[p.type]?.capturable);
      });
      if (capturableTile) {
        cur = moveUnitTo(cur, unit.id, capturableTile);
        if (canUnitCaptureAtPosition(cur.battle.tactical, unit.id, CONFIG)) {
          cur = dispatch(cur, { type: 'BATTLE_CAPTURE' });
          continue;
        }
      }
    }

    // 3. Fire an unspent silo if reachable
    if (spec?.canCapture) {
      const siloTile = reachable.find((c) => {
        const p = findPropertyAtCoord(cur.battle.tactical, c);
        return p !== null && Boolean(CONFIG.terrain[p.type]?.isSilo) && !p.siloSpent;
      });
      if (siloTile) {
        cur = moveUnitTo(cur, unit.id, siloTile);
        if (canUnitFireSiloAtPosition(cur.battle.tactical, unit.id, CONFIG)) {
          const enemy = getOnMapUnits(cur.battle.tactical).find((u) => u.owner !== 'p1');
          cur = dispatch(cur, { type: 'BATTLE_START_SILO' });
          cur = dispatch(cur, {
            type: 'BATTLE_CONFIRM_SILO',
            payload: { targetCoord: enemy?.position ?? enemyHq },
          });
          continue;
        }
      }
    }

    // 4. Execute best attack if an enemy is in range
    const bestAttack = findBestAttackFromReachable(cur, unit, reachable, CONFIG);
    if (bestAttack && bestAttack.score > -2000) {
      cur = moveUnitTo(cur, unit.id, bestAttack.from);
      if (cur.battle.tactical.units[unit.id] && !cur.battle.tactical.units[unit.id]?.hasActed) {
        cur = dispatch(cur, {
          type: 'BATTLE_ATTACK',
          payload: { targetId: bestAttack.defenderId },
        });
      }
      if (cur.battle.tactical.pendingAction !== null) {
        cur = dispatch(cur, { type: 'BATTLE_WAIT' });
      }
      continue;
    }

    // 5. Advance toward closest enemy (or enemy HQ / unexplored forest in FoW)
    const enemies = getOnMapUnits(cur.battle.tactical).filter((u) => u.owner !== 'p1');
    // For combat units, advance toward nearest enemy (or HQ if none)
    let goal = enemyHq;
    if (!spec?.canCapture && enemies.length > 0) {
      // Pick closest enemy (using real positions only for movement direction when all visible or hunting)
      let bestDist = Infinity;
      for (const e of enemies) {
        const d = manhattanDistance(unit.position, e.position);
        if (d < bestDist) {
          bestDist = d;
          goal = e.position;
        }
      }
    }
    const moveDest = pickNearestTile(reachable, goal, cur, CONFIG);
    if (moveDest && !coordsEqual(moveDest, unit.position)) {
      cur = moveUnitTo(cur, unit.id, moveDest);
      // In FoW, moving may reveal an enemy right next to us—check for immediate opportunistic attack!
      const afterMove = cur.battle.tactical.units[unit.id];
      if (afterMove && !afterMove.hasActed) {
        const postAttacks = findAttackableEnemies(cur.battle.tactical, unit.id, CONFIG);
        if (postAttacks.length > 0 && spec?.canMoveAndFire) {
          cur = dispatch(cur, {
            type: 'BATTLE_ATTACK',
            payload: { targetId: postAttacks[0].unit.id },
          });
        }
      }
      if (cur.battle.tactical.pendingAction !== null) {
        cur = dispatch(cur, { type: 'BATTLE_WAIT' });
      }
    } else {
      cur = selectUnit(cur, unit.id);
      cur = dispatch(cur, { type: 'BATTLE_WAIT' });
    }
  }

  // Produce reinforcements from open factories/airports/ports
  if (!cur.battle.tactical.winState.isGameOver) {
    cur = produceReinforcements(cur);
  }
  return cur;
}

describe('7-Mission Tutorial Campaign Playthrough Solvers (UI Actions)', () => {
  it.each(TUTORIAL_MISSION_IDS)(
    'completes every objective and wins %s legitimately through UI reducer actions',
    (missionId) => {
      const mission = getTutorialMission(missionId);
      let state = createInitialGameState(`tutorial-solver-${mission.order}`);
      state = dispatch(state, { type: 'TUTORIAL_START_MISSION', payload: { missionId } });
      expect(state.tutorial.activeMissionId).toBe(missionId);
      expect(state.tutorial.briefingOpen).toBe(true);

      state = dispatch(state, { type: 'TUTORIAL_DISMISS_BRIEFING' });
      expect(state.tutorial.briefingOpen).toBe(false);

      // Turn 1 opening script guarantees every mission-specific learning objective is demonstrated
      state = executeOpeningObjectiveScript(state, missionId);

      const holdMountainUnitId = missionId === 'mission-02-high-ground' ? 'm2_p1_mech' : null;
      const maxTurns = 22;
      for (
        let turn = 1;
        turn <= maxTurns && !state.battle.tactical.winState.isGameOver;
        turn += 1
      ) {
        state = playHumanTurnOrders(state, holdMountainUnitId);
        if (state.battle.tactical.winState.isGameOver) break;

        state = dispatch(state, { type: 'BATTLE_END_TURN' });
        if (state.battle.tactical.winState.isGameOver) break;

        // Run the real AI opponent turn cleanly via UI skip action
        if (state.battle.controllers[state.battle.tactical.activePlayerId].kind === 'ai') {
          state = dispatch(state, { type: 'BATTLE_SKIP_AI_TURN' });
        }
      }

      expect(state.battle.tactical.winState.isGameOver).toBe(true);
      expect(state.battle.tactical.winState.winner).toBe('p1');

      const evaluation = evaluateTutorialObjectives(mission, state.battle);
      expect(evaluation.objectives.filter((o) => !o.completed).map((o) => o.id)).toEqual([]);
      expect(evaluation.allCompleted).toBe(true);
      expect(state.tutorial.completedMissionIds).toContain(missionId);

      // Replay hash integrity check
      const replayJson = exportBattleReplayJson(state.battle);
      const parsed = deserializeReplay(replayJson, CONFIG);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        const replayed = replay(parsed.initialState, parsed.commands, CONFIG);
        expect(replayed.isValid).toBe(true);
        expect(replayed.finalHash).toBe(computeBattleStateHash(state.battle));
      }
    },
    60_000
  );
});
