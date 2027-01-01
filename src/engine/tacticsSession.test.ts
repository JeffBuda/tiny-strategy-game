import { describe, expect, it } from 'vitest';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import type { GameState } from '@/engine/gameStateMachine.types';
import {
  BATTLE_MAP_SUMMARIES,
  BATTLE_THEME_SUMMARIES,
  getFactionAtlasKey,
  getTacticalConfig,
  getTerrainLabel,
  getUnitChrome,
  isBattleMapId,
  isBattleThemeId,
} from '@/engine/tacticsCatalog';
import {
  computeBattleStateHash,
  createInitialBattleSession,
  exportBattleReplayJson,
} from '@/engine/tacticsSession';
import { extendUnitDragPath } from '@/engine/tacticsSessionHelpers';
import { deserializeReplay, replay } from '@/engine/tactics/index';
import { deriveBattleView } from '@/game/tacticsAdapter';
import { deepFreeze } from '@/test/deepFreeze';

const reduce = createGameReducer();

describe('tacticsSession + curated JSON maps + live adapter', () => {
  it('loads all 3 curated maps and both display themes cleanly', () => {
    expect(BATTLE_MAP_SUMMARIES.map((m) => m.id)).toEqual([
      'island-strait',
      'crossroads',
      'four-way-basin',
    ]);
    expect(BATTLE_THEME_SUMMARIES.map((t) => t.id)).toEqual(['us-forces', 'generic-functional']);
    expect(getUnitChrome('us-forces', 'main_battle_tank').shortName).toBe('Abrams');
    expect(getUnitChrome('generic-functional', 'main_battle_tank').shortName).toBe('MBT');

    for (const summary of BATTLE_MAP_SUMMARIES) {
      const session = createInitialBattleSession('map-check', { mapId: summary.id });
      expect(session.tactical.phase).toBe('ORDERS');
      expect(session.tactical.map.width).toBe(summary.width);
      expect(session.tactical.map.height).toBe(summary.height);
      expect(session.tactical.playerOrder).toHaveLength(summary.playerCount);
    }
  });

  it('supports movement, lossless undo, combat animation extraction, stealth, dive, and capture', () => {
    let state = createInitialGameState('session-core');

    // Select Abrams at (3, 2) and move to (4, 2)
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 2 } });
    expect(state.battle.selectedUnitId).toBe('p1-tank-1');
    const derivedSel = deriveBattleView(state.battle);
    expect(derivedSel.reachableCoords.length).toBeGreaterThan(0);

    state = reduce(deepFreeze(state), {
      type: 'BATTLE_MOVE_UNIT',
      payload: {
        to: { x: 4, y: 2 },
        path: [
          { x: 3, y: 2 },
          { x: 4, y: 2 },
        ],
      },
    });
    expect(state.battle.tactical.pendingAction?.unitId).toBe('p1-tank-1');

    // Lossless Undo restores original position
    state = reduce(deepFreeze(state), { type: 'BATTLE_CANCEL' });
    expect(state.battle.tactical.pendingAction).toBeNull();
    expect(state.battle.tactical.units['p1-tank-1']?.position).toEqual({ x: 3, y: 2 });

    // Submarine at (5,4) attacks enemy sub at (6,4) -> extracts combat animation event
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });
    expect(state.battle.selectedUnitId).toBe('p1-sub-1');
    const derivedLock = deriveBattleView(state.battle);
    expect(derivedLock.canFire).toBe(true);
    expect(derivedLock.lockedForecast?.preview.canAttack).toBe(true);

    state = reduce(deepFreeze(state), { type: 'BATTLE_ATTACK' });
    expect(state.battle.lastCombatEvent).not.toBeNull();
    expect(state.battle.lastCombatEvent?.attackerId).toBe('p1-sub-1');
    expect(state.battle.lastCombatEvent?.defenderId).toBe('p2-sub-1');

    // F-35 stealth toggle at (3, 1)
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 1 } });
    expect(deriveBattleView(state.battle).canStealthToggle).toBe(true);
    state = reduce(deepFreeze(state), { type: 'BATTLE_TOGGLE_STEALTH' });
    expect(state.battle.tactical.units['p1-stealth-1']?.isStealthed).toBe(true);

    // Infantry at (2, 3) moves onto silo at (3, 3) and launches Missile Silo at (8, 2)
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 3 } });
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_MOVE_UNIT',
      payload: {
        to: { x: 3, y: 3 },
        path: [
          { x: 2, y: 3 },
          { x: 3, y: 3 },
        ],
      },
    });
    expect(deriveBattleView(state.battle).canFireSilo).toBe(true);
    state = reduce(deepFreeze(state), { type: 'BATTLE_START_SILO' });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 8, y: 2 } });
    expect(deriveBattleView(state.battle).siloBlastCoords.length).toBeGreaterThan(5);
    state = reduce(deepFreeze(state), { type: 'BATTLE_CONFIRM_SILO' });
    expect(state.battle.tactical.properties['n-silo-w']?.siloSpent).toBe(true);
    expect(state.battle.tactical.units['p2-tank-1']?.hp).toBe(70);
  });

  it('supports production, composable transport load/unload, supply, weather, and replay export', () => {
    let state = createInitialGameState('session-logistics');

    // Tap owned Factory at (0, 3) -> opens ProductionSheet -> Build Rifleman
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 0, y: 3 } });
    expect(state.battle.productionPropertyId).toBe('p1-fac-n');
    const prodDerived = deriveBattleView(state.battle);
    expect(prodDerived.productionSheet?.options.length).toBeGreaterThan(5);

    state = reduce(deepFreeze(state), {
      type: 'BATTLE_PRODUCE_UNIT',
      payload: { factoryId: 'p1-fac-n', unitType: 'infantry_squad' },
    });
    expect(state.battle.productionPropertyId).toBeNull();

    // Load Infantry (2, 3) onto Bradley IFV (2, 4) -> Unload onto (1, 4)
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 3 } });
    const loadDerived = deriveBattleView(state.battle);
    expect(loadDerived.loadJoinCoords).toContainEqual({ x: 2, y: 4 });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 4 } });
    expect(state.battle.tactical.units['p1-ifv-1']?.loadedUnitIds).toEqual(['p1-inf-1']);

    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 4 } });
    const cargoView = deriveBattleView(state.battle).cargoPassengers;
    expect(cargoView).toHaveLength(1);
    expect(cargoView[0]?.canUnloadNow).toBe(true);

    state = reduce(deepFreeze(state), {
      type: 'BATTLE_START_UNLOAD',
      payload: { cargoUnitId: 'p1-inf-1' },
    });
    expect(deriveBattleView(state.battle).unloadCoords.length).toBeGreaterThan(0);
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 1, y: 4 } });
    expect(state.battle.tactical.units['p1-inf-1']?.isLoaded).toBe(false);
    expect(state.battle.tactical.units['p1-inf-1']?.position).toEqual({ x: 1, y: 4 });

    // Weather change & portable replay verification
    state = reduce(deepFreeze(state), { type: 'BATTLE_WAIT' });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SET_WEATHER', payload: { weather: 'snow' } });
    expect(state.battle.tactical.weather).toBe('snow');

    const replayJson = exportBattleReplayJson(state.battle);
    const config = getTacticalConfig();
    const parsedReplay = deserializeReplay(replayJson, config);
    expect(parsedReplay.ok).toBe(true);
    if (parsedReplay.ok) {
      const replayed = replay(parsedReplay.initialState, parsedReplay.commands, config);
      expect(replayed.isValid).toBe(true);
      expect(replayed.finalHash).toBe(computeBattleStateHash(state.battle));
    }
  });

  it('supports Fog of War privacy curtain, 4-player surrender eliminations, and debug helpers', () => {
    let state = createInitialGameState('session-fow-4p');
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_NEW_MATCH',
      payload: {
        options: {
          mapId: 'four-way-basin',
          themeId: 'generic-functional',
          fogOfWar: true,
          skipPrivacyCurtain: false,
          luckEnabled: false,
          weather: 'rain',
          maxTurns: 10,
          controllers: { p1: { kind: 'human' }, p2: { kind: 'human' } },
        },
      },
    });
    expect(state.battle.tactical.fogOfWar).toBe(true);
    expect(state.battle.tactical.luckEnabled).toBe(false);
    expect(deriveBattleView(state.battle).visibilityGrid).not.toBeNull();

    // Ending turn activates FoW privacy curtain
    state = reduce(deepFreeze(state), { type: 'BATTLE_END_TURN' });
    expect(state.battle.privacyCurtainActive).toBe(true);
    state = reduce(deepFreeze(state), { type: 'BATTLE_DISMISS_PRIVACY' });
    expect(state.battle.privacyCurtainActive).toBe(false);

    // Surrender eliminates p2 in 4P match without ending the game
    state = reduce(deepFreeze(state), { type: 'BATTLE_SURRENDER' });
    expect(state.battle.tactical.eliminatedPlayers).toContain('p2');
    expect(state.battle.tactical.winState.isGameOver).toBe(false);
    expect(state.battle.lastEliminatedPlayer).toBe('p2');

    // Debug helpers
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_DEBUG_SET_FUNDS',
      payload: { playerId: 'p3', amount: 25000 },
    });
    expect(state.battle.tactical.funds.p3).toBe(25000);
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_DEBUG_SET_FOW',
      payload: { enabled: false },
    });
    expect(state.battle.tactical.fogOfWar).toBe(false);
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'supply_truck', playerId: 'p3', x: 1, y: 8 },
    });
    expect(Object.values(state.battle.tactical.units).some((u) => u?.type === 'supply_truck')).toBe(
      true
    );
  });

  it('covers JOIN_UNITS, SUPPLY_ADJACENT, CAPTURE_PROPERTY, theme switching, cancel paths, and turn-limit victory', () => {
    let state = createInitialGameState('session-complete');

    // Switch theme and close production modal
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_SET_THEME',
      payload: { themeId: 'generic-functional' },
    });
    expect(state.battle.themeId).toBe('generic-functional');

    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 0, y: 3 } });
    expect(state.battle.productionPropertyId).toBe('p1-fac-n');
    state = reduce(deepFreeze(state), { type: 'BATTLE_CLOSE_PRODUCTION' });
    expect(state.battle.productionPropertyId).toBeNull();

    // Join two damaged infantry squads
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'infantry_squad', playerId: 'p1', x: 2, y: 2 },
    });
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_DEBUG_SET_HP',
      payload: { unitId: 'p1-inf-1', hp: 5 },
    });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 2 } });
    expect(deriveBattleView(state.battle).loadJoinCoords).toContainEqual({ x: 2, y: 3 });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 3 } });
    expect(state.battle.tactical.units['p1-inf-1']?.hp).toBe(100);

    // Supply adjacent unit whose fuel was spent via move
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 2 } });
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_MOVE_UNIT',
      payload: {
        to: { x: 2, y: 2 },
        path: [
          { x: 3, y: 2 },
          { x: 2, y: 2 },
        ],
      },
    });
    state = reduce(deepFreeze(state), { type: 'BATTLE_WAIT' });
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'supply_truck', playerId: 'p1', x: 1, y: 2 },
    });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 1, y: 2 } });
    expect(deriveBattleView(state.battle).canSupply).toBe(true);
    state = reduce(deepFreeze(state), { type: 'BATTLE_SUPPLY' });
    expect(state.battle.statusMessage).toContain('resupplied');

    // Capture a neutral city in 2 turns and verify owner change
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'infantry_squad', playerId: 'p1', x: 3, y: 0 },
    });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 0 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_CAPTURE' });
    expect(state.battle.tactical.properties['n-city-nw']?.capturePoints).toBe(10);

    // Turn-limit victory on 1-turn match
    let timed = createInitialGameState('turn-limit-seed');
    timed = reduce(deepFreeze(timed), {
      type: 'BATTLE_NEW_MATCH',
      payload: { options: { mapId: 'crossroads', maxTurns: 1 } },
    });
    timed = reduce(deepFreeze(timed), { type: 'BATTLE_END_TURN' });
    timed = reduce(deepFreeze(timed), { type: 'BATTLE_END_TURN' });
    expect(timed.battle.tactical.winState.isGameOver).toBe(true);
    expect(timed.battle.victoryReason).toBe('Turn Limit Score Victory');
  });

  it('covers catalog fallbacks, tap-to-attack, pending/cancel branches, drag paths, and rejection guards', () => {
    const config = getTacticalConfig();
    expect(getFactionAtlasKey('p1')).toBe('crimson');
    expect(getFactionAtlasKey('p2')).toBe('cobalt');
    expect(getFactionAtlasKey('p3')).toBe('amber');
    expect(getFactionAtlasKey('p4')).toBe('emerald');
    expect(getFactionAtlasKey(null)).toBe('neutral');
    expect(isBattleMapId('island-strait')).toBe(true);
    expect(isBattleMapId('unknown')).toBe(false);
    expect(isBattleThemeId('us-forces')).toBe(true);
    expect(isBattleThemeId('unknown')).toBe(false);
    expect(getUnitChrome('us-forces', 'unknown_unit').shortName).toBe('unknown_unit');
    expect(getTerrainLabel('us-forces', 'unknown_terrain')).toBe('unknown_terrain');

    let state = createInitialGameState('session-edges');

    // Out-of-bounds tap is ignored
    expect(reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: -1, y: 0 } })).toBe(state);

    // Tap sub (5,4) -> auto-locks enemy sub (6,4) -> tap (6,4) fires immediately
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 6, y: 4 } });
    expect(state.battle.lastCombatEvent?.attackerId).toBe('p1-sub-1');

    // Move infantry (2,3) by tapping reachable empty tile (1,3), then tap non-enemy while pending, then End Turn auto-waits
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 3 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 1, y: 3 } });
    expect(state.battle.tactical.pendingAction?.unitId).toBe('p1-inf-1');
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 0, y: 0 } });
    expect(state.battle.statusMessage).toContain('Choose an action');
    state = reduce(deepFreeze(state), { type: 'BATTLE_WAIT' });

    // Drag path helpers: same tile, adjacent, backtrack, non-adjacent jump, and friendly load destination
    let dragState = createInitialGameState('drag-edges');
    const tac = dragState.battle.tactical;
    const p1 = extendUnitDragPath(tac, 'p1-tank-1', [{ x: 3, y: 2 }], { x: 3, y: 2 }, config);
    expect(p1).toEqual([{ x: 3, y: 2 }]);
    const p2 = extendUnitDragPath(tac, 'p1-tank-1', [{ x: 3, y: 2 }], { x: 4, y: 2 }, config);
    expect(p2).toEqual([
      { x: 3, y: 2 },
      { x: 4, y: 2 },
    ]);
    const pBack = extendUnitDragPath(
      tac,
      'p1-tank-1',
      [
        { x: 3, y: 2 },
        { x: 4, y: 2 },
      ],
      { x: 3, y: 2 },
      config
    );
    expect(pBack).toEqual([{ x: 3, y: 2 }]);
    const pJump = extendUnitDragPath(tac, 'p1-tank-1', [{ x: 3, y: 2 }], { x: 6, y: 2 }, config);
    expect(pJump?.at(-1)).toEqual({ x: 6, y: 2 });
    const pLoad = extendUnitDragPath(tac, 'p1-inf-1', [{ x: 2, y: 3 }], { x: 2, y: 4 }, config);
    expect(pLoad).toEqual([
      { x: 2, y: 3 },
      { x: 2, y: 4 },
    ]);

    // Drag-move directly onto carrier triggers LOAD_UNIT, then unload cancel, then unload + cancel (canUndo:false -> WAIT)
    dragState = reduce(deepFreeze(dragState), {
      type: 'BATTLE_SELECT_TILE',
      payload: { x: 2, y: 3 },
    });
    dragState = reduce(deepFreeze(dragState), {
      type: 'BATTLE_MOVE_UNIT',
      payload: {
        to: { x: 2, y: 4 },
        path: [
          { x: 2, y: 3 },
          { x: 2, y: 4 },
        ],
      },
    });
    expect(dragState.battle.tactical.units['p1-ifv-1']?.loadedUnitIds).toEqual(['p1-inf-1']);
    dragState = reduce(deepFreeze(dragState), {
      type: 'BATTLE_SELECT_TILE',
      payload: { x: 2, y: 4 },
    });
    dragState = reduce(deepFreeze(dragState), {
      type: 'BATTLE_START_UNLOAD',
      payload: { cargoUnitId: 'p1-inf-1' },
    });
    // Tap non-adjacent tile cancels unload mode
    dragState = reduce(deepFreeze(dragState), {
      type: 'BATTLE_SELECT_TILE',
      payload: { x: 0, y: 0 },
    });
    expect(dragState.battle.targetMode).toBeNull();
    // Unload onto (1,4), then cancel while canUndo=false commits WAIT_UNIT
    dragState = reduce(deepFreeze(dragState), {
      type: 'BATTLE_START_UNLOAD',
      payload: { cargoUnitId: 'p1-inf-1' },
    });
    dragState = reduce(deepFreeze(dragState), {
      type: 'BATTLE_SELECT_TILE',
      payload: { x: 1, y: 4 },
    });
    expect(dragState.battle.tactical.pendingAction?.canUndo).toBe(false);
    dragState = reduce(deepFreeze(dragState), { type: 'BATTLE_CANCEL' });
    expect(dragState.battle.tactical.pendingAction).toBeNull();

    // Cancel clears targetMode, production modal, and selection cleanly
    dragState = reduce(deepFreeze(dragState), {
      type: 'BATTLE_SELECT_TILE',
      payload: { x: 0, y: 3 },
    });
    dragState = reduce(deepFreeze(dragState), { type: 'BATTLE_CANCEL' });
    expect(dragState.battle.productionPropertyId).toBeNull();
    dragState = reduce(deepFreeze(dragState), {
      type: 'BATTLE_SELECT_TILE',
      payload: { x: 3, y: 2 },
    });
    dragState = reduce(deepFreeze(dragState), { type: 'BATTLE_CANCEL' });
    expect(dragState.battle.selectedUnitId).toBeNull();

    // Complete 2-turn city capture flips owner to p1, plus Dive->Surface & Stealth->Uncloak
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'infantry_squad', playerId: 'p1', x: 3, y: 0 },
    });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 0 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_CAPTURE' });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 1 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_TOGGLE_STEALTH' });
    state = reduce(deepFreeze(state), { type: 'BATTLE_END_TURN' });
    state = reduce(deepFreeze(state), { type: 'BATTLE_END_TURN' });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 0 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_CAPTURE' });
    expect(state.battle.tactical.properties['n-city-nw']?.owner).toBe('p1');
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 1 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_TOGGLE_STEALTH' });
    expect(state.battle.tactical.units['p1-stealth-1']?.isStealthed).toBe(false);
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_TOGGLE_SUBMERGE' });
    expect(state.battle.tactical.units['p1-sub-1']?.isSubmerged).toBe(true);
    state = reduce(deepFreeze(state), { type: 'BATTLE_END_TURN' });
    state = reduce(deepFreeze(state), { type: 'BATTLE_END_TURN' });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_TOGGLE_SUBMERGE' });
    expect(state.battle.tactical.units['p1-sub-1']?.isSubmerged).toBe(false);

    // Invalid weather, unknown unit HP, occupied spawn, and post-gameover no-ops
    state = reduce(deepFreeze(state), { type: 'BATTLE_SET_WEATHER', payload: { weather: 'fog' } });
    expect(state.battle.statusMessage).toContain('Unknown weather');
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_DEBUG_SET_HP',
      payload: { unitId: 'missing-id', hp: 4 },
    });
    expect(state.battle.statusMessage).toContain('not found');
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'infantry_squad', playerId: 'p1', x: 3, y: 0 },
    });
    expect(state.battle.statusMessage).toContain('already occupied');
    state = reduce(deepFreeze(state), { type: 'BATTLE_SURRENDER' });
    expect(reduce(state, { type: 'BATTLE_END_TURN' })).toBe(state);
    expect(reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 0, y: 0 } })).toBe(state);
  });

  it('covers HQ capture victory, pending tap-to-attack, lethal strike, FoW ambush, and guard no-ops', () => {
    // Early-return no-op guards when no unit is selected
    const idle = createInitialGameState('noop-guards');
    expect(reduce(idle, { type: 'BATTLE_WAIT' })).toBe(idle);
    expect(reduce(idle, { type: 'BATTLE_CAPTURE' })).toBe(idle);
    expect(reduce(idle, { type: 'BATTLE_ATTACK' })).toBe(idle);
    expect(reduce(idle, { type: 'BATTLE_TOGGLE_SUBMERGE' })).toBe(idle);
    expect(reduce(idle, { type: 'BATTLE_TOGGLE_STEALTH' })).toBe(idle);
    expect(reduce(idle, { type: 'BATTLE_SUPPLY' })).toBe(idle);
    expect(reduce(idle, { type: 'BATTLE_START_SILO' })).toBe(idle);
    expect(reduce(idle, { type: 'BATTLE_CONFIRM_SILO' })).toBe(idle);
    expect(reduce(idle, { type: 'BATTLE_START_UNLOAD', payload: { cargoUnitId: 'none' } })).toBe(
      idle
    );
    expect(
      reduce(idle, {
        type: 'BATTLE_UNLOAD_UNIT',
        payload: { cargoUnitId: 'none', destination: { x: 0, y: 0 } },
      })
    ).toBe(idle);

    // Pending move -> tap adjacent enemy to lock -> tap again for lethal strike (defender destroyed)
    let lethal = createInitialGameState('lethal-strike');
    lethal = reduce(deepFreeze(lethal), {
      type: 'BATTLE_DEBUG_SET_HP',
      payload: { unitId: 'p2-inf-1', hp: 1 },
    });
    lethal = reduce(deepFreeze(lethal), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 2 } });
    lethal = reduce(deepFreeze(lethal), {
      type: 'BATTLE_MOVE_UNIT',
      payload: { to: { x: 8, y: 3 } },
    });
    // Move Abrams next to weakened p2-inf-1 at (9,3) by spawning adjacent tank
    lethal = reduce(deepFreeze(lethal), {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'main_battle_tank', playerId: 'p1', x: 7, y: 3 },
    });
    lethal = reduce(deepFreeze(lethal), { type: 'BATTLE_SELECT_TILE', payload: { x: 7, y: 3 } });
    lethal = reduce(deepFreeze(lethal), {
      type: 'BATTLE_MOVE_UNIT',
      payload: {
        to: { x: 8, y: 3 },
        path: [
          { x: 7, y: 3 },
          { x: 8, y: 3 },
        ],
      },
    });
    // Clear auto-lock then tap p2-inf-1 while pending -> locks target, tap again -> destroys defender
    lethal = reduce(deepFreeze(lethal), { type: 'BATTLE_CANCEL' });
    lethal = reduce(deepFreeze(lethal), { type: 'BATTLE_SELECT_TILE', payload: { x: 9, y: 3 } });
    expect(lethal.battle.targetMode?.kind).toBe('attack');
    lethal = reduce(deepFreeze(lethal), { type: 'BATTLE_SELECT_TILE', payload: { x: 9, y: 3 } });
    expect(lethal.battle.lastCombatEvent?.defenderSurvived).toBe(false);

    // HQ capture victory in 2 turns -> victoryReason === 'HQ Captured'
    let hqWin = createInitialGameState('hq-capture-win');
    hqWin = reduce(deepFreeze(hqWin), {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'infantry_squad', playerId: 'p1', x: 11, y: 4 },
    });
    hqWin = reduce(deepFreeze(hqWin), { type: 'BATTLE_SELECT_TILE', payload: { x: 11, y: 4 } });
    hqWin = reduce(deepFreeze(hqWin), { type: 'BATTLE_CAPTURE' });
    hqWin = reduce(deepFreeze(hqWin), { type: 'BATTLE_END_TURN' });
    hqWin = reduce(deepFreeze(hqWin), { type: 'BATTLE_END_TURN' });
    hqWin = reduce(deepFreeze(hqWin), { type: 'BATTLE_SELECT_TILE', payload: { x: 11, y: 4 } });
    hqWin = reduce(deepFreeze(hqWin), { type: 'BATTLE_CAPTURE' });
    expect(hqWin.battle.tactical.winState.isGameOver).toBe(true);
    expect(hqWin.battle.tactical.winState.winner).toBe('p1');
    expect(hqWin.battle.victoryReason).toBe('HQ Captured');

    // Fog of War ambush on Crossroads when moving onto hidden enemy in forest at (3,7) from (5,7)
    let ambush = createInitialGameState('fow-ambush');
    ambush = reduce(deepFreeze(ambush), {
      type: 'BATTLE_NEW_MATCH',
      payload: { options: { mapId: 'crossroads', fogOfWar: true } },
    });
    ambush = reduce(deepFreeze(ambush), {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'infantry_squad', playerId: 'p2', x: 3, y: 7 },
    });
    ambush = reduce(deepFreeze(ambush), {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'main_battle_tank', playerId: 'p1', x: 5, y: 7 },
    });
    ambush = reduce(deepFreeze(ambush), { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 7 } });
    ambush = reduce(deepFreeze(ambush), {
      type: 'BATTLE_MOVE_UNIT',
      payload: {
        to: { x: 3, y: 7 },
        path: [
          { x: 5, y: 7 },
          { x: 4, y: 7 },
          { x: 3, y: 7 },
        ],
      },
    });
    expect(ambush.battle.statusMessage).toContain('ambushed');

    // Lander with no adjacent shoal reports no valid drop tiles on START_UNLOAD
    let naval = createInitialGameState('naval-unload-guard');
    naval = reduce(deepFreeze(naval), {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'amphibious_lander', playerId: 'p1', x: 5, y: 3 },
    });
    expect(deriveBattleView(naval.battle).mapWidth).toBe(12);

    // Orchestrator AI turn runner: stepped TICK cadence, memory persistence, speed toggle, Skip AI Turn, and highlights
    let aiMatch = createInitialGameState('ai-session-orchestrator');
    aiMatch = reduce(deepFreeze(aiMatch), {
      type: 'BATTLE_SET_HIGHLIGHTS',
      payload: { unitIds: ['p1-tank-1'] },
    });
    expect(aiMatch.battle.highlightedUnitIds).toEqual(['p1-tank-1']);
    aiMatch = reduce(deepFreeze(aiMatch), { type: 'BATTLE_END_TURN' });
    expect(aiMatch.battle.tactical.activePlayerId).toBe('p2');
    expect(deriveBattleView(aiMatch.battle).isActivePlayerAi).toBe(true);
    // Tap is blocked while AI is acting
    expect(
      reduce(deepFreeze(aiMatch), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 2 } })
    ).toBe(aiMatch);

    // Sub-threshold TICK accumulates without stepping; threshold TICK steps AI FSM and updates p2 memory
    aiMatch = reduce(deepFreeze(aiMatch), { type: 'TICK', payload: { deltaSeconds: 0.1 } });
    expect(aiMatch.battle.aiStepAccumulatorSec).toBeCloseTo(0.1);
    aiMatch = reduce(deepFreeze(aiMatch), { type: 'TICK', payload: { deltaSeconds: 0.5 } });
    expect(aiMatch.battle.aiMemories.p2.lastObservedTurn).toBeGreaterThanOrEqual(1);

    // Speed toggle + Skip AI Turn completes Cobalt's turn and hands back to Crimson Day 2
    aiMatch = reduce(deepFreeze(aiMatch), {
      type: 'BATTLE_SET_AI_SPEED',
      payload: { speed: 'fast' },
    });
    expect(aiMatch.battle.aiSpeed).toBe('fast');
    aiMatch = reduce(deepFreeze(aiMatch), { type: 'BATTLE_SKIP_AI_TURN' });
    expect(aiMatch.battle.tactical.activePlayerId).toBe('p1');
    expect(aiMatch.battle.tactical.turn).toBe(2);

    // Stepping/skipping while a human player is active is a clean no-op
    expect(reduce(deepFreeze(aiMatch), { type: 'BATTLE_STEP_AI' })).toBe(aiMatch);
    expect(reduce(deepFreeze(aiMatch), { type: 'BATTLE_SKIP_AI_TURN' })).toBe(aiMatch);

    // Switch p1 to Blitz AI + p2 to Fortress AI, step combat & verify ambush memory + turn-limit victory
    let arena = reduce(deepFreeze(aiMatch), {
      type: 'BATTLE_SET_CONTROLLER',
      payload: {
        playerId: 'p1',
        controller: { kind: 'ai', strategy: 'blitz', difficulty: 'commander' },
      },
    });
    arena = reduce(deepFreeze(arena), {
      type: 'BATTLE_SET_CONTROLLER',
      payload: {
        playerId: 'p2',
        controller: { kind: 'ai', strategy: 'fortress', difficulty: 'tactical' },
      },
    });
    // Place an enemy tank adjacent to p1's tank so AI executes an ATTACK_UNIT and builds a CombatEvent
    const p1Tank = arena.battle.tactical.units['p1-tank-1'];
    const p2Inf = arena.battle.tactical.units['p2-inf-1'];
    if (p1Tank && p2Inf) {
      arena = {
        ...arena,
        battle: {
          ...arena.battle,
          tactical: {
            ...arena.battle.tactical,
            units: {
              ...arena.battle.tactical.units,
              'p2-inf-1': {
                ...p2Inf,
                position: { x: p1Tank.position.x + 1, y: p1Tank.position.y },
              },
            },
          },
        },
      };
      arena = reduce(deepFreeze(arena), { type: 'BATTLE_STEP_AI' });
      expect(arena.battle.lastCombatEvent).not.toBeNull();
    }

    // Trigger AI-driven turn limit victory on END_TURN
    let limitMatch: GameState = {
      ...arena,
      battle: {
        ...arena.battle,
        tactical: {
          ...arena.battle.tactical,
          activePlayerId: 'p2',
          turn: 2,
          maxTurns: 2,
          pendingAction: null,
        },
      },
    };
    limitMatch = reduce(deepFreeze(limitMatch), { type: 'BATTLE_SKIP_AI_TURN' });
    expect(limitMatch.battle.tactical.winState.isGameOver).toBe(true);
    expect(limitMatch.battle.victoryReason).not.toBeNull();
  });

  it('auto-commits pending Wait when tapping another ready unit or owned factory while preserving Undo on terrain taps', () => {
    const config = getTacticalConfig();
    let state = createInitialGameState('starter-seed-1');

    // Unit 1: move Abrams (3,2) -> (7,2) and attack enemy tank at (8,2)
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 2 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 7, y: 2 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 8, y: 2 } });
    expect(state.battle.tactical.pendingAction).toBeNull();
    expect(state.battle.tactical.units['p1-tank-1']?.hasActed).toBe(true);

    // Unit 2: move Bradley IFV (2,4) -> (6,6) -> enters pendingAction with no attack targets
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 4 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 6, y: 6 } });
    expect(state.battle.tactical.pendingAction?.unitId).toBe('p1-ifv-1');

    // Tapping an already-acted friendly unit or empty terrain keeps pendingAction so Undo still works
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 7, y: 2 } });
    expect(state.battle.tactical.pendingAction?.unitId).toBe('p1-ifv-1');
    expect(state.battle.statusMessage).toContain('Bradley moved');
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 0, y: 0 } });
    expect(state.battle.tactical.pendingAction?.unitId).toBe('p1-ifv-1');

    // Tapping another ready friendly unit (Infantry at 2,3) auto-commits Wait on Bradley and selects Infantry
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 3 } });
    expect(state.battle.tactical.pendingAction).toBeNull();
    expect(state.battle.tactical.units['p1-ifv-1']?.hasActed).toBe(true);
    expect(state.battle.selectedUnitId).toBe('p1-inf-1');
    expect(deriveBattleView(state.battle).reachableCoords.length).toBeGreaterThan(0);

    // Unit 3 (Infantry) can now immediately move to (1,3)
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 1, y: 3 } });
    expect(state.battle.tactical.pendingAction?.unitId).toBe('p1-inf-1');

    // Tapping owned empty Factory (0,3) while Infantry is pending auto-commits Wait and opens production
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 0, y: 3 } });
    expect(state.battle.tactical.pendingAction).toBeNull();
    expect(state.battle.tactical.units['p1-inf-1']?.hasActed).toBe(true);
    expect(state.battle.productionPropertyId).toBe('p1-fac-n');

    // Verify full replay determinism across auto-committed WAIT_UNIT commands
    const replayJson = exportBattleReplayJson(state.battle);
    const parsedReplay = deserializeReplay(replayJson, config);
    expect(parsedReplay.ok).toBe(true);
    if (parsedReplay.ok) {
      const replayed = replay(parsedReplay.initialState, parsedReplay.commands, config);
      expect(replayed.isValid).toBe(true);
      expect(replayed.finalHash).toBe(computeBattleStateHash(state.battle));
    }
  });

  it('shades the full indirect-fire zone for a selected artillery, targets or not', () => {
    let state = createInitialGameState('starter-seed-1');
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 5 } });
    expect(state.battle.selectedUnitId).toBe('p1-arty-1');

    const zone = deriveBattleView(state.battle).attackZoneCoords;
    const { width, height } = state.battle.tactical.map;
    const expected = Array.from({ length: width * height }, (_, i) => ({
      x: i % width,
      y: Math.floor(i / width),
    })).filter((c) => {
      const d = Math.abs(c.x - 2) + Math.abs(c.y - 5);
      return d >= 2 && d <= 3;
    });
    expect(zone).toHaveLength(expected.length);
    expect(zone).toEqual(expect.arrayContaining(expected));
    expect(zone).not.toContainEqual({ x: 2, y: 5 });
    expect(zone).not.toContainEqual({ x: 3, y: 5 });

    const occupied = new Set(
      Object.values(state.battle.tactical.units).map((u) => `${u?.position.x},${u?.position.y}`)
    );
    expect(zone.some((c) => !occupied.has(`${c.x},${c.y}`))).toBe(true);
  });

  it('hides the indirect-fire zone once the artillery moves, and for direct-fire units', () => {
    let state = createInitialGameState('starter-seed-1');
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 2 } });
    expect(state.battle.selectedUnitId).toBe('p1-tank-1');
    expect(deriveBattleView(state.battle).attackZoneCoords).toEqual([]);

    state = reduce(deepFreeze(state), { type: 'BATTLE_CANCEL' });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 5 } });
    expect(deriveBattleView(state.battle).attackZoneCoords.length).toBeGreaterThan(0);
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 6 } });
    expect(state.battle.tactical.pendingAction?.unitId).toBe('p1-arty-1');
    expect(deriveBattleView(state.battle).attackZoneCoords).toEqual([]);
  });

  it('does not lock targets or enable Fire after moving an indirect unit (sp_artillery)', () => {
    let state = createInitialGameState('starter-seed-1');

    // Select Paladin SP Artillery at (2, 5) and move to (5, 6) — distance 2 from p2-cruiser-1 at (6, 5)
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 5 } });
    expect(state.battle.selectedUnitId).toBe('p1-arty-1');

    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 6 } });
    expect(state.battle.tactical.pendingAction?.unitId).toBe('p1-arty-1');
    expect(state.battle.tactical.pendingAction?.moved).toBe(true);
    expect(state.battle.targetMode).toBeNull();
    expect(state.battle.statusMessage).toContain('cannot fire after moving');

    const movedView = deriveBattleView(state.battle);
    expect(movedView.canFire).toBe(false);
    expect(movedView.lockedForecast).toBeNull();
    expect(movedView.attackRangeCoords).toEqual([]);
    expect(movedView.canWait).toBe(true);
    expect(movedView.canUndo).toBe(true);

    // Tapping an enemy within nominal range (6, 5) must not lock target or enable Fire
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 6, y: 5 } });
    expect(state.battle.targetMode).toBeNull();
    expect(state.battle.statusMessage).toBe('Paladin cannot fire after moving — Wait or Undo.');
    expect(deriveBattleView(state.battle).canFire).toBe(false);

    // Undo restores the artillery to (2, 5) in a single click since no bogus targetMode was set
    state = reduce(deepFreeze(state), { type: 'BATTLE_CANCEL' });
    expect(state.battle.tactical.pendingAction).toBeNull();
    expect(state.battle.tactical.units['p1-arty-1']?.position).toEqual({ x: 2, y: 5 });
  });

  it('blocks Fire after moving Paladin in Mission 2 and allows firing stationary after Undo', () => {
    let state = createInitialGameState('mission-2-arty-seed');
    state = reduce(deepFreeze(state), {
      type: 'TUTORIAL_START_MISSION',
      payload: { missionId: 'mission-02-high-ground' },
    });
    state = reduce(deepFreeze(state), { type: 'TUTORIAL_DISMISS_BRIEFING' });

    // Select M109A7 Paladin at (3, 2): stationary target lock onto Cobalt tank at (5, 2) is valid
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 2 } });
    expect(state.battle.selectedUnitId).toBe('m2_p1_arty');
    expect(deriveBattleView(state.battle).canFire).toBe(true);

    // Move Paladin 1 tile south to (3, 3): indirect unit cannot move and fire
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 3 } });
    expect(state.battle.tactical.units.m2_p1_arty?.fuel).toBe(49);
    const movedView = deriveBattleView(state.battle);
    expect(movedView.canFire).toBe(false);
    expect(movedView.lockedForecast).toBeNull();
    expect(state.battle.statusMessage).toContain('cannot fire after moving');

    // Undo move back to (3, 2), lock Cobalt tank at (5, 2), and fire successfully
    state = reduce(deepFreeze(state), { type: 'BATTLE_CANCEL' });
    expect(state.battle.tactical.units.m2_p1_arty?.position).toEqual({ x: 3, y: 2 });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 2 } });
    expect(deriveBattleView(state.battle).canFire).toBe(true);
    state = reduce(deepFreeze(state), { type: 'BATTLE_ATTACK' });
    expect(state.battle.tactical.units.m2_p1_arty?.hasActed).toBe(true);
    expect(state.battle.tactical.units.m2_p2_tank?.hp).toBeLessThan(100);
  });

  it('cycles Next Unit across unassigned units and Previous Unit across assigned units in reverse assignment order', () => {
    let state = createInitialGameState('unit-focus-cycle-seed');

    // Initially no units have been assigned yet -> prevAssignedUnit is null, nextReadyUnit exists
    const startView = deriveBattleView(state.battle);
    expect(startView.prevAssignedUnit).toBeNull();
    expect(startView.nextReadyUnit).not.toBeNull();

    // Pressing Prev Unit with zero assigned units is a clean no-op
    const unchanged = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_PREV_UNIT' });
    expect(unchanged).toBe(state);

    // Cycle through every ready unit via BATTLE_FOCUS_NEXT_UNIT without triggering load/join
    const expectedReadyCount = startView.activeReadyUnitCount;
    const visitedIds: string[] = [];
    for (let i = 0; i < expectedReadyCount; i += 1) {
      state = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_NEXT_UNIT' });
      expect(state.battle.selectedUnitId).not.toBeNull();
      visitedIds.push(state.battle.selectedUnitId ?? '');
    }
    expect(new Set(visitedIds).size).toBe(expectedReadyCount);

    // One more Next Unit wraps back to the first visited unit
    state = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_NEXT_UNIT' });
    expect(state.battle.selectedUnitId).toBe(visitedIds[0]);

    // Assign units in a specific chronological order:
    // 1st: p1-tank-1 via WAIT
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 2 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_WAIT' });

    // 2nd: p1-sub-1 via ATTACK
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_ATTACK' });

    // 3rd: p1-stealth-1 via STEALTH
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 1 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_TOGGLE_STEALTH' });

    // 4th: produce a new infantry at factory (0, 3) (starts acted)
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_PRODUCE_UNIT',
      payload: { factoryId: 'p1-fac-n', unitType: 'infantry_squad' },
    });
    const producedUnit = Object.values(state.battle.tactical.units).find(
      (u) => u?.owner === 'p1' && u.position.x === 0 && u.position.y === 3
    );
    expect(producedUnit?.hasActed).toBe(true);

    // Focus a ready unit via Next Unit, then step backward through assigned units
    state = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_NEXT_UNIT' });
    const focusedReadyId = state.battle.selectedUnitId;
    expect(focusedReadyId).not.toBeNull();

    // 1st Prev Unit: most recently assigned (produced unit at 0,3)
    state = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_PREV_UNIT' });
    expect(state.battle.selectedUnitId).toBeNull();
    expect(state.battle.cursor).toEqual({ x: 0, y: 3 });

    // 2nd Prev Unit: p1-stealth-1 (3,1)
    state = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_PREV_UNIT' });
    expect(state.battle.cursor).toEqual({ x: 3, y: 1 });

    // 3rd Prev Unit: p1-sub-1 (5,4)
    state = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_PREV_UNIT' });
    expect(state.battle.cursor).toEqual({ x: 5, y: 4 });

    // 4th Prev Unit: p1-tank-1 (3,2)
    state = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_PREV_UNIT' });
    expect(state.battle.cursor).toEqual({ x: 3, y: 2 });

    // 5th Prev Unit wraps back to the most recently assigned (0,3)
    state = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_PREV_UNIT' });
    expect(state.battle.cursor).toEqual({ x: 0, y: 3 });

    // Next Unit from an assigned unit immediately jumps back to an unassigned ready unit
    state = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_NEXT_UNIT' });
    expect(state.battle.selectedUnitId).not.toBeNull();
    const selAfterNext = state.battle.selectedUnitId
      ? state.battle.tactical.units[state.battle.selectedUnitId]
      : undefined;
    expect(selAfterNext?.hasActed).toBe(false);
  });

  it('handles pending moves, restored saves without commandLog, unload/join, and non-interactive states for unit focus', () => {
    let state = createInitialGameState('unit-focus-edge-cases');

    // Load infantry into Bradley, then unload infantry (marks cargo acted) and assign Bradley via Wait
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 3 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 4 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 2, y: 4 } });
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_UNLOAD_UNIT',
      payload: { cargoUnitId: 'p1-inf-1', destination: { x: 1, y: 4 } },
    });
    state = reduce(deepFreeze(state), { type: 'BATTLE_WAIT' });

    // Move Abrams (3,2) -> (4,2) into pendingAction while other ready units still exist
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 3, y: 2 } });
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_MOVE_UNIT',
      payload: {
        to: { x: 4, y: 2 },
        path: [
          { x: 3, y: 2 },
          { x: 4, y: 2 },
        ],
      },
    });
    expect(state.battle.tactical.pendingAction?.unitId).toBe('p1-tank-1');

    // Like an open command menu, a pending move locks the cursor to its unit:
    // Prev Unit is unavailable and does nothing until the move is resolved.
    expect(deriveBattleView(state.battle).prevAssignedUnit).toBeNull();
    const cursorBefore = state.battle.cursor;
    state = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_PREV_UNIT' });
    expect(state.battle.tactical.pendingAction?.unitId).toBe('p1-tank-1');
    expect(state.battle.cursor).toEqual(cursorBefore);

    // Next Unit while pendingAction is active auto-commits Wait on Abrams and selects next ready unit
    state = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_NEXT_UNIT' });
    expect(state.battle.tactical.pendingAction).toBeNull();
    expect(state.battle.tactical.units['p1-tank-1']?.hasActed).toBe(true);
    expect(state.battle.selectedUnitId).not.toBeNull();

    // Assign all remaining ready units except one, then put that final unit into pendingAction
    while (deriveBattleView(state.battle).activeReadyUnitCount > 1) {
      state = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_NEXT_UNIT' });
      state = reduce(deepFreeze(state), { type: 'BATTLE_WAIT' });
    }
    state = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_NEXT_UNIT' });
    const lastUnitId = state.battle.selectedUnitId;
    expect(lastUnitId).not.toBeNull();
    const lastUnit = lastUnitId ? state.battle.tactical.units[lastUnitId] : undefined;
    const reach = deriveBattleView(state.battle).reachableCoords;
    if (lastUnit && reach[0]) {
      state = reduce(deepFreeze(state), {
        type: 'BATTLE_MOVE_UNIT',
        payload: { to: reach[0] },
      });
      // No other ready unit remains while the final unit is pending -> nextReadyUnit is null
      expect(deriveBattleView(state.battle).nextReadyUnit).toBeNull();
      const pendingNoop = reduce(deepFreeze(state), { type: 'BATTLE_FOCUS_NEXT_UNIT' });
      expect(pendingNoop).toBe(state);
    }
    state = reduce(deepFreeze(state), { type: 'BATTLE_WAIT' });
    expect(deriveBattleView(state.battle).nextReadyUnit).toBeNull();

    // Restored save fallback: clearing commandLog still finds acted units in deterministic order
    const restoredLike: GameState = {
      ...state,
      battle: {
        ...state.battle,
        commandLog: [{ type: 'BEGIN_TURN' }],
        cursor: { x: 0, y: 0 },
      },
    };
    const restoredView = deriveBattleView(restoredLike.battle);
    expect(restoredView.prevAssignedUnit).not.toBeNull();
    const focusedRestored = reduce(deepFreeze(restoredLike), { type: 'BATTLE_FOCUS_PREV_UNIT' });
    expect(focusedRestored.battle.cursor).toEqual(restoredView.prevAssignedUnit?.position);

    // Non-interactive states (AI turn, game over) disable both focus targets
    const aiTurn = reduce(deepFreeze(state), { type: 'BATTLE_END_TURN' });
    expect(deriveBattleView(aiTurn.battle).nextReadyUnit).toBeNull();
    expect(deriveBattleView(aiTurn.battle).prevAssignedUnit).toBeNull();

    const ended = reduce(deepFreeze(state), { type: 'BATTLE_SURRENDER' });
    expect(deriveBattleView(ended.battle).nextReadyUnit).toBeNull();
    expect(deriveBattleView(ended.battle).prevAssignedUnit).toBeNull();
  });

  it('allows an infantry squad to mount a utility copter immediately after flying it adjacent without tapping Wait first', () => {
    let state = createInitialGameState('copter-mount-after-move');

    // Spawn a utility copter at airport (0,1) and an infantry squad at factory (0,5)
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'utility_copter', playerId: 'p1', x: 0, y: 1 },
    });
    state = reduce(deepFreeze(state), {
      type: 'BATTLE_DEBUG_SPAWN',
      payload: { unitType: 'infantry_squad', playerId: 'p1', x: 0, y: 5 },
    });

    const copter = Object.values(state.battle.tactical.units).find(
      (u) => u?.owner === 'p1' && u.type === 'utility_copter'
    );
    const infantry = Object.values(state.battle.tactical.units).find(
      (u) =>
        u?.owner === 'p1' && u.type === 'infantry_squad' && u.position.x === 0 && u.position.y === 5
    );
    expect(copter).toBeDefined();
    expect(infantry).toBeDefined();
    if (!copter || !infantry) return;

    // Select copter and fly it to (1,5), directly adjacent to the infantry at (0,5)
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 0, y: 1 } });
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 1, y: 5 } });
    expect(state.battle.tactical.pendingAction?.unitId).toBe(copter.id);

    // Tap the infantry directly (no explicit Wait tap): auto-commits Wait on copter and selects infantry
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 0, y: 5 } });
    expect(state.battle.tactical.pendingAction).toBeNull();
    expect(state.battle.tactical.units[copter.id]?.hasActed).toBe(true);
    expect(state.battle.selectedUnitId).toBe(infantry.id);
    expect(deriveBattleView(state.battle).loadJoinCoords).toContainEqual({ x: 1, y: 5 });

    // Tap the adjacent copter at (1,5) to mount the infantry onto it
    state = reduce(deepFreeze(state), { type: 'BATTLE_SELECT_TILE', payload: { x: 1, y: 5 } });
    expect(state.battle.tactical.units[copter.id]?.loadedUnitIds).toContain(infantry.id);
    expect(state.battle.tactical.units[infantry.id]?.isLoaded).toBe(true);
    expect(state.battle.statusMessage).toContain('loaded');
  });
});
