/**
 * Pure leaf types for the live tactical battle session integrated into GameState.
 * Structural parity with `TacticalGameState` and `AiFsmState`/`AiMemorySnapshot` is
 * verified at compile time inside `src/engine/tacticsSession.ts` with zero type casts.
 */

export interface CustomMapProperty {
  readonly id: string;
  readonly type: string;
  readonly owner: BattlePlayerId | null;
  readonly x: number;
  readonly y: number;
}

export interface CustomMapDocument {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly (readonly string[])[];
  readonly properties: readonly CustomMapProperty[];
  readonly playerOrder: readonly BattlePlayerId[];
  readonly startingFunds: Readonly<Partial<Record<BattlePlayerId, number>>>;
  readonly defaultPropertyWinTarget: number | null;
  readonly defaultMaxTurns: number | null;
  readonly updatedAtMs: number;
}

export type BattlePlayerId = 'p1' | 'p2' | 'p3' | 'p4';
export type BattleMapId = 'island-strait' | 'crossroads' | 'four-way-basin';
export type BattleThemeId = 'us-forces' | 'generic-functional';
export type BattleFacing = 'east' | 'west';
export type BattleTurnPhase = 'TURN_START' | 'ORDERS' | 'RESOLVING' | 'GAME_OVER';
export type BattleAiDifficultyId = 'recruit' | 'tactical' | 'commander';
export type BattleAiStrategyId = 'balanced' | 'blitz' | 'fortress';
export type BattleAiSpeed = 'normal' | 'fast';
export type BattleAiFsmPhase =
  | 'IDLE'
  | 'OBSERVE'
  | 'FOLLOW_UP'
  | 'SILO'
  | 'CAPTURE'
  | 'LOGISTICS'
  | 'COMBAT'
  | 'ADVANCE'
  | 'PRODUCTION'
  | 'END_TURN';

export type BattlePlayerController =
  | { readonly kind: 'human' }
  | {
      readonly kind: 'ai';
      readonly strategy: BattleAiStrategyId;
      readonly difficulty: BattleAiDifficultyId;
    };

export interface GridCoord {
  readonly x: number;
  readonly y: number;
}

export interface BattlePrngState {
  readonly seed: number;
  readonly callCount: number;
}

export interface BattleUnit {
  readonly id: string;
  readonly owner: BattlePlayerId;
  readonly type: string;
  readonly hp: number;
  readonly ammo: number;
  readonly fuel: number;
  readonly position: GridCoord;
  readonly hasActed: boolean;
  readonly isLoaded: boolean;
  readonly loadedUnitIds: readonly string[];
  readonly isSubmerged: boolean;
  readonly isStealthed: boolean;
}

export interface BattleProperty {
  readonly id: string;
  readonly owner: BattlePlayerId | null;
  readonly type: string;
  readonly position: GridCoord;
  readonly capturePoints: number;
  readonly siloSpent?: boolean;
}

export interface BattleMapGrid {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly (readonly string[])[];
}

export interface BattleWinState {
  readonly isGameOver: boolean;
  readonly winner: BattlePlayerId | null;
}

export interface BattleInterruptedCapture {
  readonly propertyId: string;
  readonly priorCapturePoints: number;
}

export interface BattlePendingAction {
  readonly unitId: string;
  readonly from: GridCoord;
  readonly path: readonly GridCoord[];
  readonly fuelSpent: number;
  readonly moved: boolean;
  readonly canUndo: boolean;
  readonly interruptedCapture?: BattleInterruptedCapture | null;
}

export interface BattleEngineState {
  readonly turn: number;
  readonly playerOrder: readonly BattlePlayerId[];
  readonly eliminatedPlayers: readonly BattlePlayerId[];
  readonly activePlayerId: BattlePlayerId;
  readonly phase: BattleTurnPhase;
  readonly fogOfWar: boolean;
  readonly luckEnabled: boolean;
  readonly weather: string;
  readonly propertyWinTarget: number | null;
  readonly maxTurns: number | null;
  readonly pendingAction: BattlePendingAction | null;
  readonly rngState: BattlePrngState;
  readonly configHash: string;
  readonly map: BattleMapGrid;
  readonly units: Readonly<Record<string, BattleUnit | undefined>>;
  readonly properties: Readonly<Record<string, BattleProperty | undefined>>;
  readonly funds: Readonly<Record<BattlePlayerId, number>>;
  readonly winState: BattleWinState;
  readonly traceSequence: number;
  readonly nextUnitSeq: number;
}

export type BattleCommandRecord =
  | { readonly type: 'BEGIN_TURN' }
  | { readonly type: 'END_TURN' }
  | { readonly type: 'PRODUCE_UNIT'; readonly factoryId: string; readonly unitType: string }
  | { readonly type: 'MOVE_UNIT'; readonly unitId: string; readonly path: readonly GridCoord[] }
  | { readonly type: 'UNDO_MOVE' }
  | { readonly type: 'WAIT_UNIT'; readonly unitId: string }
  | { readonly type: 'ATTACK_UNIT'; readonly attackerId: string; readonly defenderId: string }
  | { readonly type: 'CAPTURE_PROPERTY'; readonly unitId: string; readonly propertyId: string }
  | { readonly type: 'SUPPLY_ADJACENT'; readonly unitId: string }
  | {
      readonly type: 'LOAD_UNIT';
      readonly cargoUnitId: string;
      readonly transportId: string;
      readonly path?: readonly GridCoord[];
    }
  | {
      readonly type: 'UNLOAD_UNIT';
      readonly transportId: string;
      readonly cargoUnitId: string;
      readonly destination: GridCoord;
    }
  | {
      readonly type: 'JOIN_UNITS';
      readonly sourceUnitId: string;
      readonly targetUnitId: string;
      readonly path?: readonly GridCoord[];
    }
  | { readonly type: 'SUBMERGE_UNIT'; readonly unitId: string }
  | { readonly type: 'SURFACE_UNIT'; readonly unitId: string }
  | { readonly type: 'ENABLE_STEALTH'; readonly unitId: string }
  | { readonly type: 'DISABLE_STEALTH'; readonly unitId: string }
  | { readonly type: 'SET_WEATHER'; readonly weather: string }
  | { readonly type: 'FIRE_SILO'; readonly unitId: string; readonly targetCoord: GridCoord }
  | { readonly type: 'SURRENDER'; readonly playerId: BattlePlayerId };

export interface BattleAiRememberedEnemy {
  readonly unitId: string;
  readonly type: string;
  readonly owner: BattlePlayerId;
  readonly lastPos: GridCoord;
  readonly lastHp: number;
  readonly lastSeenTurn: number;
}

export interface BattleAiMemorySnapshot {
  readonly ownerPlayerId: BattlePlayerId;
  readonly lastObservedTurn: number;
  readonly lastSeenEnemies: Readonly<Record<string, BattleAiRememberedEnemy | undefined>>;
  readonly contestedPropertyIds: readonly string[];
  readonly ambushCoords: readonly GridCoord[];
}

export interface BattleAiFsmState {
  readonly strategy: BattleAiStrategyId;
  readonly difficulty: BattleAiDifficultyId;
  readonly phase: BattleAiFsmPhase;
  readonly commandsThisTurn: number;
  readonly actedUnitIds: readonly string[];
  readonly plannedFollowUp: BattleCommandRecord | null;
}

export interface BattleMatchOptions {
  readonly mapId: BattleMapId;
  readonly themeId: BattleThemeId;
  readonly fogOfWar: boolean;
  readonly skipPrivacyCurtain: boolean;
  readonly luckEnabled: boolean;
  readonly weather: string;
  readonly maxTurns: number | null;
  readonly propertyWinTarget: number | null;
  readonly controllers?: Partial<Readonly<Record<BattlePlayerId, BattlePlayerController>>>;
}

export type BattleTargetMode =
  | null
  | { readonly kind: 'attack'; readonly targetUnitId: string }
  | { readonly kind: 'unload'; readonly cargoUnitId: string }
  | { readonly kind: 'silo'; readonly targetCoord: GridCoord | null };

export interface CombatEvent {
  readonly eventId: number;
  readonly attackerId: string;
  readonly defenderId: string;
  readonly attackerType: string;
  readonly defenderType: string;
  readonly attackerPos: GridCoord;
  readonly defenderPos: GridCoord;
  readonly damageHp: number;
  readonly counterDamageHp: number;
  readonly defenderSurvived: boolean;
}

/** Asks the map view to center on `coord`. Each new request bumps `seq`, so repeats still re-center. */
export interface BattleFocusRequest {
  readonly coord: GridCoord;
  readonly seq: number;
}

export interface BattleState {
  readonly mapId: BattleMapId;
  readonly mapName: string;
  readonly customMap: CustomMapDocument | null;
  readonly themeId: BattleThemeId;
  readonly skipPrivacyCurtain: boolean;
  readonly privacyCurtainActive: boolean;
  readonly controllers: Readonly<Record<BattlePlayerId, BattlePlayerController>>;
  readonly aiMemories: Readonly<Record<BattlePlayerId, BattleAiMemorySnapshot>>;
  readonly aiFsm: BattleAiFsmState;
  readonly aiSpeed: BattleAiSpeed;
  readonly aiStepAccumulatorSec: number;
  readonly highlightedUnitIds: readonly string[];
  readonly tactical: BattleEngineState;
  readonly initialTactical: BattleEngineState;
  readonly commandLog: readonly BattleCommandRecord[];
  readonly cursor: GridCoord;
  readonly selectedUnitId: string | null;
  readonly plannedPath: readonly GridCoord[];
  readonly targetMode: BattleTargetMode;
  readonly productionPropertyId: string | null;
  readonly unitFacing: Readonly<Record<string, BattleFacing | undefined>>;
  readonly lastCombatEvent: CombatEvent | null;
  readonly lastEliminatedPlayer: BattlePlayerId | null;
  readonly victoryReason: string | null;
  readonly statusMessage: string;
  readonly nextAnimEventId: number;
  readonly focusRequest: BattleFocusRequest | null;
}
