import manifestData from '../../assets.manifest.json' with { type: 'json' };
import { buildFxTile, FX_TILE_IDS, type FxTileId } from './fx.ts';
import { buildTerrainFrame, type TerrainId } from './terrain.ts';
import { buildUnitFrame, type UnitAnimState, type UnitTypeId } from './units.ts';

export const ASSETS_MANIFEST = manifestData;

export interface ManifestRow {
  readonly key: string;
  readonly kind: 'terrain' | 'unit';
  readonly id: string;
  readonly state?: UnitAnimState;
  readonly domain?: 'ground' | 'water' | 'air';
  readonly factionSwappable: boolean;
  readonly minBaselineY?: number;
  readonly maxBaselineY?: number;
  readonly frames: readonly string[][];
}

export interface FxSpriteEntry {
  readonly id: FxTileId;
  readonly rows: readonly string[];
}

const TERRAIN_IDS: Readonly<Record<string, TerrainId | undefined>> = {
  plains: 'plains',
  forest: 'forest',
  mountain: 'mountain',
  road_h: 'road_h',
  road_v: 'road_v',
  bridge_h: 'bridge_h',
  sea: 'sea',
  shoal: 'shoal',
  city: 'city',
  hq: 'hq',
};

const UNIT_IDS: Readonly<Record<string, UnitTypeId | undefined>> = {
  infantry: 'infantry',
  tank: 'tank',
  artillery: 'artillery',
  battleship: 'battleship',
  submarine: 'submarine',
  lander: 'lander',
  copter: 'copter',
  fighter: 'fighter',
  bomber: 'bomber',
};

const STATE_IDS: Readonly<Record<string, UnitAnimState | undefined>> = {
  idle: 'idle',
  move: 'move',
  attack: 'attack',
  submerged: 'submerged',
};

const DOMAIN_IDS: Readonly<Record<string, 'ground' | 'water' | 'air' | undefined>> = {
  ground: 'ground',
  water: 'water',
  air: 'air',
};

/** Build every manifest row (terrain + unit states) in deterministic manifest order. */
export function buildManifestRows(): readonly ManifestRow[] {
  const rows: ManifestRow[] = [];

  for (const terrain of ASSETS_MANIFEST.terrain) {
    const terrainId = TERRAIN_IDS[terrain.id];
    if (!terrainId) throw new Error(`Unknown manifest terrain id: ${terrain.id}`);
    const frames: string[][] = [];
    for (let f = 0; f < terrain.frames; f += 1) {
      frames.push(buildTerrainFrame(terrainId, f));
    }
    rows.push({
      key: `terrain:${terrainId}`,
      kind: 'terrain',
      id: terrainId,
      factionSwappable: Boolean('factionSwappable' in terrain && terrain.factionSwappable),
      frames,
    });
  }

  for (const unit of ASSETS_MANIFEST.units) {
    const unitId = UNIT_IDS[unit.id];
    const domain = DOMAIN_IDS[unit.domain];
    if (!unitId || !domain) throw new Error(`Unknown manifest unit: ${unit.id}`);
    for (const [rawState, frameCount] of Object.entries(unit.states)) {
      const state = STATE_IDS[rawState];
      if (!state || typeof frameCount !== 'number') continue;
      const frames: string[][] = [];
      for (let f = 0; f < frameCount; f += 1) {
        frames.push(buildUnitFrame(unitId, state, f));
      }
      rows.push({
        key: `unit:${unitId}:${state}`,
        kind: 'unit',
        id: unitId,
        state,
        domain,
        factionSwappable: true,
        minBaselineY: unit.minBaselineY,
        maxBaselineY: unit.maxBaselineY,
        frames,
      });
    }
  }

  return rows;
}

export function buildFxCatalog(): readonly FxSpriteEntry[] {
  return FX_TILE_IDS.map((id) => ({ id, rows: buildFxTile(id) }));
}
