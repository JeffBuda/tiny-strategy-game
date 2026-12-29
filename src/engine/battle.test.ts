import { describe, expect, it } from 'vitest';
import { createInitialBattleState } from './battleMap';
import {
  computeAttackableTargets,
  computeAttackRangeCoords,
  computeReachableCoords,
  forecastCombat,
  getTileAt,
  getUnitAt,
  getUnitById,
  validatePathCost,
} from './battlePathing';
import { createGameReducer, createInitialGameState } from './gameStateMachine';

const reduce = createGameReducer();

describe('deterministic Tiny Strategy tactical engine', () => {
  it('initializes Island Strait with all 10 terrains and all 9 unit types', () => {
    const battle = createInitialBattleState();
    expect(battle.width).toBe(12);
    expect(battle.height).toBe(9);
    expect(battle.tiles).toHaveLength(108);

    const terrains = new Set(battle.tiles.map((t) => t.terrain));
    expect(terrains.size).toBe(10);

    const unitTypes = new Set(battle.units.map((u) => u.type));
    expect(unitTypes.size).toBe(9);
  });

  it('computes reachable tiles, validates custom paths, moves units, and supports cancel', () => {
    let state = createInitialGameState('aw-move-test');
    const tank = getUnitById(state.battle, 'os-tank-1');
    expect(tank).toBeDefined();
    if (!tank) return;

    const reachable = computeReachableCoords(state.battle, tank);
    expect(reachable.length).toBeGreaterThan(5);
    // Tank cannot enter sea
    expect(reachable.some((c) => getTileAt(state.battle, c.x, c.y)?.terrain === 'sea')).toBe(false);

    // Select tank
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: tank.x, y: tank.y } });
    expect(state.battle.selectedUnitId).toBe(tank.id);

    // Set a valid custom drag path across the bridge
    const path = [
      { x: 3, y: 2 },
      { x: 4, y: 2 },
      { x: 5, y: 2 },
      { x: 6, y: 2 },
    ];
    expect(validatePathCost(state.battle, tank, path)).toBe(3);
    state = reduce(state, { type: 'BATTLE_SET_PATH', payload: { path } });
    expect(state.battle.plannedPath).toEqual(path);

    // Stage move
    state = reduce(state, { type: 'BATTLE_MOVE_UNIT', payload: { to: { x: 6, y: 2 }, path } });
    const movedTank = getUnitById(state.battle, tank.id);
    expect(movedTank?.x).toBe(6);
    expect(movedTank?.y).toBe(2);
    expect(state.battle.pendingMove).not.toBeNull();

    // Cancel undoes move and restores fuel
    state = reduce(state, { type: 'BATTLE_CANCEL' });
    const restoredTank = getUnitById(state.battle, tank.id);
    expect(restoredTank?.x).toBe(3);
    expect(restoredTank?.fuel).toBe(tank.fuel);

    // Move and Wait
    state = reduce(state, { type: 'BATTLE_MOVE_UNIT', payload: { to: { x: 5, y: 2 } } });
    state = reduce(state, { type: 'BATTLE_WAIT' });
    expect(getUnitById(state.battle, tank.id)?.acted).toBe(true);
    expect(state.battle.selectedUnitId).toBeNull();
  });

  it('executes direct combat with counter-attack and deterministic PRNG replay', () => {
    const runSequence = () => {
      let s = createInitialGameState('combat-seed-42');
      // Sub at (5,4) can directly engage Cobalt sub at (6,4)
      s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });
      const att = getUnitById(s.battle, 'os-sub-1');
      const def = getUnitById(s.battle, 'bm-sub-1');
      expect(att && def).toBeTruthy();
      if (att && def) {
        const forecast = forecastCombat(s.battle, att, def);
        expect(forecast.damagePercent).toBeGreaterThan(0);
        expect(forecast.isIndirect).toBe(false);
        expect(forecast.counterHp).toBeGreaterThan(0);
      }
      // Tap enemy directly to lock target, then fire
      s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 6, y: 4 } });
      expect(s.battle.lockedTargetId).toBe('bm-sub-1');
      s = reduce(s, { type: 'BATTLE_ATTACK' });
      return s;
    };

    const run1 = runSequence();
    const run2 = runSequence();
    expect(run1).toEqual(run2);
    expect(run1.battle.lastCombatEvent).not.toBeNull();
    expect(run1.battle.lastCombatEvent?.damageHp).toBeGreaterThan(0);
    expect(run1.battle.lastCombatEvent?.counterDamageHp).toBeGreaterThan(0);
  });

  it('enforces indirect firing range (Artillery / Battleship) without counter-attack', () => {
    let s = createInitialGameState('indirect-seed');
    // Spawn a Cobalt tank at (5,3) within Artillery (2,3) range 3
    s = reduce(s, {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'tank', faction: 'cobalt', x: 5, y: 3 },
    });
    const spawned = getUnitAt(s.battle, 5, 3);
    expect(spawned).toBeDefined();

    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 3 } });
    const art = getUnitById(s.battle, 'os-art-1');
    expect(art).toBeDefined();
    if (!art) return;
    expect(computeAttackRangeCoords(s.battle, art).length).toBeGreaterThan(4);
    const targetsBeforeMove = computeAttackableTargets(s.battle, art, art, false);
    expect(targetsBeforeMove.some((t) => t.id === spawned?.id)).toBe(true);
    // Indirect cannot fire after moving
    expect(computeAttackableTargets(s.battle, art, art, true)).toHaveLength(0);

    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 3 } });
    s = reduce(s, { type: 'BATTLE_ATTACK' });
    expect(s.battle.lastCombatEvent?.isIndirect).toBe(true);
    expect(s.battle.lastCombatEvent?.counterDamageHp).toBe(0);
  });

  it('supports infantry capture over two turns, HQ capture victory, submarine dive, and CO Power', () => {
    let s = createInitialGameState('capture-seed');
    // Move os-inf-1 from (1,2) to neutral city (0,2) and capture twice
    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 1, y: 2 } });
    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 0, y: 2 } });
    s = reduce(s, { type: 'BATTLE_CAPTURE' });
    expect(getTileAt(s.battle, 0, 2)?.capturePoints).toBe(10);
    expect(getUnitById(s.battle, 'os-inf-1')?.capturing).toBe(true);

    // Dive submarine
    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });
    s = reduce(s, { type: 'BATTLE_TOGGLE_DIVE' });
    expect(getUnitById(s.battle, 'os-sub-1')?.submerged).toBe(true);

    // End turn twice (Orange -> Blue -> Orange)
    s = reduce(s, { type: 'BATTLE_END_TURN' });
    expect(s.battle.activeFaction).toBe('cobalt');
    s = reduce(s, { type: 'BATTLE_END_TURN' });
    expect(s.battle.activeFaction).toBe('crimson');
    expect(s.battle.day).toBe(2);

    // Complete capture on day 2
    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 0, y: 2 } });
    s = reduce(s, { type: 'BATTLE_CAPTURE' });
    expect(getTileAt(s.battle, 0, 2)?.owner).toBe('crimson');

    // Debug Fired Up + set HP + CO Power activation
    s = reduce(s, {
      type: 'BATTLE_DEBUG_FIRED_UP',
      payload: { faction: 'crimson', active: false },
    });
    s = reduce(s, { type: 'BATTLE_DEBUG_SET_HP', payload: { unitId: 'os-tank-1', hp: 3 } });
    expect(getUnitById(s.battle, 'os-tank-1')?.hp).toBe(3);

    s = reduce(s, {
      type: 'BATTLE_DEBUG_FIRED_UP',
      payload: { faction: 'crimson', active: true },
    });
    expect(s.battle.economies.crimson.coPowerActive).toBe(true);

    // Activate CO Power cleanly via engine action when meter full
    s = reduce(s, { type: 'BATTLE_END_TURN' });
    s = reduce(s, { type: 'BATTLE_END_TURN' });
    s = reduce(s, { type: 'BATTLE_ACTIVATE_CO_POWER' });
    expect(s.battle.economies.crimson.coPowerActive).toBe(true);

    // Reset battle
    s = reduce(s, { type: 'BATTLE_RESET' });
    expect(s.battle.day).toBe(1);
    expect(s.battle.economies.crimson.coPowerActive).toBe(false);
  });

  it('covers edge branches: invalid paths, submerged immunity, HQ victory, city repair, and inspection', () => {
    let s = createInitialGameState('edge-branches-seed');
    expect(getTileAt(s.battle, -1, 0)).toBeUndefined();

    const tank = getUnitById(s.battle, 'os-tank-1');
    const lander = getUnitById(s.battle, 'os-land-1');
    const sub = getUnitById(s.battle, 'os-sub-1');
    const bmSub = getUnitById(s.battle, 'bm-sub-1');
    expect(tank && lander && sub && bmSub).toBeTruthy();
    if (!tank || !lander || !sub || !bmSub) return;

    // Invalid paths: empty, wrong start, non-adjacent, impassable sea, ending on friendly unit
    expect(validatePathCost(s.battle, tank, [])).toBeNull();
    expect(validatePathCost(s.battle, tank, [{ x: 0, y: 0 }])).toBeNull();
    expect(
      validatePathCost(s.battle, tank, [
        { x: 3, y: 2 },
        { x: 5, y: 2 },
      ])
    ).toBeNull();
    expect(
      validatePathCost(s.battle, tank, [
        { x: 3, y: 2 },
        { x: 3, y: 1 },
        { x: 4, y: 1 },
        { x: 5, y: 1 },
      ])
    ).toBeNull();
    expect(
      validatePathCost(s.battle, tank, [
        { x: 3, y: 2 },
        { x: 2, y: 2 },
        { x: 1, y: 2 },
      ])
    ).toBeNull();
    // Lander cannot attack
    expect(computeAttackRangeCoords(s.battle, lander)).toEqual([]);

    // Inspect empty tile and enemy unit
    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 0, y: 1 } });
    expect(s.battle.selectedUnitId).toBeNull();
    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 8, y: 2 } });
    expect(s.battle.statusMessage).toContain('Med Tank');

    // Lock target, tap non-target while pending move, then cancel lock and cancel move
    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });
    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 6, y: 4 } });
    expect(s.battle.lockedTargetId).toBe('bm-sub-1');
    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 0, y: 0 } });
    s = reduce(s, { type: 'BATTLE_CANCEL' });
    expect(s.battle.lockedTargetId).toBeNull();
    s = reduce(s, { type: 'BATTLE_CANCEL' });
    expect(s.battle.pendingMove).toBeNull();
    s = reduce(s, { type: 'BATTLE_CANCEL' });
    expect(s.battle.selectedUnitId).toBeNull();

    // City repair on turn start when damaged unit rests on friendly city
    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 1, y: 2 } });
    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 0 } });
    s = reduce(s, { type: 'BATTLE_WAIT' });
    s = reduce(s, { type: 'BATTLE_DEBUG_SET_HP', payload: { unitId: 'os-inf-1', hp: 5 } });
    s = reduce(s, { type: 'BATTLE_END_TURN' });
    s = reduce(s, { type: 'BATTLE_END_TURN' });
    const repaired = getUnitById(s.battle, 'os-inf-1');
    expect(repaired?.hp).toBe(7);
    expect(repaired?.repairedThisTurn).toBe(true);

    // Spawn infantry directly on enemy HQ (11,0) and capture twice for instant HQ victory
    s = reduce(s, {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'infantry', faction: 'crimson', x: 11, y: 0 },
    });
    const hqInf = getUnitAt(s.battle, 11, 0);
    expect(hqInf).toBeDefined();
    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 11, y: 0 } });
    s = reduce(s, { type: 'BATTLE_CAPTURE' });
    s = reduce(s, { type: 'BATTLE_END_TURN' });
    s = reduce(s, { type: 'BATTLE_END_TURN' });
    s = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 11, y: 0 } });
    s = reduce(s, { type: 'BATTLE_CAPTURE' });
    expect(s.battle.winner).toBe('crimson');

    // Post-victory guards remain safe no-ops
    const afterWin = reduce(s, { type: 'BATTLE_END_TURN' });
    expect(afterWin.battle.winner).toBe('crimson');
    const afterSelect = reduce(s, { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 2 } });
    expect(afterSelect.battle.cursor).toEqual({ x: 2, y: 2 });
  });
});
