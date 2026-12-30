/**
 * Public entrypoint for the standalone, UI-agnostic Tiny Strategy tactical engine.
 * All external consumers (PWA shell, alternative UIs, CLI, AI runners, servers)
 * MUST import exclusively from this barrel—deep imports into internal modules are
 * forbidden by ESLint and dependency-cruiser.
 */
export const TACTICS_ENGINE_API_VERSION = 1;

export type {
  CoEnergyRulesConfig,
  CombatRulesConfig,
  Coordinates,
  DomainEvent,
  DomainKind,
  FactionConfig,
  FactionRampConfig,
  FuelCostMode,
  MoveType,
  PendingUnitAction,
  PlayerId,
  PRNGState,
  ReplayResult,
  StepRejection,
  StepResult,
  StepSuccess,
  TacticalCommand,
  TacticalGameConfig,
  TacticalGameState,
  TacticalMap,
  TacticalProperty,
  TacticalRulesConfig,
  TacticalUnit,
  TerrainArchetypeConfig,
  TerrainTypeId,
  ThemeChromeConfig,
  TraceEntry,
  TransportClass,
  TurnPhase,
  UnitArchetypeConfig,
  UnitChromeEntry,
  UnitTypeId,
  WeatherArchetypeConfig,
  WeatherId,
  WinState,
} from './types';

export {
  loadDefaultConfig,
  validateGameConfig,
  type ConfigValidationResult,
  type RawGameConfigInput,
} from './configLoader';
export { canLoadCargo, computePropertyIncome } from './economy';
export {
  CARDINAL_DELTAS,
  findShortestPath,
  getEffectiveMoveCost,
  getReachableTiles,
  getStepFuelCost,
  validateMovePath,
  type MoveAmbushInfo,
  type MovePathValidationOptions,
  type MovePathValidationResult,
  type ReachableTile,
} from './pathfinding';
export { canonicalJson, sha256Hex } from './sha256';
export { hashState } from './trace';
export { createTacticalState, replay, step, type CreateTacticalStateInput } from './turn';
export {
  computeVisibilityMap,
  getEffectiveVision,
  isUnitVisibleToPlayer,
  manhattanDistance,
} from './visibility';
