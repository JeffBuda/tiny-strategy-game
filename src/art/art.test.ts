import { describe, expect, it } from 'vitest';
import { ASSETS_MANIFEST, buildFxCatalog, buildManifestRows } from './catalog';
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
import { PixelGrid } from './pixel-grid';
import { STATE_VISUALS } from './state-visuals.config';

describe('32x32 programmatic pixel-art pipeline', () => {
  it('compiles every manifest terrain and unit state with exact 32x32 grids', () => {
    const rows = buildManifestRows();
    const expectedRows =
      ASSETS_MANIFEST.terrain.length +
      ASSETS_MANIFEST.units.reduce((acc, u) => acc + Object.keys(u.states).length, 0);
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
        expect(frame).toHaveLength(32);
        for (const line of frame) {
          expect(line).toHaveLength(32);
        }
      }
    }
  });

  it('compiles all shared FX tiles (arrows, 5-frame explosion, micro-badges)', () => {
    const fx = buildFxCatalog();
    expect(fx.length).toBe(13);
    for (const entry of fx) {
      expect(entry.rows).toHaveLength(32);
      for (const line of entry.rows) {
        expect(line).toHaveLength(32);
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

  it('supports PixelGrid primitives and outline pass cleanly', () => {
    const g = new PixelGrid('.');
    g.rect(10, 10, 4, 4, '2');
    g.outline('K');
    expect(g.get(9, 10)).toBe('K');
    expect(g.get(10, 10)).toBe('2');
    expect(g.get(-1, -1)).toBe('.');
    g.muzzleFlash(20, 20, 0);
    g.muzzleFlash(20, 20, 1);
    g.muzzleFlash(20, 20, 2);
    expect(g.toRows()).toHaveLength(32);
    expect(STATE_VISUALS.tileSize).toBe(32);
    expect(STATE_VISUALS.extrudedCellSize).toBe(34);
  });
});
