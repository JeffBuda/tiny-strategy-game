import { describe, expect, it, vi } from 'vitest';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import { getTacticalConfig } from '@/engine/tacticsCatalog';
import { createStarterCustomMap } from '@/engine/mapEditor/index';
import { createInitialBattleSession } from '@/engine/tacticsSession';
import { renderEditorMapCanvas } from '@/lib/renderer/renderEditorCanvas';
import {
  asTacticalState,
  computeVisibilityGridForActivePlayer,
  findAttackableEnemies,
  findUnitReachableTiles,
} from '@/engine/tacticsSessionHelpers';
import { previewCombat } from '@/engine/tactics/index';
import type { LoadedAtlasSet } from './atlasTypes';
import { classifyPathTile, evaluateCombatVisuals, projectileStyleForUnit } from './combatTimeline';
import { drawPixelText, measurePixelText } from './pixelFont';
import { renderBattleCanvas } from './renderBattleCanvas';

function makeMockCtx() {
  const calls: string[] = [];
  const ctx = {
    imageSmoothingEnabled: true,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineDashOffset: 0,
    clearRect: vi.fn(() => calls.push('clearRect')),
    fillRect: vi.fn(() => calls.push('fillRect')),
    strokeRect: vi.fn(() => calls.push('strokeRect')),
    drawImage: vi.fn(() => calls.push('drawImage')),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    ellipse: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    setLineDash: vi.fn(),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

function makeStubAtlas(): LoadedAtlasSet {
  const rect = { x: 1, y: 1, w: 64, h: 64 };
  const frames: Record<
    string,
    { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  > = {
    'terrain:plains:0': rect,
    'terrain:plains_1:0': rect,
    'terrain:plains_2:0': rect,
    'terrain:plains_3:0': rect,
    'terrain:forest:0': rect,
    'terrain:mountain:0': rect,
    'terrain:road_h:0': rect,
    'terrain:road_v:0': rect,
    'terrain:river:0': rect,
    'terrain:bridge_h:0': rect,
    'terrain:bridge_h:1': rect,
    'terrain:bridge_h:2': rect,
    'terrain:bridge_h_sea:0': rect,
    'terrain:bridge_h_sea:1': rect,
    'terrain:bridge_h_sea:2': rect,
    'terrain:bridge_h_river:0': rect,
    'terrain:sea:0': rect,
    'terrain:sea:1': rect,
    'terrain:sea:2': rect,
    'terrain:shoal:0': rect,
    'terrain:shoal:1': rect,
    'terrain:shoal:2': rect,
    'terrain:reef:0': rect,
    'terrain:city:0': rect,
    'terrain:city:1': rect,
    'terrain:factory:0': rect,
    'terrain:factory:1': rect,
    'terrain:airport:0': rect,
    'terrain:airport:1': rect,
    'terrain:port:0': rect,
    'terrain:port:1': rect,
    'terrain:hq:0': rect,
    'terrain:hq:1': rect,
    'terrain:silo:0': rect,
    'terrain:silo_spent:0': rect,
    'trans:coast_n:0': rect,
    'trans:road_apron_e:0': rect,
    'trans:forest_edge_n:0': rect,
    'unit:infantry_squad:idle:0': rect,
    'unit:ifv:idle:0': rect,
    'unit:main_battle_tank:idle:0': rect,
    'unit:main_battle_tank:move:0': rect,
    'unit:sp_artillery:idle:0': rect,
    'unit:heavy_tiltrotor:idle:0': rect,
    'unit:stealth_multirole:idle:0': rect,
    'unit:stealth_multirole:stealth:0': rect,
    'unit:attack_submarine:idle:0': rect,
    'unit:attack_submarine:attack:0': rect,
    'unit:attack_submarine:attack:1': rect,
    'unit:attack_submarine:submerged:0': rect,
    'unit:guided_destroyer:idle:0': rect,
    'unit:anti_armor_squad:idle:0': rect,
    'unit:rocket_artillery:idle:0': rect,
    'unit:attack_copter:idle:0': rect,
    'unit:air_superiority_fighter:idle:0': rect,
    'unit:missile_cruiser:idle:0': rect,
    'fx:arrow_tail': rect,
    'fx:arrow_straight': rect,
    'fx:arrow_corner': rect,
    'fx:arrow_head': rect,
    'fx:explosion_0': rect,
    'fx:explosion_1': rect,
    'fx:badge_capture': rect,
    'fx:badge_dive': rect,
    'fx:badge_repair': rect,
    'fx:badge_low_supply': rect,
  };
  const img = {} as unknown as ImageBitmap;
  return {
    manifest: {
      version: '2.0.0',
      atlasSize: 2048,
      usedHeight: 1122,
      tileSize: 64,
      extrudeBorderPx: 1,
      cellSize: 66,
      totalSprites: Object.keys(frames).length,
      frames,
    },
    ready: { crimson: img, cobalt: img, amber: img, emerald: img, neutral: img },
    exhausted: { crimson: img, cobalt: img, amber: img, emerald: img, neutral: img },
    hitFlash: img,
  };
}

describe('6-layer tactical canvas renderer & combat timeline', () => {
  it('measures and draws pixel font glyphs cleanly', () => {
    const { ctx } = makeMockCtx();
    expect(measurePixelText('', 2)).toEqual({ width: 0, height: 0 });
    expect(measurePixelText('-62%', 2)).toEqual({ width: 46, height: 14 });
    drawPixelText(ctx, '-62%', 10, 10, 2, '#FFFDF0');
    expect(ctx.fillRect).toHaveBeenCalled();
  });

  it('classifies segmented drag paths into tail, straight, corner, and arrowhead tiles', () => {
    const path = [
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 3 },
      { x: 3, y: 3 },
    ];
    expect(classifyPathTile(path, 0)?.fxId).toBe('arrow_tail');
    expect(classifyPathTile(path, 1)?.fxId).toBe('arrow_straight');
    expect(classifyPathTile(path, 2)?.fxId).toBe('arrow_corner');
    expect(classifyPathTile(path, 3)?.fxId).toBe('arrow_corner');
    expect(classifyPathTile(path, 4)?.fxId).toBe('arrow_corner');
    expect(classifyPathTile(path, 5)?.fxId).toBe('arrow_corner');
    expect(classifyPathTile(path, 6)?.fxId).toBe('arrow_head');
    expect(classifyPathTile([{ x: 0, y: 0 }], 0)).toBeNull();
  });

  it('maps projectile styles for 24-unit roster and evaluates combat timeline', () => {
    expect(projectileStyleForUnit('sp_artillery')).toBe('shell');
    expect(projectileStyleForUnit('attack_submarine')).toBe('torpedo');
    expect(projectileStyleForUnit('air_superiority_fighter')).toBe('missile');
    expect(projectileStyleForUnit('infantry_squad')).toBe('tracer');

    const reduce = createGameReducer();
    let state = createInitialGameState('render-combat-seed');
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });
    state = reduce(state, { type: 'BATTLE_ATTACK' });
    const event = state.battle.lastCombatEvent;
    expect(event).not.toBeNull();

    const duringProjectile = evaluateCombatVisuals(event, 150);
    expect(duringProjectile.active).toBe(true);
    expect(duringProjectile.strikes[0]?.projectileProgress).not.toBeNull();

    const duringImpact = evaluateCombatVisuals(event, 295);
    expect(duringImpact.strikes[0]?.defenderHitFlash).toBe(true);
    expect(duringImpact.strikes[0]?.explosionFrame).toBe(0);

    const duringCounter = evaluateCombatVisuals(event, 700);
    expect(duringCounter.strikes.length).toBeGreaterThanOrEqual(1);

    const afterDone = evaluateCombatVisuals(event, 4000);
    expect(afterDone.active).toBe(false);
  });

  it('renders all 6 layers including overlays, FoW shroud, weather, Fired Up FX, Low-HP smoke, and combat', () => {
    const reduce = createGameReducer();
    let state = createInitialGameState('render-full');
    state = reduce(state, {
      type: 'BATTLE_SET_HIGHLIGHTS',
      payload: { unitIds: ['p1-tank-1'] },
    });
    state = reduce(state, {
      type: 'BATTLE_DEBUG_SET_HP',
      payload: { unitId: 'p1-tank-1', hp: 3 },
    });
    state = reduce(state, { type: 'BATTLE_SET_WEATHER', payload: { weather: 'rain' } });
    state = reduce(state, { type: 'BATTLE_DEBUG_SET_FOW', payload: { enabled: true } });
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });

    const config = getTacticalConfig();
    const reachableCoords = findUnitReachableTiles(state.battle.tactical, 'p1-sub-1', config);
    const attackRangeCoords = findAttackableEnemies(state.battle.tactical, 'p1-sub-1', config).map(
      (a) => a.unit.position
    );
    const visibilityGrid = computeVisibilityGridForActivePlayer(state.battle.tactical, config);
    const preview = previewCombat(
      asTacticalState(state.battle.tactical),
      config,
      'p1-sub-1',
      'p2-sub-1'
    );
    const { ctx } = makeMockCtx();
    const atlas = makeStubAtlas();
    const activeBefore = renderBattleCanvas(ctx, {
      battle: {
        ...state.battle,
        plannedPath: [
          { x: 3, y: 2 },
          { x: 4, y: 2 },
          { x: 5, y: 2 },
        ],
      },
      atlas,
      scale: 2,
      nowMs: 300,
      reachableCoords,
      loadJoinCoords: [{ x: 2, y: 4 }],
      unloadCoords: [{ x: 1, y: 4 }],
      attackZoneCoords: [{ x: 4, y: 5 }],
      attackRangeCoords,
      siloBlastCoords: [{ x: 8, y: 2 }],
      visibilityGrid,
      lockedForecast: {
        attackerId: 'p1-sub-1',
        defenderId: 'p2-sub-1',
        preview,
        isIndirect: false,
        luckEnabled: true,
      },
      combatStartMs: null,
    });
    expect(activeBefore).toBe(false);
    expect(ctx.imageSmoothingEnabled).toBe(false);
    expect(ctx.drawImage).toHaveBeenCalled();

    // Trigger attack and render mid-combat frame in Snow weather
    state = reduce(state, { type: 'BATTLE_SET_WEATHER', payload: { weather: 'snow' } });
    state = reduce(state, { type: 'BATTLE_ATTACK' });
    const activeMid = renderBattleCanvas(ctx, {
      battle: state.battle,
      atlas,
      scale: 2,
      nowMs: 1295,
      reachableCoords: [],
      loadJoinCoords: [],
      unloadCoords: [],
      attackZoneCoords: [],
      attackRangeCoords: [],
      siloBlastCoords: [],
      visibilityGrid: null,
      lockedForecast: null,
      combatStartMs: 1000,
    });
    expect(activeMid).toBe(true);

    // Render default initial board cleanly
    const activeDefault = renderBattleCanvas(ctx, {
      battle: createInitialBattleSession('default-render'),
      atlas,
      scale: 1,
      nowMs: 0,
      reachableCoords: [],
      loadJoinCoords: [],
      unloadCoords: [],
      attackZoneCoords: [],
      attackRangeCoords: [],
      siloBlastCoords: [],
      visibilityGrid: null,
      lockedForecast: null,
      combatStartMs: null,
    });
    expect(activeDefault).toBe(false);
  });

  it('fills and outlines every tile in the attack zone, even with no targets in it', () => {
    const atlas = makeStubAtlas();
    const battle = createInitialBattleSession('zone-render');
    const base = {
      battle,
      atlas,
      scale: 1,
      nowMs: 0,
      reachableCoords: [],
      loadJoinCoords: [],
      unloadCoords: [],
      attackRangeCoords: [],
      siloBlastCoords: [],
      visibilityGrid: null,
      lockedForecast: null,
      combatStartMs: null,
    } as const;
    const zone = [
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 4, y: 2 },
    ];

    const without = makeMockCtx();
    renderBattleCanvas(without.ctx, { ...base, attackZoneCoords: [] });
    const withZone = makeMockCtx();
    renderBattleCanvas(withZone.ctx, { ...base, attackZoneCoords: zone });

    const count = (calls: readonly string[], name: string) =>
      calls.filter((c) => c === name).length;
    expect(count(withZone.calls, 'fillRect') - count(without.calls, 'fillRect')).toBe(zone.length);
    expect(count(withZone.calls, 'strokeRect') - count(without.calls, 'strokeRect')).toBe(
      zone.length
    );
  });

  it('renders custom map editor canvas with atlas sprites, fallback colors, symmetry guides, and hover tile', () => {
    const { ctx } = makeMockCtx();
    const atlas = makeStubAtlas();
    const doc = createStarterCustomMap('render-ed-1', { width: 8, height: 6 });

    renderEditorMapCanvas(ctx, doc, atlas, 2, 'rotational', { x: 2, y: 2 });
    renderEditorMapCanvas(ctx, doc, null, 1, 'horizontal', null);
    renderEditorMapCanvas(ctx, doc, null, 1, 'vertical', null);
    renderEditorMapCanvas(ctx, doc, null, 1, 'none', null);
    expect(ctx.strokeRect).toHaveBeenCalled();
    expect(ctx.fillRect).toHaveBeenCalled();
  });
});
