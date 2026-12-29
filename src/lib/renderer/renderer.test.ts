import { describe, expect, it, vi } from 'vitest';
import { createInitialBattleState } from '@/engine/battleMap';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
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
  const frames: Record<
    string,
    { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  > = {
    'terrain:plains:0': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:forest:0': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:mountain:0': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:road_h:0': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:road_v:0': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:bridge_h:0': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:bridge_h:1': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:bridge_h:2': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:sea:0': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:sea:1': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:sea:2': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:shoal:0': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:shoal:1': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:shoal:2': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:city:0': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:city:1': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:hq:0': { x: 1, y: 1, w: 32, h: 32 },
    'terrain:hq:1': { x: 1, y: 1, w: 32, h: 32 },
    'unit:infantry:idle:0': { x: 1, y: 1, w: 32, h: 32 },
    'unit:tank:idle:0': { x: 1, y: 1, w: 32, h: 32 },
    'unit:tank:move:0': { x: 1, y: 1, w: 32, h: 32 },
    'unit:submarine:idle:0': { x: 1, y: 1, w: 32, h: 32 },
    'unit:submarine:attack:0': { x: 1, y: 1, w: 32, h: 32 },
    'unit:submarine:attack:1': { x: 1, y: 1, w: 32, h: 32 },
    'unit:submarine:submerged:0': { x: 1, y: 1, w: 32, h: 32 },
    'fx:arrow_tail': { x: 1, y: 1, w: 32, h: 32 },
    'fx:arrow_straight': { x: 1, y: 1, w: 32, h: 32 },
    'fx:arrow_corner': { x: 1, y: 1, w: 32, h: 32 },
    'fx:arrow_head': { x: 1, y: 1, w: 32, h: 32 },
    'fx:explosion_0': { x: 1, y: 1, w: 32, h: 32 },
    'fx:explosion_1': { x: 1, y: 1, w: 32, h: 32 },
    'fx:badge_capture': { x: 1, y: 1, w: 32, h: 32 },
    'fx:badge_dive': { x: 1, y: 1, w: 32, h: 32 },
    'fx:badge_repair': { x: 1, y: 1, w: 32, h: 32 },
    'fx:badge_low_supply': { x: 1, y: 1, w: 32, h: 32 },
  };
  const img = {} as unknown as ImageBitmap;
  return {
    manifest: {
      version: '1.0.0',
      atlasSize: 512,
      tileSize: 32,
      extrudeBorderPx: 1,
      cellSize: 34,
      totalSprites: Object.keys(frames).length,
      frames,
    },
    ready: {
      crimson: img,
      cobalt: img,
      amber: img,
      emerald: img,
      neutral: img,
    },
    exhausted: {
      crimson: img,
      cobalt: img,
      amber: img,
      emerald: img,
      neutral: img,
    },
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

  it('maps projectile styles and evaluates combat strike + counter-attack timeline', () => {
    expect(projectileStyleForUnit('artillery')).toBe('shell');
    expect(projectileStyleForUnit('submarine')).toBe('torpedo');
    expect(projectileStyleForUnit('fighter')).toBe('missile');
    expect(projectileStyleForUnit('tank')).toBe('tracer');

    const reduce = createGameReducer();
    let state = createInitialGameState('render-combat-seed');
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 6, y: 4 } });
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

  it('renders all 6 layers including overlays, Fired Up FX, Low-HP smoke, targeting, and combat', () => {
    const reduce = createGameReducer();
    let state = createInitialGameState('render-full');
    state = reduce(state, {
      type: 'BATTLE_DEBUG_FIRED_UP',
      payload: { faction: 'crimson', active: true },
    });
    state = reduce(state, {
      type: 'BATTLE_DEBUG_SET_HP',
      payload: { unitId: 'os-tank-1', hp: 3 },
    });
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 5, y: 4 } });
    state = reduce(state, { type: 'BATTLE_SELECT_TILE', payload: { x: 6, y: 4 } });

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
        pendingMove: null,
      },
      atlas,
      scale: 2,
      nowMs: 300,
      reachableCoords: [{ x: 4, y: 2 }],
      attackRangeCoords: [{ x: 6, y: 4 }],
      lockedForecast: {
        attackerId: 'os-sub-1',
        defenderId: 'bm-sub-1',
        damagePercent: 62,
        damageHp: 6,
        counterPercent: 25,
        counterHp: 3,
        isIndirect: false,
      },
      combatStartMs: null,
    });
    expect(activeBefore).toBe(false);
    expect(ctx.imageSmoothingEnabled).toBe(false);
    expect(ctx.drawImage).toHaveBeenCalled();

    // Now trigger attack and render mid-combat frame
    state = reduce(state, { type: 'BATTLE_ATTACK' });
    const activeMid = renderBattleCanvas(ctx, {
      battle: state.battle,
      atlas,
      scale: 2,
      nowMs: 1295,
      reachableCoords: [],
      attackRangeCoords: [],
      lockedForecast: null,
      combatStartMs: 1000,
    });
    expect(activeMid).toBe(true);

    // Also render default initial board cleanly
    const activeDefault = renderBattleCanvas(ctx, {
      battle: createInitialBattleState(),
      atlas,
      scale: 1,
      nowMs: 0,
      reachableCoords: [],
      attackRangeCoords: [],
      lockedForecast: null,
      combatStartMs: null,
    });
    expect(activeDefault).toBe(false);
  });
});
