import { upscalePixelArt2x } from './pixel-grid.ts';
import { buildAirUnitFrame, type AirUnitId } from './unitsAir.ts';
import { buildGroundUnitFrame, type GroundUnitId } from './unitsGround.ts';
import { buildSeaUnitFrame, type SeaUnitId } from './unitsSea.ts';

export type UnitTypeId = GroundUnitId | AirUnitId | SeaUnitId;
export type UnitAnimState = 'idle' | 'move' | 'attack' | 'submerged' | 'stealth';

const GROUND_SET = new Set<string>([
  'infantry_squad',
  'anti_armor_squad',
  'scout_car',
  'supply_truck',
  'ifv',
  'main_battle_tank',
  'heavy_tank',
  'sp_artillery',
  'rocket_artillery',
  'mobile_aa',
  'sam_battery',
]);

const SEA_SET = new Set<string>([
  'guided_destroyer',
  'missile_cruiser',
  'attack_submarine',
  'amphibious_lander',
]);

function isGroundId(id: UnitTypeId): id is GroundUnitId {
  return GROUND_SET.has(id);
}

function isSeaId(id: UnitTypeId): id is SeaUnitId {
  return SEA_SET.has(id);
}

/** Build a crisp 64x64 unit frame via palette-preserving Scale2x/EPX refinement. */
export function buildUnitFrame(id: UnitTypeId, state: UnitAnimState, frame: number): string[] {
  let raw32: string[];
  if (isGroundId(id)) {
    const gState = state === 'move' || state === 'attack' ? state : 'idle';
    raw32 = buildGroundUnitFrame(id, gState, frame);
  } else if (isSeaId(id)) {
    const sState = state === 'stealth' ? 'idle' : state;
    raw32 = buildSeaUnitFrame(id, sState, frame);
  } else {
    const aState = state === 'submerged' ? 'idle' : state;
    raw32 = buildAirUnitFrame(id, aState, frame);
  }
  return upscalePixelArt2x(raw32, true);
}
