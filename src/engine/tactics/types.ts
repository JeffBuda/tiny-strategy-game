/**
 * Pure data-driven contracts for the standalone Tiny Strategy tactical engine.
 * Unit and terrain registries are open string IDs validated from config/*.json—
 * adding or swapping unit packs requires zero engine recompilation.
 */

export type PlayerId = 'p1' | 'p2' | 'p3' | 'p4';
export type UnitTypeId = string;
export type TerrainTypeId = string;
export type MoveType = string;
export type TransportClass = string;
export type WeatherId = string;
export type FuelCostMode = 'terrainCost' | 'perTile';
export type HpScalingMode = 'visual' | 'exact';
export type HqCapturePropertyTransfer = 'capturer' | 'neutral';
export type EliminationRule = 'zero_units' | 'zero_units_and_production';
export type WeaponSlot = 'primary' | 'secondary';
export type DomainKind = 'ground' | 'air' | 'sea';
export type TurnPhase = 'TURN_START' | 'ORDERS' | 'RESOLVING' | 'GAME_OVER';

export interface PRNGState {
  readonly seed: number;
  readonly callCount: number;
}

export interface Coordinates {
  readonly x: number;
  readonly y: number;
}

export interface CombatRulesConfig {
  readonly luckMin: number;
  readonly luckMax: number;
  readonly hpScalingMode: HpScalingMode;
  readonly terrainDefenseScalesWithHp: boolean;
  readonly terrainDefenseAppliesToDomains: readonly DomainKind[];
  readonly terrainDefensePerStar: number;
  readonly minDefenseMultiplier: number;
  readonly maxDefenseMultiplier: number;
  readonly siloDamageHp: number;
  readonly siloRadius: number;
  readonly siloMinRemainingHp: number;
}

export interface TacticalRulesConfig {
  readonly schemaVersion: number;
  readonly hpMax: number;
  readonly hpVisualDivisor: number;
  readonly capturePointsMax: number;
  readonly repairHpPerTurn: number;
  readonly defaultPropertyIncome: number;
  readonly startingFunds: number;
  readonly maxCarryNestingDepth: number;
  readonly fuelCostMode: FuelCostMode;
  readonly unloadedUnitCanAct: boolean;
  readonly airPassesOverSurfaceEnemies: boolean;
  readonly minVision: number;
  readonly hqCapturePropertyTransfer: HqCapturePropertyTransfer;
  readonly eliminationRule: EliminationRule;
  readonly outOfFuelDestroyDomains: readonly DomainKind[];
  readonly outOfFuelDestroyWhenSubmerged: boolean;
  readonly outOfFuelDestroyWhenStealthed: boolean;
  readonly combat: CombatRulesConfig;
}

export interface UnitArchetypeConfig {
  readonly id: UnitTypeId;
  readonly domain: DomainKind;
  readonly moveType: MoveType;
  readonly transportClass: TransportClass;
  readonly move: number;
  readonly cost: number;
  readonly maxFuel: number;
  readonly dailyFuelBurn: number;
  readonly stealthFuelBurn: number;
  readonly maxAmmo: number;
  readonly range: readonly [number, number] | null;
  readonly vision: number;
  readonly defenseModifier: number;
  readonly canCapture: boolean;
  readonly canSupply: boolean;
  readonly canSubmerge: boolean;
  readonly canStealth: boolean;
  readonly canTargetSubmerged: boolean;
  readonly canTargetStealthed: boolean;
  readonly canMoveAndFire: boolean;
  readonly resupplyDomains: readonly DomainKind[];
  readonly carryCapacity: number;
  readonly canCarry: readonly TransportClass[];
  readonly unloadTerrainAllowlist: readonly TerrainTypeId[] | null;
}

export interface WeatherArchetypeConfig {
  readonly id: WeatherId;
  readonly label: string;
  readonly visionModifier: number;
  readonly fuelBurnMultiplier: number;
  readonly attackMultiplier: number;
  readonly defenseMultiplier: number;
  readonly indirectRangeModifier: number;
  readonly moveCostMultipliers: Readonly<Record<MoveType, number | undefined>>;
  readonly terrainMoveOverrides: Readonly<
    Record<TerrainTypeId, Readonly<Record<MoveType, number | undefined>> | undefined>
  >;
}

export interface TerrainArchetypeConfig {
  readonly id: TerrainTypeId;
  readonly defenseStars: number;
  readonly moveCosts: Readonly<Record<MoveType, number | null>>;
  readonly isProperty: boolean;
  readonly capturable: boolean;
  readonly income: number;
  readonly repairs: readonly DomainKind[];
  readonly resupplies: readonly DomainKind[];
  readonly produces: readonly DomainKind[];
  readonly isHQ: boolean;
  readonly isSilo: boolean;
  readonly hidesUnitsInFoW: boolean;
  readonly visionBonus: number;
}

export interface FactionRampConfig {
  readonly '1': string;
  readonly '2': string;
  readonly '3': string;
  readonly '4': string;
}

export interface FactionConfig {
  readonly id: string;
  readonly playerSlot: PlayerId;
  readonly label: string;
  readonly shortLabel: string;
  readonly ramp: FactionRampConfig;
}

export interface UnitChromeEntry {
  readonly name: string;
  readonly shortName: string;
  readonly primaryWeapon: string | null;
  readonly secondaryWeapon: string | null;
  readonly notes: string;
}

export interface ThemeChromeConfig {
  readonly themeId: string;
  readonly label: string;
  readonly units: Readonly<Record<UnitTypeId, UnitChromeEntry | undefined>>;
  readonly terrain: Readonly<Record<TerrainTypeId, { readonly label: string } | undefined>>;
}

export interface TacticalGameConfig {
  readonly rules: TacticalRulesConfig;
  readonly units: Readonly<Record<UnitTypeId, UnitArchetypeConfig | undefined>>;
  readonly unitIds: readonly UnitTypeId[];
  readonly terrain: Readonly<Record<TerrainTypeId, TerrainArchetypeConfig | undefined>>;
  readonly terrainIds: readonly TerrainTypeId[];
  readonly damageMatrix: Readonly<
    Record<UnitTypeId, Readonly<Record<UnitTypeId, number | undefined>> | undefined>
  >;
  readonly secondaryDamageMatrix: Readonly<
    Record<UnitTypeId, Readonly<Record<UnitTypeId, number | undefined>> | undefined>
  >;
  readonly factions: readonly FactionConfig[];
  readonly defaultWeather: WeatherId;
  readonly weather: Readonly<Record<WeatherId, WeatherArchetypeConfig | undefined>>;
  readonly weatherIds: readonly WeatherId[];
  readonly configHash: string;
}

export interface TacticalUnit {
  readonly id: string;
  readonly owner: PlayerId;
  readonly type: UnitTypeId;
  readonly hp: number;
  readonly ammo: number;
  readonly fuel: number;
  readonly position: Coordinates;
  readonly hasActed: boolean;
  readonly isLoaded: boolean;
  readonly loadedUnitIds: readonly string[];
  readonly isSubmerged: boolean;
  readonly isStealthed: boolean;
}

export interface TacticalProperty {
  readonly id: string;
  readonly owner: PlayerId | null;
  readonly type: TerrainTypeId;
  readonly position: Coordinates;
  readonly capturePoints: number;
  readonly siloSpent?: boolean;
}

export interface TacticalMap {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly (readonly TerrainTypeId[])[];
}

export interface WinState {
  readonly isGameOver: boolean;
  readonly winner: PlayerId | null;
}

export interface InterruptedCaptureSnapshot {
  readonly propertyId: string;
  readonly priorCapturePoints: number;
}

export interface PendingUnitAction {
  readonly unitId: string;
  readonly from: Coordinates;
  readonly path: readonly Coordinates[];
  readonly fuelSpent: number;
  readonly moved: boolean;
  readonly canUndo: boolean;
  readonly interruptedCapture?: InterruptedCaptureSnapshot | null;
}

export interface TacticalGameState {
  readonly turn: number;
  readonly playerOrder: readonly PlayerId[];
  readonly eliminatedPlayers: readonly PlayerId[];
  readonly activePlayerId: PlayerId;
  readonly phase: TurnPhase;
  readonly fogOfWar: boolean;
  readonly luckEnabled: boolean;
  readonly weather: WeatherId;
  readonly propertyWinTarget: number | null;
  readonly maxTurns: number | null;
  readonly pendingAction: PendingUnitAction | null;
  readonly rngState: PRNGState;
  readonly configHash: string;
  readonly map: TacticalMap;
  readonly units: Readonly<Record<string, TacticalUnit | undefined>>;
  readonly properties: Readonly<Record<string, TacticalProperty | undefined>>;
  readonly funds: Readonly<Record<PlayerId, number>>;
  readonly winState: WinState;
  readonly traceSequence: number;
  readonly nextUnitSeq: number;
}

export type TacticalCommand =
  | { readonly type: 'BEGIN_TURN' }
  | { readonly type: 'END_TURN' }
  | {
      readonly type: 'PRODUCE_UNIT';
      readonly factoryId: string;
      readonly unitType: UnitTypeId;
    }
  | {
      readonly type: 'MOVE_UNIT';
      readonly unitId: string;
      readonly path: readonly Coordinates[];
    }
  | { readonly type: 'UNDO_MOVE' }
  | { readonly type: 'WAIT_UNIT'; readonly unitId: string }
  | {
      readonly type: 'ATTACK_UNIT';
      readonly attackerId: string;
      readonly defenderId: string;
    }
  | {
      readonly type: 'CAPTURE_PROPERTY';
      readonly unitId: string;
      readonly propertyId: string;
    }
  | { readonly type: 'SUPPLY_ADJACENT'; readonly unitId: string }
  | {
      readonly type: 'LOAD_UNIT';
      readonly cargoUnitId: string;
      readonly transportId: string;
      readonly path?: readonly Coordinates[];
    }
  | {
      readonly type: 'UNLOAD_UNIT';
      readonly transportId: string;
      readonly cargoUnitId: string;
      readonly destination: Coordinates;
    }
  | {
      readonly type: 'JOIN_UNITS';
      readonly sourceUnitId: string;
      readonly targetUnitId: string;
      readonly path?: readonly Coordinates[];
    }
  | { readonly type: 'SUBMERGE_UNIT'; readonly unitId: string }
  | { readonly type: 'SURFACE_UNIT'; readonly unitId: string }
  | { readonly type: 'ENABLE_STEALTH'; readonly unitId: string }
  | { readonly type: 'DISABLE_STEALTH'; readonly unitId: string }
  | { readonly type: 'SET_WEATHER'; readonly weather: WeatherId }
  | {
      readonly type: 'FIRE_SILO';
      readonly unitId: string;
      readonly targetCoord: Coordinates;
    }
  | { readonly type: 'SURRENDER'; readonly playerId: PlayerId };

/**
 * Strictly sanitized Fog-of-War observation for a single viewer player.
 * Hidden enemy units (unseen tiles, forests/reefs, submerged subs, stealthed jets) are omitted
 * so external AI FSMs can never inspect hidden battlefield state.
 */
export interface FogOfWarPlayerView {
  readonly viewerPlayerId: PlayerId;
  readonly turn: number;
  readonly playerOrder: readonly PlayerId[];
  readonly eliminatedPlayers: readonly PlayerId[];
  readonly activePlayerId: PlayerId;
  readonly phase: TurnPhase;
  readonly fogOfWar: boolean;
  readonly luckEnabled: boolean;
  readonly weather: WeatherId;
  readonly propertyWinTarget: number | null;
  readonly maxTurns: number | null;
  readonly pendingAction: PendingUnitAction | null;
  readonly configHash: string;
  readonly map: TacticalMap;
  readonly visibilityMap: readonly (readonly boolean[])[];
  readonly visibleUnits: Readonly<Record<string, TacticalUnit | undefined>>;
  readonly properties: Readonly<Record<string, TacticalProperty | undefined>>;
  readonly funds: number;
  readonly winState: WinState;
}

export interface DomainEvent {
  readonly eventId: string;
  readonly type: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface TraceEntry {
  readonly sequence: number;
  readonly command: TacticalCommand;
  readonly preStateHash: string;
  readonly postStateHash: string;
  readonly rngCursor: number;
  readonly emittedEvents: readonly DomainEvent[];
}

export interface StepSuccess {
  readonly ok: true;
  readonly nextState: TacticalGameState;
  readonly events: readonly DomainEvent[];
  readonly traceEntry: TraceEntry;
}

export interface StepRejection {
  readonly ok: false;
  readonly reason: string;
  readonly nextState: TacticalGameState;
  readonly events: readonly [];
  readonly traceEntry: null;
}

export type StepResult = StepSuccess | StepRejection;

export type ActionResolution =
  | {
      readonly ok: true;
      readonly nextState: TacticalGameState;
      readonly events: readonly DomainEvent[];
    }
  | { readonly ok: false; readonly reason: string };

export interface CombatPreview {
  readonly canAttack: boolean;
  readonly reason: string | null;
  readonly attackerWeapon: WeaponSlot | null;
  readonly defenderWeapon: WeaponSlot | null;
  readonly minAttackerDamage: number;
  readonly expectedAttackerDamage: number;
  readonly maxAttackerDamage: number;
  readonly willCounter: boolean;
  readonly minCounterDamage: number;
  readonly expectedCounterDamage: number;
  readonly maxCounterDamage: number;
  readonly attackerTerrainStars: number;
  readonly defenderTerrainStars: number;
}

export interface ReplayResult {
  readonly finalState: TacticalGameState;
  readonly isValid: boolean;
  readonly initialHash: string;
  readonly finalHash: string;
  readonly trace: readonly TraceEntry[];
  readonly mismatches: readonly string[];
}
