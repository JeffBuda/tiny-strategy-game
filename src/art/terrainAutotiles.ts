import { makePlains } from './terrain.ts';
import {
  makeBridgeVariant,
  makeForestMask,
  makeMountainMask,
  makeRiverMask,
  makeRoadMask,
  makeShoalMask,
} from './terrainBase.ts';

export interface TerrainSpriteRow {
  readonly key: string;
  readonly id: string;
  readonly frames: readonly string[][];
}

const ALL_16_MASKS: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

/**
 * Generates ALL 64x64 adjacency permutation tiles:
 * - Roads: all 16 cardinal masks (road_0 .. road_15)
 * - Rivers: all 16 cardinal masks x 3 animated frames (river_0 .. river_15)
 * - Shoals: all 16 cardinal land-adjacency masks x 3 animated frames (shoal_0 .. shoal_15)
 * - Forests: all 16 cardinal forest-adjacency masks (forest_0 .. forest_15)
 * - Mountains: all 16 cardinal mountain-adjacency masks (mountain_0 .. mountain_15)
 * - Bridges: all 4 orientation x underlying-water variants x 3 animated frames
 * - Plains: 3 additional subtle meadow variants for natural open fields
 */
export function buildTerrainAutotileRows(): readonly TerrainSpriteRow[] {
  const rows: TerrainSpriteRow[] = [];

  for (const variant of [1, 2, 3]) {
    rows.push({
      key: `terrain:plains_${variant}`,
      id: `plains_${variant}`,
      frames: [makePlains(variant)],
    });
  }

  for (const mask of ALL_16_MASKS) {
    rows.push({
      key: `terrain:road_${mask}`,
      id: `road_${mask}`,
      frames: [makeRoadMask(mask)],
    });
  }

  for (const mask of ALL_16_MASKS) {
    rows.push({
      key: `terrain:forest_${mask}`,
      id: `forest_${mask}`,
      frames: [makeForestMask(mask)],
    });
  }

  for (const mask of ALL_16_MASKS) {
    rows.push({
      key: `terrain:mountain_${mask}`,
      id: `mountain_${mask}`,
      frames: [makeMountainMask(mask)],
    });
  }

  for (const mask of ALL_16_MASKS) {
    rows.push({
      key: `terrain:river_${mask}`,
      id: `river_${mask}`,
      frames: [0, 1, 2].map((f) => makeRiverMask(mask, f)),
    });
  }

  for (const mask of ALL_16_MASKS) {
    rows.push({
      key: `terrain:shoal_${mask}`,
      id: `shoal_${mask}`,
      frames: [0, 1, 2].map((f) => makeShoalMask(mask, f)),
    });
  }

  const bridgeSpecs: readonly {
    readonly id: string;
    readonly orientation: 'h' | 'v';
    readonly water: 'sea' | 'river';
  }[] = [
    { id: 'bridge_h_sea', orientation: 'h', water: 'sea' },
    { id: 'bridge_v_sea', orientation: 'v', water: 'sea' },
    { id: 'bridge_h_river', orientation: 'h', water: 'river' },
    { id: 'bridge_v_river', orientation: 'v', water: 'river' },
  ];

  for (const spec of bridgeSpecs) {
    rows.push({
      key: `terrain:${spec.id}`,
      id: spec.id,
      frames: [0, 1, 2].map((f) => makeBridgeVariant(spec.orientation, spec.water, f)),
    });
  }

  return rows;
}
