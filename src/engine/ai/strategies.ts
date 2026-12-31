/**
 * Multiple standalone AI Finite State Machines implementing distinct tactical doctrines:
 *   1. `balanced` (Combined Arms)
 *   2. `blitz` (Aggressive Spearhead)
 *   3. `fortress` (Defensive Economy & Attrition)
 *
 * Every FSM accepts ONLY a Fog-of-War-sanitized `FogOfWarPlayerView` and reads/writes
 * orchestrator-owned memory exclusively via the injected `AiMemoryPort`.
 */
import type { FogOfWarPlayerView, TacticalCommand, TacticalGameConfig } from '../tactics/index';
import {
  createObservationState,
  evaluateAdvanceAction,
  evaluateCaptureAction,
  evaluateCombatAction,
  evaluateLogisticsAction,
  evaluateSiloAction,
  type AiActionPlan,
} from './evaluators';
import { mergeObservationIntoMemory } from './memory';
import { evaluateProductionAction } from './production';
import type {
  AiDifficultyId,
  AiFsmPhase,
  AiFsmState,
  AiMemorySnapshot,
  AiStepOutcome,
  AiStrategyFsm,
  AiStrategyId,
  AiSystemConfig,
} from './types';

export function createAiFsmState(strategy: AiStrategyId, difficulty: AiDifficultyId): AiFsmState {
  return {
    strategy,
    difficulty,
    phase: 'IDLE',
    commandsThisTurn: 0,
    actedUnitIds: [],
    plannedFollowUp: null,
  };
}

function advanceToNextPhase(current: AiFsmPhase, phaseOrder: readonly AiFsmPhase[]): AiFsmPhase {
  const idx = phaseOrder.indexOf(current);
  if (idx < 0 || idx + 1 >= phaseOrder.length) return 'END_TURN';
  return phaseOrder.at(idx + 1) ?? 'END_TURN';
}

function emitActionPlan(
  fsm: AiFsmState,
  memory: AiMemorySnapshot,
  plan: AiActionPlan,
  stayPhase: AiFsmPhase
): AiStepOutcome {
  const hasFollowUp = plan.followUpCommand !== null;
  return {
    nextFsm: {
      ...fsm,
      phase: hasFollowUp ? 'FOLLOW_UP' : stayPhase,
      commandsThisTurn: fsm.commandsThisTurn + 1,
      actedUnitIds: hasFollowUp ? fsm.actedUnitIds : [...fsm.actedUnitIds, plan.unitId],
      plannedFollowUp: plan.followUpCommand,
    },
    nextMemory: memory,
    command: plan.firstCommand,
    summary: plan.summary,
  };
}

function runPhaseEvaluator(
  phase: AiFsmPhase,
  fsm: AiFsmState,
  view: FogOfWarPlayerView,
  gameConfig: TacticalGameConfig,
  aiConfig: AiSystemConfig,
  memory: AiMemorySnapshot
): AiStepOutcome | null {
  const diff = aiConfig.difficulties[fsm.difficulty];
  const strat = aiConfig.strategies[fsm.strategy];
  const obsState = createObservationState(view);

  switch (phase) {
    case 'SILO': {
      const plan = evaluateSiloAction(view, obsState, gameConfig, diff, fsm.actedUnitIds);
      return plan ? emitActionPlan(fsm, memory, plan, 'SILO') : null;
    }
    case 'CAPTURE': {
      const plan = evaluateCaptureAction(view, obsState, gameConfig, strat, fsm.actedUnitIds);
      return plan ? emitActionPlan(fsm, memory, plan, 'CAPTURE') : null;
    }
    case 'LOGISTICS': {
      const plan = evaluateLogisticsAction(
        view,
        obsState,
        gameConfig,
        diff,
        strat,
        fsm.actedUnitIds
      );
      return plan ? emitActionPlan(fsm, memory, plan, 'LOGISTICS') : null;
    }
    case 'COMBAT': {
      const plan = evaluateCombatAction(view, obsState, gameConfig, diff, strat, fsm.actedUnitIds);
      return plan ? emitActionPlan(fsm, memory, plan, 'COMBAT') : null;
    }
    case 'ADVANCE': {
      const plan = evaluateAdvanceAction(
        view,
        obsState,
        gameConfig,
        strat,
        memory,
        fsm.actedUnitIds
      );
      return plan ? emitActionPlan(fsm, memory, plan, 'ADVANCE') : null;
    }
    case 'PRODUCTION': {
      const cmd = evaluateProductionAction(view, gameConfig, diff, strat, memory);
      if (!cmd) return null;
      return {
        nextFsm: {
          ...fsm,
          phase: 'PRODUCTION',
          commandsThisTurn: fsm.commandsThisTurn + 1,
          plannedFollowUp: null,
        },
        nextMemory: memory,
        command: cmd,
        summary: 'AI deploying reinforcements',
      };
    }
    default:
      return null;
  }
}

function resolveSafeFollowUp(
  view: FogOfWarPlayerView,
  plannedFollowUp: TacticalCommand | null,
  pendingId: string
): TacticalCommand {
  if (!plannedFollowUp) return { type: 'WAIT_UNIT', unitId: pendingId };
  if (plannedFollowUp.type === 'UNLOAD_UNIT') {
    const dest = plannedFollowUp.destination;
    const occupied = Object.values(view.visibleUnits).some(
      (u) => u !== undefined && !u.isLoaded && u.position.x === dest.x && u.position.y === dest.y
    );
    if (occupied) return { type: 'WAIT_UNIT', unitId: pendingId };
  }
  return plannedFollowUp;
}

function buildStrategyFsm(id: AiStrategyId, phaseOrder: readonly AiFsmPhase[]): AiStrategyFsm {
  return {
    id,
    phaseOrder,
    step: (fsm, view, gameConfig, aiConfig, memoryPort): AiStepOutcome => {
      const prevMem = memoryPort.getMemory();
      if (view.winState.isGameOver || view.activePlayerId !== view.viewerPlayerId) {
        return {
          nextFsm: { ...createAiFsmState(fsm.strategy, fsm.difficulty), phase: 'IDLE' },
          nextMemory: prevMem,
          command: null,
          summary: 'AI idle',
        };
      }

      if (view.phase === 'TURN_START') {
        return {
          nextFsm: {
            ...fsm,
            phase: 'OBSERVE',
            commandsThisTurn: 0,
            actedUnitIds: [],
            plannedFollowUp: null,
          },
          nextMemory: prevMem,
          command: { type: 'BEGIN_TURN' },
          summary: 'AI starting turn',
        };
      }

      const nextMem = mergeObservationIntoMemory(prevMem, view, aiConfig.memoryHorizonTurns);
      memoryPort.setMemory(nextMem);

      if (view.pendingAction !== null) {
        const pendingId = view.pendingAction.unitId;
        const followUp = resolveSafeFollowUp(view, fsm.plannedFollowUp, pendingId);
        const resumePhase = phaseOrder.at(0) ?? 'END_TURN';
        return {
          nextFsm: {
            ...fsm,
            phase: resumePhase,
            commandsThisTurn: fsm.commandsThisTurn + 1,
            actedUnitIds: [...fsm.actedUnitIds, pendingId],
            plannedFollowUp: null,
          },
          nextMemory: nextMem,
          command: followUp,
          summary: 'AI resolving action',
        };
      }

      if (fsm.commandsThisTurn >= aiConfig.maxCommandsPerTurn) {
        return {
          nextFsm: createAiFsmState(fsm.strategy, fsm.difficulty),
          nextMemory: nextMem,
          command: { type: 'END_TURN' },
          summary: 'AI ending turn',
        };
      }

      const startPhase: AiFsmPhase =
        fsm.phase === 'IDLE' || fsm.phase === 'OBSERVE' || fsm.phase === 'FOLLOW_UP'
          ? (phaseOrder.at(0) ?? 'END_TURN')
          : fsm.phase;

      const startIdx = Math.max(0, phaseOrder.indexOf(startPhase));
      const remainingPhases = phaseOrder.slice(startIdx);
      const found = remainingPhases.reduce<AiStepOutcome | null>((hit, phase) => {
        if (hit !== null) return hit;
        return runPhaseEvaluator(phase, { ...fsm, phase }, view, gameConfig, aiConfig, nextMem);
      }, null);

      if (found) return found;

      const nextPhase = advanceToNextPhase(remainingPhases.at(-1) ?? 'END_TURN', phaseOrder);
      return {
        nextFsm: {
          ...createAiFsmState(fsm.strategy, fsm.difficulty),
          phase: nextPhase === 'END_TURN' ? 'IDLE' : nextPhase,
        },
        nextMemory: nextMem,
        command: { type: 'END_TURN' },
        summary: 'AI ending turn',
      };
    },
  };
}

/** Balanced Combined-Arms FSM: Silo -> Capture -> Logistics -> Combat -> Advance -> Production. */
export const BALANCED_AI_FSM: AiStrategyFsm = buildStrategyFsm('balanced', [
  'SILO',
  'CAPTURE',
  'LOGISTICS',
  'COMBAT',
  'ADVANCE',
  'PRODUCTION',
  'END_TURN',
]);

/** Blitz Spearhead FSM: Silo -> Combat -> Advance -> Capture -> Logistics -> Production. */
export const BLITZ_AI_FSM: AiStrategyFsm = buildStrategyFsm('blitz', [
  'SILO',
  'COMBAT',
  'ADVANCE',
  'CAPTURE',
  'LOGISTICS',
  'PRODUCTION',
  'END_TURN',
]);

/** Fortress Attrition FSM: Capture -> Logistics -> Silo -> Combat -> Advance -> Production. */
export const FORTRESS_AI_FSM: AiStrategyFsm = buildStrategyFsm('fortress', [
  'CAPTURE',
  'LOGISTICS',
  'SILO',
  'COMBAT',
  'ADVANCE',
  'PRODUCTION',
  'END_TURN',
]);

const AI_STRATEGY_REGISTRY: Readonly<Record<AiStrategyId, AiStrategyFsm>> = {
  balanced: BALANCED_AI_FSM,
  blitz: BLITZ_AI_FSM,
  fortress: FORTRESS_AI_FSM,
};

export function getAiStrategyFsm(strategy: AiStrategyId): AiStrategyFsm {
  return AI_STRATEGY_REGISTRY[strategy];
}

export function stepAiFsm(
  fsm: AiFsmState,
  view: FogOfWarPlayerView,
  gameConfig: TacticalGameConfig,
  aiConfig: AiSystemConfig,
  memoryPort: Parameters<AiStrategyFsm['step']>[4]
): AiStepOutcome {
  return getAiStrategyFsm(fsm.strategy).step(fsm, view, gameConfig, aiConfig, memoryPort);
}
