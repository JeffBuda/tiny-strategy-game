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

export function buildUnitFrame(id: UnitTypeId, state: UnitAnimState, frame: number): string[] {
  if (isGroundId(id)) {
    const gState = state === 'move' || state === 'attack' ? state : 'idle';
    return buildGroundUnitFrame(id, gState, frame);
  }
  if (isSeaId(id)) {
    const sState = state === 'stealth' ? 'idle' : state;
    return buildSeaUnitFrame(id, sState, frame);
  }
  const aState = state === 'submerged' ? 'idle' : state;
  return buildAirUnitFrame(id, aState, frame);
}
