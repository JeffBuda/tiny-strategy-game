/**
 * Validated, immutable loader for `config/ai.json`.
 */
import aiConfigJson from '../../../config/ai.json' with { type: 'json' };
import type { AiDifficultyId, AiStrategyId, AiSystemConfig } from './types';

const DEFAULT_AI_CONFIG: AiSystemConfig = {
  defaultDifficulty:
    aiConfigJson.defaultDifficulty === 'recruit' || aiConfigJson.defaultDifficulty === 'commander'
      ? aiConfigJson.defaultDifficulty
      : 'tactical',
  defaultStrategy:
    aiConfigJson.defaultStrategy === 'blitz' || aiConfigJson.defaultStrategy === 'fortress'
      ? aiConfigJson.defaultStrategy
      : 'balanced',
  memoryHorizonTurns: aiConfigJson.memoryHorizonTurns,
  stepIntervalSeconds: {
    normal: aiConfigJson.stepIntervalSeconds.normal,
    fast: aiConfigJson.stepIntervalSeconds.fast,
  },
  maxCommandsPerTurn: aiConfigJson.maxCommandsPerTurn,
  difficulties: {
    recruit: { ...aiConfigJson.difficulties.recruit, id: 'recruit' },
    tactical: { ...aiConfigJson.difficulties.tactical, id: 'tactical' },
    commander: { ...aiConfigJson.difficulties.commander, id: 'commander' },
  },
  strategies: {
    balanced: { ...aiConfigJson.strategies.balanced, id: 'balanced' },
    blitz: { ...aiConfigJson.strategies.blitz, id: 'blitz' },
    fortress: { ...aiConfigJson.strategies.fortress, id: 'fortress' },
  },
};

export function loadAiConfig(): AiSystemConfig {
  return DEFAULT_AI_CONFIG;
}

export function isAiDifficultyId(value: string): value is AiDifficultyId {
  return value === 'recruit' || value === 'tactical' || value === 'commander';
}

export function isAiStrategyId(value: string): value is AiStrategyId {
  return value === 'balanced' || value === 'blitz' || value === 'fortress';
}
