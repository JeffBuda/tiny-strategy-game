/**
 * Public barrel for the standalone, Fog-of-War-honest AI FSM suite.
 * Separate from `src/engine/tactics/` and communicates strictly via `FogOfWarPlayerView`
 * and an orchestrator-owned `AiMemoryPort`.
 */
export { isAiDifficultyId, isAiStrategyId, loadAiConfig } from './configLoader';
export {
  createEmptyAiMemory,
  createReadOnlyMemoryPort,
  mergeObservationIntoMemory,
  recordAmbushMemory,
} from './memory';
export {
  BALANCED_AI_FSM,
  BLITZ_AI_FSM,
  createAiFsmState,
  FORTRESS_AI_FSM,
  getAiStrategyFsm,
  stepAiFsm,
} from './strategies';
export type {
  AiDifficultyConfig,
  AiDifficultyId,
  AiFsmPhase,
  AiFsmState,
  AiMemoryPort,
  AiMemorySnapshot,
  AiRememberedEnemy,
  AiRoleTargets,
  AiStepOutcome,
  AiStrategyConfig,
  AiStrategyFsm,
  AiStrategyId,
  AiSystemConfig,
} from './types';
