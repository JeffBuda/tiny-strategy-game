import { describe, expect, it } from 'vitest';
import {
  ASSETS_MANIFEST,
  buildFxCatalog,
  buildManifestRows,
  buildTerrainAutotiles,
  buildTerrainTransitions,
} from './catalog';
import {
  exhaustRgb,
  FACTION_IDS,
  hexToRgb,
  PALETTE,
  PLAYABLE_FACTIONS,
  relativeLuminance,
  resolvePaletteHex,
  resolvePaletteRgb,
} from './palette';
import { createTileGrid, NATIVE_TILE_SIZE, PixelGrid, upscalePixelArt2x } from './pixel-grid';
import { STATE_VISUALS } from './state-visuals.config';

describe('64x64 programmatic pixel-art pipeline', () => {
  it('compiles every manifest terrain and unit state with exact 64x64 grids', () => {
    const rows = buildManifestRows();
    const expectedRows =
      ASSETS_MANIFEST.terrain.length +
      ASSETS_MANIFEST.units.reduce((acc, u) => acc + Object.keys(u.states).length, 0);
    expect(ASSETS_MANIFEST.tileSize).toBe(64);
    expect(ASSETS_MANIFEST.terrain).toHaveLength(17);
    expect(ASSETS_MANIFEST.units).toHaveLength(24);
    expect(rows).toHaveLength(expectedRows);

    const keys = new Set(rows.map((r) => r.key));
    expect(keys.has('terrain:silo')).toBe(true);
    expect(keys.has('terrain:silo_spent')).toBe(true);
    expect(keys.has('terrain:factory')).toBe(true);
    expect(keys.has('terrain:airport')).toBe(true);
    expect(keys.has('terrain:port')).toBe(true);
    expect(keys.has('unit:stealth_multirole:stealth')).toBe(true);
    expect(keys.has('unit:attack_submarine:submerged')).toBe(true);

    for (const row of rows) {
      expect(row.frames.length).toBeGreaterThan(0);
      expect(row.frames.length).toBeLessThanOrEqual(ASSETS_MANIFEST.maxFramesPerRow);
      for (const frame of row.frames) {
        expect(frame).toHaveLength(NATIVE_TILE_SIZE);
        for (const line of frame) {
          expect(line).toHaveLength(NATIVE_TILE_SIZE);
        }
      }
    }
  });

  it('compiles all 16 adjacency permutations for roads, rivers, shoals, forests, mountains, and 4 bridge variants at 64x64', () => {
    const autotiles = buildTerrainAutotiles();
    const keys = new Set(autotiles.map((r) => r.key));

    for (let mask = 0; mask < 16; mask += 1) {
      expect(keys.has(`terrain:road_${mask}`)).toBe(true);
      expect(keys.has(`terrain:river_${mask}`)).toBe(true);
      expect(keys.has(`terrain:shoal_${mask}`)).toBe(true);
      expect(keys.has(`terrain:forest_${mask}`)).toBe(true);
      expect(keys.has(`terrain:mountain_${mask}`)).toBe(true);
    }
    expect(keys.has('terrain:bridge_h_sea')).toBe(true);
    expect(keys.has('terrain:bridge_v_sea')).toBe(true);
    expect(keys.has('terrain:bridge_h_river')).toBe(true);
    expect(keys.has('terrain:bridge_v_river')).toBe(true);
    expect(keys.has('terrain:plains_1')).toBe(true);
    expect(keys.has('terrain:plains_2')).toBe(true);
    expect(keys.has('terrain:plains_3')).toBe(true);

    for (const entry of autotiles) {
      expect(entry.frames.length).toBeGreaterThan(0);
      for (const frame of entry.frames) {
        expect(frame).toHaveLength(64);
        for (const line of frame) {
          expect(line).toHaveLength(64);
        }
      }
    }
  });

  it('compiles all smooth terrain-to-terrain edge and corner transition overlays at 64x64', () => {
    const transitions = buildTerrainTransitions();
    const keys = new Set(transitions.map((r) => r.key));

    for (const dir of ['n', 'e', 's', 'w']) {
      expect(keys.has(`trans:coast_${dir}`)).toBe(true);
      expect(keys.has(`trans:shallow_${dir}`)).toBe(true);
      expect(keys.has(`trans:sand_edge_${dir}`)).toBe(true);
      expect(keys.has(`trans:forest_edge_${dir}`)).toBe(true);
      expect(keys.has(`trans:mountain_edge_${dir}`)).toBe(true);
      expect(keys.has(`trans:road_apron_${dir}`)).toBe(true);
      expect(keys.has(`trans:bridge_cap_${dir}`)).toBe(true);
      expect(keys.has(`trans:estuary_${dir}`)).toBe(true);
      expect(keys.has(`trans:port_land_${dir}`)).toBe(true);
    }
    for (const corner of ['nw', 'ne', 'se', 'sw']) {
      expect(keys.has(`trans:coast_${corner}`)).toBe(true);
      expect(keys.has(`trans:coast_in_${corner}`)).toBe(true);
      expect(keys.has(`trans:shallow_${corner}`)).toBe(true);
      expect(keys.has(`trans:sand_edge_${corner}`)).toBe(true);
      expect(keys.has(`trans:forest_edge_${corner}`)).toBe(true);
      expect(keys.has(`trans:mountain_edge_${corner}`)).toBe(true);
    }

    for (const entry of transitions) {
      for (const frame of entry.frames) {
        expect(frame).toHaveLength(64);
        for (const line of frame) {
          expect(line).toHaveLength(64);
        }
      }
    }
  });

  it('compiles all shared FX tiles (arrows, 5-frame explosion, micro-badges) at 64x64', () => {
    const fx = buildFxCatalog();
    expect(fx.length).toBe(13);
    for (const entry of fx) {
      expect(entry.rows).toHaveLength(64);
      for (const line of entry.rows) {
        expect(line).toHaveLength(64);
      }
    }
  });

  it('resolves all faction palettes and programmatic exhausted Wait pass', () => {
    expect(FACTION_IDS).toContain('neutral');
    expect(PLAYABLE_FACTIONS).toHaveLength(4);
    expect(resolvePaletteHex('.', 'crimson')).toBeNull();
    expect(resolvePaletteRgb('.', 'crimson')).toBeNull();

    for (const faction of FACTION_IDS) {
      const hex = resolvePaletteHex('2', faction);
      expect(hex).toBe(PALETTE.factions[faction]['2']);
      const ready = resolvePaletteRgb('2', faction, false);
      const wait = resolvePaletteRgb('2', faction, true);
      expect(ready).not.toBeNull();
      expect(wait).not.toBeNull();
      if (ready && wait) {
        expect(relativeLuminance(wait)).toBeLessThan(relativeLuminance(ready));
      }
    }

    const inkReady = resolvePaletteRgb('K', 'crimson', false);
    const inkWait = resolvePaletteRgb('K', 'crimson', true);
    expect(inkWait).toEqual(inkReady);
    expect(exhaustRgb(hexToRgb('#FF8A7A')).r).toBeLessThan(200);
  });

  it('supports PixelGrid primitives, 64x64 tile grids, and outline-preserving 2x upscaling', () => {
    const g32 = new PixelGrid('.');
    g32.rect(10, 10, 4, 4, '2');
    g32.outline('K');
    expect(g32.get(9, 10)).toBe('K');
    expect(g32.get(10, 10)).toBe('2');
    expect(g32.get(-1, -1)).toBe('.');
    g32.muzzleFlash(20, 20, 0);
    g32.muzzleFlash(20, 20, 1);
    g32.muzzleFlash(20, 20, 2);
    expect(g32.toRows()).toHaveLength(32);

    const up = upscalePixelArt2x(g32.toRows(), true);
    expect(up).toHaveLength(64);
    expect(up[0]).toHaveLength(64);

    const g64 = createTileGrid('.');
    g64.ellipse(32, 32, 0, 0, '2');
    g64.ellipse(32, 32, 10, 10, '2');
    g64.outline('K');
    expect(g64.toRows()).toHaveLength(64);

    expect(STATE_VISUALS.tileSize).toBe(64);
    expect(STATE_VISUALS.displayTileSize).toBe(32);
    expect(STATE_VISUALS.extrudedCellSize).toBe(66);
  });
});
