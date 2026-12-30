/**
 * Pure contracts for standalone, Fog-of-War-honest AI Finite State Machines
 * with orchestrator-owned memory injected via getter/setter ports.
 */
import type {
  Coordinates,
  FogOfWarPlayerView,
  PlayerId,
  TacticalCommand,
  TacticalGameConfig,
  UnitTypeId,
} from '../tactics/index';

export type AiDifficultyId = 'recruit' | 'tactical' | 'commander';
export type AiStrategyId = 'balanced' | 'blitz' | 'fortress';

export type AiFsmPhase =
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

export interface AiRoleTargets {
  readonly capturer: number;
  readonly armor: number;
  readonly indirect: number;
  readonly antiAir: number;
  readonly air: number;
  readonly sea: number;
  readonly transport: number;
  readonly supply: number;
}

export interface AiDifficultyConfig {
  readonly id: AiDifficultyId;
  readonly label: string;
  readonly description: string;
  readonly attackScoreScale: number;
  readonly minAttackScore: number;
  readonly useTransports: boolean;
  readonly useResupply: boolean;
  readonly useStealthSubmerge: boolean;
  readonly useSilos: boolean;
  readonly siloMinClusterTargets: number;
  readonly productionReserveFunds: number;
  readonly suboptimalSkipRank: number;
}

export interface AiStrategyConfig {
  readonly id: AiStrategyId;
  readonly label: string;
  readonly description: string;
  readonly captureWeight: number;
  readonly hqCaptureBonus: number;
  readonly killBonus: number;
  readonly damageWeight: number;
  readonly counterPenaltyWeight: number;
  readonly terrainDefenseWeight: number;
  readonly advanceWeight: number;
  readonly memoryHuntWeight: number;
  readonly lowHpJoinThreshold: number;
  readonly roleTargets: AiRoleTargets;
}

export interface AiSystemConfig {
  readonly defaultDifficulty: AiDifficultyId;
  readonly defaultStrategy: AiStrategyId;
  readonly memoryHorizonTurns: number;
  readonly stepIntervalSeconds: {
    readonly normal: number;
    readonly fast: number;
  };
  readonly maxCommandsPerTurn: number;
  readonly difficulties: Readonly<Record<AiDifficultyId, AiDifficultyConfig>>;
  readonly strategies: Readonly<Record<AiStrategyId, AiStrategyConfig>>;
}

export interface AiRememberedEnemy {
  readonly unitId: string;
  readonly type: UnitTypeId;
  readonly owner: PlayerId;
  readonly lastPos: Coordinates;
  readonly lastHp: number;
  readonly lastSeenTurn: number;
}

export interface AiMemorySnapshot {
  readonly ownerPlayerId: PlayerId;
  readonly lastObservedTurn: number;
  readonly lastSeenEnemies: Readonly<Record<string, AiRememberedEnemy | undefined>>;
  readonly contestedPropertyIds: readonly string[];
  readonly ambushCoords: readonly Coordinates[];
}

/**
 * Injected memory port owned by the orchestrator (battle session, server, or AI arena).
 * AI FSMs read and persist long-term tactical memories exclusively through this port.
 */
export interface AiMemoryPort {
  readonly getMemory: () => AiMemorySnapshot;
  readonly setMemory: (next: AiMemorySnapshot) => void;
}

export interface AiFsmState {
  readonly strategy: AiStrategyId;
  readonly difficulty: AiDifficultyId;
  readonly phase: AiFsmPhase;
  readonly commandsThisTurn: number;
  readonly actedUnitIds: readonly string[];
  readonly plannedFollowUp: TacticalCommand | null;
}

export interface AiStepOutcome {
  readonly nextFsm: AiFsmState;
  readonly nextMemory: AiMemorySnapshot;
  readonly command: TacticalCommand | null;
  readonly summary: string;
}

export interface AiStrategyFsm {
  readonly id: AiStrategyId;
  readonly phaseOrder: readonly AiFsmPhase[];
  readonly step: (
    fsm: AiFsmState,
    view: FogOfWarPlayerView,
    gameConfig: TacticalGameConfig,
    aiConfig: AiSystemConfig,
    memoryPort: AiMemoryPort
  ) => AiStepOutcome;
}
