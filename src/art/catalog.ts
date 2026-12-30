import manifestData from '../../assets.manifest.json' with { type: 'json' };
import { buildFxTile, FX_TILE_IDS, type FxTileId } from './fx.ts';
import { buildTerrainFrame, type TerrainId } from './terrain.ts';
import { buildTerrainAutotileRows, type TerrainSpriteRow } from './terrainAutotiles.ts';
import { buildTerrainTransitionRows } from './terrainTransitions.ts';
import { buildUnitFrame, type UnitAnimState, type UnitTypeId } from './units.ts';

export const ASSETS_MANIFEST = manifestData;
export type { TerrainSpriteRow };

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
  river: 'river',
  bridge_h: 'bridge_h',
  sea: 'sea',
  shoal: 'shoal',
  reef: 'reef',
  city: 'city',
  factory: 'factory',
  airport: 'airport',
  port: 'port',
  hq: 'hq',
  silo: 'silo',
  silo_spent: 'silo_spent',
};

const UNIT_IDS: Readonly<Record<string, UnitTypeId | undefined>> = {
  infantry_squad: 'infantry_squad',
  anti_armor_squad: 'anti_armor_squad',
  scout_car: 'scout_car',
  supply_truck: 'supply_truck',
  ifv: 'ifv',
  main_battle_tank: 'main_battle_tank',
  heavy_tank: 'heavy_tank',
  sp_artillery: 'sp_artillery',
  rocket_artillery: 'rocket_artillery',
  mobile_aa: 'mobile_aa',
  sam_battery: 'sam_battery',
  utility_copter: 'utility_copter',
  heavy_tiltrotor: 'heavy_tiltrotor',
  attack_copter: 'attack_copter',
  strike_uav: 'strike_uav',
  attack_jet: 'attack_jet',
  air_superiority_fighter: 'air_superiority_fighter',
  stealth_multirole: 'stealth_multirole',
  tactical_airlifter: 'tactical_airlifter',
  strategic_airlifter: 'strategic_airlifter',
  guided_destroyer: 'guided_destroyer',
  missile_cruiser: 'missile_cruiser',
  attack_submarine: 'attack_submarine',
  amphibious_lander: 'amphibious_lander',
};

const STATE_IDS: Readonly<Record<string, UnitAnimState | undefined>> = {
  idle: 'idle',
  move: 'move',
  attack: 'attack',
  submerged: 'submerged',
  stealth: 'stealth',
};

const DOMAIN_IDS: Readonly<Record<string, 'ground' | 'water' | 'air' | undefined>> = {
  ground: 'ground',
  water: 'water',
  air: 'air',
};

/** Build every manifest row (17 canonical terrain tiles + 24 unit states) at 64x64. */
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

export function buildTerrainAutotiles(): readonly TerrainSpriteRow[] {
  return buildTerrainAutotileRows();
}

export function buildTerrainTransitions(): readonly TerrainSpriteRow[] {
  return buildTerrainTransitionRows();
}

export function buildFxCatalog(): readonly FxSpriteEntry[] {
  return FX_TILE_IDS.map((id) => ({ id, rows: buildFxTile(id) }));
}
