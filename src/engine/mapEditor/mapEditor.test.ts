import { describe, expect, it } from 'vitest';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import { getTacticalConfig } from '@/engine/tacticsCatalog';
import {
  applyEditorToolAt,
  clearEditorMap,
  cloneBuiltinMapToCustom,
  computeMirroredTargets,
  createMapEditorSession,
  createStarterCustomMap,
  loadMapEditorConfig,
  parseCustomMapJson,
  redoEditor,
  resizeEditorMap,
  serializeCustomMapJson,
  setEditorOwner,
  setEditorSymmetry,
  setEditorTerrain,
  setEditorTool,
  undoEditor,
  updateEditorMeta,
  validateCustomMap,
} from '@/engine/mapEditor/index';
import { deepFreeze } from '@/test/deepFreeze';

const CONFIG = getTacticalConfig();

describe('Map Editor pure engine (Terrain + Properties + Symmetry + Validation + JSON)', () => {
  it('creates a valid playable starter custom map and supports built-in map cloning', () => {
    const cfg = loadMapEditorConfig();
    expect(cfg.minWidth).toBe(6);
    expect(cfg.maxWidth).toBe(24);
    expect(cfg.minHeight).toBe(6);
    expect(cfg.maxHeight).toBe(16);

    const starter = createStarterCustomMap('map-1', { nowMs: 100 });
    const check = validateCustomMap(starter, CONFIG);
    expect(check.ok).toBe(true);
    expect(check.activePlayers).toEqual(['p1', 'p2']);
    expect(starter.properties).toHaveLength(4);

    const blank = createStarterCustomMap('blank-1', { blank: true });
    const blankCheck = validateCustomMap(blank, CONFIG);
    expect(blankCheck.ok).toBe(false);
    expect(blankCheck.errors.some((e) => e.code === 'NEED_TWO_HQS')).toBe(true);

    const remix = cloneBuiltinMapToCustom('island-strait', 'remix-1', 200);
    expect(remix.name).toContain('Remix');
    expect(validateCustomMap(remix, CONFIG).ok).toBe(true);
  });

  it('paints with horizontal, vertical, and rotational symmetry, swapping property owners cleanly', () => {
    expect(computeMirroredTargets({ x: 1, y: 2 }, 10, 6, 'none')).toHaveLength(1);
    expect(computeMirroredTargets({ x: 1, y: 2 }, 10, 6, 'horizontal')).toEqual([
      { coord: { x: 1, y: 2 }, isMirror: false },
      { coord: { x: 8, y: 2 }, isMirror: true },
    ]);
    expect(computeMirroredTargets({ x: 1, y: 1 }, 10, 6, 'vertical')).toEqual([
      { coord: { x: 1, y: 1 }, isMirror: false },
      { coord: { x: 1, y: 4 }, isMirror: true },
    ]);
    expect(computeMirroredTargets({ x: 1, y: 1 }, 10, 6, 'rotational')).toEqual([
      { coord: { x: 1, y: 1 }, isMirror: false },
      { coord: { x: 8, y: 4 }, isMirror: true },
    ]);

    let session = createMapEditorSession(
      createStarterCustomMap('sym-1', { width: 8, height: 6, blank: true })
    );
    session = setEditorSymmetry(session, 'horizontal');
    session = setEditorTerrain(session, 'hq');
    session = setEditorOwner(session, 'p1');
    session = applyEditorToolAt(deepFreeze(session), { x: 0, y: 2 }, CONFIG);

    // P1 HQ at (0,2) automatically mirrors to P2 HQ at (7,2)!
    expect(session.draft.properties).toEqual([
      { id: 'prop_0_2', type: 'hq', owner: 'p1', x: 0, y: 2 },
      { id: 'prop_7_2', type: 'hq', owner: 'p2', x: 7, y: 2 },
    ]);

    // Painting a p3 Factory vertically mirrors to p4
    session = setEditorSymmetry(session, 'vertical');
    session = setEditorTerrain(session, 'factory');
    session = setEditorOwner(session, 'p3');
    session = applyEditorToolAt(deepFreeze(session), { x: 2, y: 0 }, CONFIG);
    expect(session.draft.properties.find((p) => p.x === 2 && p.y === 5)?.owner).toBe('p4');

    // Silo always stamps neutral owner even when a faction is selected
    session = setEditorSymmetry(session, 'none');
    session = setEditorTerrain(session, 'silo');
    session = applyEditorToolAt(deepFreeze(session), { x: 4, y: 3 }, CONFIG);
    expect(session.draft.properties.find((p) => p.x === 4 && p.y === 3)?.owner).toBeNull();
  });

  it('supports flood fill, eraser, resize, clear, metadata updates, and undo/redo history', () => {
    let session = createMapEditorSession(createStarterCustomMap('ops-1', { width: 8, height: 6 }));
    session = setEditorSymmetry(session, 'none');
    session = setEditorTerrain(session, 'sea');
    session = setEditorTool(session, 'fill');
    session = applyEditorToolAt(deepFreeze(session), { x: 0, y: 0 }, CONFIG);
    expect(session.draft.tiles[0]?.[0]).toBe('sea');
    expect(session.undoStack).toHaveLength(1);

    // Undo restores plains
    session = undoEditor(deepFreeze(session));
    expect(session.draft.tiles[0]?.[0]).toBe('plain');
    expect(session.redoStack).toHaveLength(1);

    // Redo re-applies sea
    session = redoEditor(deepFreeze(session));
    expect(session.draft.tiles[0]?.[0]).toBe('sea');

    // Eraser resets a tile + removes property at (1,3)
    session = setEditorTool(session, 'eraser');
    session = applyEditorToolAt(deepFreeze(session), { x: 1, y: 3 }, CONFIG);
    expect(session.draft.tiles[3]?.[1]).toBe('plain');
    expect(session.draft.properties.find((p) => p.x === 1 && p.y === 3)).toBeUndefined();

    // Resize preserves in-bounds cells and prunes out-of-bounds properties
    session = resizeEditorMap(deepFreeze(session), 10, 7);
    expect(session.draft.width).toBe(10);
    expect(session.draft.height).toBe(7);

    // Clear removes all properties and fills default terrain
    session = clearEditorMap(deepFreeze(session));
    expect(session.draft.properties).toHaveLength(0);

    // Metadata updates clamp funds and preserve immutability
    session = updateEditorMeta(deepFreeze(session), {
      name: 'Twin Cliffs',
      description: 'Custom test arena',
      startingFunds: 8000,
    });
    expect(session.draft.name).toBe('Twin Cliffs');
    expect(session.draft.startingFunds.p1).toBe(8000);
  });

  it('catches every validation error and round-trips versioned JSON export/import cleanly', () => {
    // Missing production facility + low funds warning + neutral HQ + duplicate HQ
    const base = createStarterCustomMap('val-1', { width: 8, height: 6, blank: true });
    let s = createMapEditorSession(base);
    s = setEditorSymmetry(s, 'none');
    s = setEditorTerrain(s, 'hq');
    s = setEditorOwner(s, null);
    s = applyEditorToolAt(s, { x: 0, y: 0 }, CONFIG);
    s = setEditorOwner(s, 'p1');
    s = applyEditorToolAt(s, { x: 1, y: 0 }, CONFIG);
    s = applyEditorToolAt(s, { x: 2, y: 0 }, CONFIG);
    s = setEditorOwner(s, 'p2');
    s = applyEditorToolAt(s, { x: 7, y: 0 }, CONFIG);
    s = updateEditorMeta(s, { startingFunds: 500 });

    const res = validateCustomMap(s.draft, CONFIG);
    expect(res.ok).toBe(false);
    expect(res.errors.map((e) => e.code)).toContain('NEUTRAL_HQ');
    expect(res.errors.map((e) => e.code)).toContain('MULTIPLE_HQS');
    expect(res.errors.map((e) => e.code)).toContain('NO_PRODUCTION');
    expect(res.warnings.map((w) => w.code)).toContain('LOW_FUNDS');

    // Valid JSON export & import round-trip
    const good = createStarterCustomMap('json-1', { name: 'Harbor Run', nowMs: 555 });
    const exported = serializeCustomMapJson(good);
    const imported = parseCustomMapJson(exported, CONFIG);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.map.name).toBe('Harbor Run');
      expect(imported.map.properties).toEqual(good.properties);
    }

    // Malformed & invalid geometry rejected cleanly
    expect(parseCustomMapJson('{not json', CONFIG).ok).toBe(false);
    expect(parseCustomMapJson('{"foo":1}', CONFIG).ok).toBe(false);
    expect(
      parseCustomMapJson(
        JSON.stringify({
          name: 'Bad',
          width: 2,
          height: 2,
          tiles: [
            ['plain', 'plain'],
            ['plain', 'plain'],
          ],
          properties: [],
        }),
        CONFIG
      ).ok
    ).toBe(false);
  });

  it('launches a custom map into BattleState and resets cleanly to it', () => {
    const reduce = createGameReducer();
    const custom = createStarterCustomMap('play-1', { name: 'Custom Basin', nowMs: 999 });

    let state = reduce(createInitialGameState('custom-seed'), {
      type: 'BATTLE_START_CUSTOM_MAP',
      payload: { map: custom },
    });
    expect(state.battle.mapName).toBe('Custom Basin');
    expect(state.battle.customMap?.id).toBe('play-1');
    expect(Object.keys(state.battle.tactical.units)).toHaveLength(0);

    // Produce an Infantry from Crimson Factory on Turn 1, then reset -> stays on Custom Basin!
    const fac = Object.values(state.battle.tactical.properties).find(
      (p) => p?.owner === 'p1' && p.type === 'factory'
    );
    expect(fac).toBeDefined();
    if (fac) {
      state = reduce(deepFreeze(state), {
        type: 'BATTLE_PRODUCE_UNIT',
        payload: { factoryId: fac.id, unitType: 'infantry_squad' },
      });
      expect(Object.keys(state.battle.tactical.units)).toHaveLength(1);
    }

    state = reduce(deepFreeze(state), { type: 'BATTLE_RESET' });
    expect(state.battle.mapName).toBe('Custom Basin');
    expect(Object.keys(state.battle.tactical.units)).toHaveLength(0);
  });
});
