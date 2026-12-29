/** Pure leaf types for the deterministic Tiny Strategy tactical battle engine. */

export type FactionKind = 'crimson' | 'cobalt' | 'amber' | 'emerald' | 'neutral';
export type PlayableFactionKind = Exclude<FactionKind, 'neutral'>;

export type TerrainKind =
  | 'plains'
  | 'forest'
  | 'mountain'
  | 'road_h'
  | 'road_v'
  | 'bridge_h'
  | 'sea'
  | 'shoal'
  | 'city'
  | 'hq';

export type UnitKind =
  | 'infantry'
  | 'tank'
  | 'artillery'
  | 'battleship'
  | 'submarine'
  | 'lander'
  | 'copter'
  | 'fighter'
  | 'bomber';

export type UnitDomain = 'ground' | 'water' | 'air';
export type MoveClass = 'foot' | 'tread' | 'ship' | 'air';
export type FacingDir = 'east' | 'west';

export interface GridCoord {
  readonly x: number;
  readonly y: number;
}

export interface TileState {
  readonly x: number;
  readonly y: number;
  readonly terrain: TerrainKind;
  readonly owner: FactionKind | null;
  readonly capturePoints: number;
}

export interface UnitState {
  readonly id: string;
  readonly type: UnitKind;
  readonly faction: PlayableFactionKind;
  readonly x: number;
  readonly y: number;
  readonly hp: number;
  readonly fuel: number;
  readonly ammo: number;
  readonly acted: boolean;
  readonly facing: FacingDir;
  readonly submerged: boolean;
  readonly capturing: boolean;
  readonly repairedThisTurn: boolean;
}

export interface DamageForecast {
  readonly attackerId: string;
  readonly defenderId: string;
  readonly damagePercent: number;
  readonly damageHp: number;
  readonly counterPercent: number;
  readonly counterHp: number;
  readonly isIndirect: boolean;
}

export interface CombatEvent {
  readonly eventId: number;
  readonly attackerId: string;
  readonly defenderId: string;
  readonly attackerType: UnitKind;
  readonly defenderType: UnitKind;
  readonly attackerFaction: PlayableFactionKind;
  readonly defenderFaction: PlayableFactionKind;
  readonly attackerPos: GridCoord;
  readonly defenderPos: GridCoord;
  readonly isIndirect: boolean;
  readonly damageHp: number;
  readonly damagePercent: number;
  readonly defenderSurvived: boolean;
  readonly counterDamageHp: number;
  readonly counterDamagePercent: number;
  readonly attackerSurvived: boolean;
}

export interface PendingMove {
  readonly unitId: string;
  readonly from: GridCoord;
  readonly to: GridCoord;
  readonly fuelCost: number;
}

export interface FactionEconomy {
  readonly funds: number;
  readonly coMeter: number;
  readonly coPowerActive: boolean;
}

export interface BattleState {
  readonly width: number;
  readonly height: number;
  readonly day: number;
  readonly activeFaction: PlayableFactionKind;
  readonly winner: PlayableFactionKind | null;
  readonly tiles: readonly TileState[];
  readonly units: readonly UnitState[];
  readonly cursor: GridCoord;
  readonly selectedUnitId: string | null;
  readonly plannedPath: readonly GridCoord[];
  readonly pendingMove: PendingMove | null;
  readonly lockedTargetId: string | null;
  readonly economies: Readonly<Record<PlayableFactionKind, FactionEconomy>>;
  readonly nextEventId: number;
  readonly nextUnitSeq: number;
  readonly lastCombatEvent: CombatEvent | null;
  readonly statusMessage: string;
}
