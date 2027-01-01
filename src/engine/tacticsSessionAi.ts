/**
 * Orchestrator-owned AI turn runner bridging `BattleState` with the standalone
 * Fog-of-War-honest AI FSMs in `src/engine/ai/`.
 */
import {
  createAiFsmState,
  createEmptyAiMemory,
  createReadOnlyMemoryPort,
  loadAiConfig,
  recordAmbushMemory,
  stepAiFsm,
  type AiFsmState,
  type AiMemorySnapshot,
} from './ai/index';
import type {
  BattleAiFsmState,
  BattleAiMemorySnapshot,
  BattleAiSpeed,
  BattleCommandRecord,
  BattleEngineState,
  BattleFacing,
  BattlePlayerController,
  BattlePlayerId,
  BattleState,
  BattleUnit,
  CombatEvent,
  GridCoord,
} from './battle.types';
import { getPlayerShortLabel, getTacticalConfig, getUnitChrome } from './tacticsCatalog';
import { asBattleEngineState, asTacticalState, toVisualHp } from './tacticsSessionHelpers';
import { describeFuelLosses } from './unitSupplyStatus';
import {
  projectFogOfWarView,
  step,
  type DomainEvent,
  type TacticalCommand,
  type TacticalGameConfig,
} from './tactics/index';

function asAiFsm(fsm: BattleAiFsmState): AiFsmState {
  return fsm;
}

function asBattleAiFsm(fsm: AiFsmState): BattleAiFsmState {
  return fsm;
}

function asAiMem(mem: BattleAiMemorySnapshot): AiMemorySnapshot {
  return mem;
}

function asBattleAiMem(mem: AiMemorySnapshot): BattleAiMemorySnapshot {
  return mem;
}

function toCommandRecord(cmd: TacticalCommand): BattleCommandRecord {
  return cmd;
}

export function buildDefaultControllers(
  overrides?: Partial<Readonly<Record<BattlePlayerId, BattlePlayerController>>>
): Readonly<Record<BattlePlayerId, BattlePlayerController>> {
  const aiCfg = loadAiConfig();
  const defaultAi: BattlePlayerController = {
    kind: 'ai',
    strategy: aiCfg.defaultStrategy,
    difficulty: aiCfg.defaultDifficulty,
  };
  return {
    p1: overrides?.p1 ?? { kind: 'human' },
    p2: overrides?.p2 ?? defaultAi,
    p3: overrides?.p3 ?? defaultAi,
    p4: overrides?.p4 ?? defaultAi,
  };
}

export function buildInitialAiMemories(): Readonly<Record<BattlePlayerId, BattleAiMemorySnapshot>> {
  return {
    p1: asBattleAiMem(createEmptyAiMemory('p1')),
    p2: asBattleAiMem(createEmptyAiMemory('p2')),
    p3: asBattleAiMem(createEmptyAiMemory('p3')),
    p4: asBattleAiMem(createEmptyAiMemory('p4')),
  };
}

export function buildFsmForController(controller: BattlePlayerController): BattleAiFsmState {
  const aiCfg = loadAiConfig();
  if (controller.kind === 'ai') {
    return asBattleAiFsm(createAiFsmState(controller.strategy, controller.difficulty));
  }
  return asBattleAiFsm(createAiFsmState(aiCfg.defaultStrategy, aiCfg.defaultDifficulty));
}

export function isActivePlayerAi(session: BattleState): boolean {
  return session.controllers[session.tactical.activePlayerId].kind === 'ai';
}

export function needsPrivacyCurtainForPlayer(
  session: BattleState,
  nextPlayerId: BattlePlayerId
): boolean {
  if (!session.tactical.fogOfWar || session.skipPrivacyCurtain) return false;
  if (session.controllers[nextPlayerId].kind !== 'human') return false;
  const activeHumans = session.tactical.playerOrder.filter(
    (p) =>
      !session.tactical.eliminatedPlayers.includes(p) && session.controllers[p].kind === 'human'
  );
  return activeHumans.length >= 2;
}

function extractEliminatedPlayer(events: readonly DomainEvent[]): BattlePlayerId | null {
  const evt = events.find((e) => e.type === 'PLAYER_ELIMINATED' || e.type === 'PLAYER_SURRENDERED');
  const raw = evt?.payload.playerId;
  return raw === 'p1' || raw === 'p2' || raw === 'p3' || raw === 'p4' ? raw : null;
}

function extractVictoryReason(events: readonly DomainEvent[]): string | null {
  const evt = events.find((e) => e.type === 'VICTORY_DECLARED');
  const raw = evt?.payload.reason;
  if (typeof raw !== 'string') return null;
  if (raw === 'hq_captured') return 'HQ Captured';
  if (raw === 'property_target') return 'Property Target Reached';
  if (raw === 'elimination') return 'All Rivals Eliminated';
  if (raw === 'turn_limit') return 'Turn Limit Score Victory';
  if (raw === 'surrender') return 'Opponent Surrendered';
  return raw;
}

function facingFromDelta(
  from: GridCoord,
  to: GridCoord,
  fallback: BattleFacing | undefined
): BattleFacing {
  if (to.x < from.x) return 'west';
  if (to.x > from.x) return 'east';
  return fallback ?? 'east';
}

function buildAiCombatEvent(
  eventId: number,
  attackerBefore: BattleUnit,
  defenderBefore: BattleUnit,
  afterState: BattleEngineState,
  events: readonly DomainEvent[],
  config: TacticalGameConfig
): CombatEvent {
  const defAfter = afterState.units[defenderBefore.id];
  const atkAfter = afterState.units[attackerBefore.id];
  const primary = events.find((e) => e.type === 'UNIT_DAMAGED' && e.payload.isCounter === false);
  const counter = events.find((e) => e.type === 'UNIT_DAMAGED' && e.payload.isCounter === true);
  const rawPrimary = typeof primary?.payload.damage === 'number' ? primary.payload.damage : 0;
  const rawCounter = typeof counter?.payload.damage === 'number' ? counter.payload.damage : 0;

  return {
    eventId,
    attackerId: attackerBefore.id,
    defenderId: defenderBefore.id,
    attackerType: attackerBefore.type,
    defenderType: defenderBefore.type,
    attackerPos: attackerBefore.position,
    defenderPos: defenderBefore.position,
    damageHp:
      rawPrimary > 0
        ? Math.max(
            1,
            toVisualHp(defenderBefore.hp, config) - (defAfter ? toVisualHp(defAfter.hp, config) : 0)
          )
        : 0,
    counterDamageHp:
      rawCounter > 0
        ? Math.max(
            1,
            toVisualHp(attackerBefore.hp, config) - (atkAfter ? toVisualHp(atkAfter.hp, config) : 0)
          )
        : 0,
    defenderSurvived: defAfter !== undefined,
  };
}

function applyAiEndTurnAndBegin(
  session: BattleState,
  afterEndTac: BattleEngineState,
  logAfterEnd: readonly BattleCommandRecord[],
  endEvents: readonly DomainEvent[],
  updatedMemories: Readonly<Record<BattlePlayerId, BattleAiMemorySnapshot>>,
  config: TacticalGameConfig
): BattleState {
  if (afterEndTac.winState.isGameOver) {
    const winReason = extractVictoryReason(endEvents);
    const winnerLabel = afterEndTac.winState.winner
      ? getPlayerShortLabel(afterEndTac.winState.winner)
      : 'Draw';
    return {
      ...session,
      aiMemories: updatedMemories,
      aiStepAccumulatorSec: 0,
      tactical: afterEndTac,
      commandLog: logAfterEnd,
      victoryReason: winReason ?? 'Turn Limit',
      statusMessage: `${winnerLabel} wins (${winReason ?? 'Turn Limit'}).`,
    };
  }

  const began = step(asTacticalState(afterEndTac), { type: 'BEGIN_TURN' }, config);
  const finalTac = asBattleEngineState(began.nextState);
  const nextPlayer = finalTac.activePlayerId;
  const nextCtrl = session.controllers[nextPlayer];
  const eliminated = extractEliminatedPlayer(began.events);
  const winReason = extractVictoryReason(began.events);
  const fuelLossNote = describeFuelLosses(began.events, afterEndTac.units, session.themeId);

  return {
    ...session,
    aiMemories: updatedMemories,
    aiFsm: buildFsmForController(nextCtrl),
    aiStepAccumulatorSec: 0,
    tactical: finalTac,
    commandLog: began.ok ? [...logAfterEnd, { type: 'BEGIN_TURN' }] : logAfterEnd,
    selectedUnitId: null,
    plannedPath: [],
    targetMode: null,
    productionPropertyId: null,
    privacyCurtainActive:
      !finalTac.winState.isGameOver && needsPrivacyCurtainForPlayer(session, nextPlayer),
    lastEliminatedPlayer: eliminated ?? session.lastEliminatedPlayer,
    victoryReason: winReason ?? session.victoryReason,
    statusMessage: finalTac.winState.isGameOver
      ? `${finalTac.winState.winner ? getPlayerShortLabel(finalTac.winState.winner) : 'Match'} victory!`
      : `Day ${finalTac.turn} · ${getPlayerShortLabel(nextPlayer)} turn.${fuelLossNote === null ? '' : ` ${fuelLossNote}`}`,
  };
}

function computeAiFacing(
  session: BattleState,
  command: TacticalCommand,
  nextTac: BattleEngineState,
  atkBefore: BattleUnit | undefined,
  defBefore: BattleUnit | undefined
): Readonly<Record<string, BattleFacing | undefined>> {
  if (command.type === 'MOVE_UNIT') {
    const before = session.tactical.units[command.unitId];
    const after = nextTac.units[command.unitId];
    if (before && after) {
      return {
        ...session.unitFacing,
        [command.unitId]: facingFromDelta(
          before.position,
          after.position,
          session.unitFacing[command.unitId]
        ),
      };
    }
  }
  if (atkBefore && defBefore) {
    return {
      ...session.unitFacing,
      [atkBefore.id]: facingFromDelta(
        atkBefore.position,
        defBefore.position,
        session.unitFacing[atkBefore.id]
      ),
      [defBefore.id]: facingFromDelta(
        defBefore.position,
        atkBefore.position,
        session.unitFacing[defBefore.id]
      ),
    };
  }
  return session.unitFacing;
}

function computeAiFocusCoord(
  session: BattleState,
  command: TacticalCommand,
  nextTac: BattleEngineState,
  defBefore: BattleUnit | undefined
): GridCoord {
  if (command.type === 'MOVE_UNIT')
    return nextTac.units[command.unitId]?.position ?? session.cursor;
  if (command.type === 'ATTACK_UNIT') return defBefore?.position ?? session.cursor;
  if (command.type === 'FIRE_SILO') return command.targetCoord;
  if (command.type === 'PRODUCE_UNIT') {
    return nextTac.properties[command.factoryId]?.position ?? session.cursor;
  }
  return session.cursor;
}

function recoverRejectedAiCommand(
  session: BattleState,
  nextFsm: BattleAiFsmState,
  updatedMemories: Readonly<Record<BattlePlayerId, BattleAiMemorySnapshot>>,
  config: TacticalGameConfig
): BattleState {
  const activePlayer = session.tactical.activePlayerId;
  const fallbackCmd: TacticalCommand =
    session.tactical.pendingAction !== null
      ? { type: 'WAIT_UNIT', unitId: session.tactical.pendingAction.unitId }
      : { type: 'END_TURN' };
  const recovered = step(asTacticalState(session.tactical), fallbackCmd, config);
  if (!recovered.ok) return { ...session, aiMemories: updatedMemories, aiStepAccumulatorSec: 0 };
  const recTac = asBattleEngineState(recovered.nextState);
  const recLog = [...session.commandLog, toCommandRecord(fallbackCmd)];
  if (fallbackCmd.type === 'END_TURN') {
    return applyAiEndTurnAndBegin(
      session,
      recTac,
      recLog,
      recovered.events,
      updatedMemories,
      config
    );
  }
  return {
    ...session,
    aiMemories: updatedMemories,
    aiFsm: { ...nextFsm, plannedFollowUp: null },
    aiStepAccumulatorSec: 0,
    tactical: recTac,
    commandLog: recLog,
    statusMessage: `${getPlayerShortLabel(activePlayer)} holding position.`,
  };
}

function applyAiExecutedCommand(
  session: BattleState,
  command: TacticalCommand,
  nextFsm: BattleAiFsmState,
  updatedMemories: Readonly<Record<BattlePlayerId, BattleAiMemorySnapshot>>,
  summary: string,
  config: TacticalGameConfig
): BattleState {
  const activePlayer = session.tactical.activePlayerId;
  const result = step(asTacticalState(session.tactical), command, config);
  if (!result.ok) return recoverRejectedAiCommand(session, nextFsm, updatedMemories, config);

  const nextTac = asBattleEngineState(result.nextState);
  const nextLog = [...session.commandLog, toCommandRecord(command)];
  if (command.type === 'END_TURN') {
    return applyAiEndTurnAndBegin(
      session,
      nextTac,
      nextLog,
      result.events,
      updatedMemories,
      config
    );
  }

  const ambushed = result.events.some((e) => e.type === 'UNIT_AMBUSHED');
  const finalMemories =
    ambushed && command.type === 'MOVE_UNIT'
      ? {
          ...updatedMemories,
          [activePlayer]: asBattleAiMem(
            recordAmbushMemory(
              asAiMem(updatedMemories[activePlayer]),
              nextTac.units[command.unitId]?.position ?? session.cursor
            )
          ),
        }
      : updatedMemories;

  const atkBefore =
    command.type === 'ATTACK_UNIT' ? session.tactical.units[command.attackerId] : undefined;
  const defBefore =
    command.type === 'ATTACK_UNIT' ? session.tactical.units[command.defenderId] : undefined;
  const combatEvt =
    atkBefore && defBefore
      ? buildAiCombatEvent(
          session.nextAnimEventId,
          atkBefore,
          defBefore,
          nextTac,
          result.events,
          config
        )
      : session.lastCombatEvent;

  const eliminated = extractEliminatedPlayer(result.events);
  const winReason = extractVictoryReason(result.events);
  const statusLabel =
    command.type === 'PRODUCE_UNIT'
      ? `${getPlayerShortLabel(activePlayer)} deployed ${getUnitChrome(session.themeId, command.unitType).shortName}.`
      : `${getPlayerShortLabel(activePlayer)}: ${summary}`;

  return {
    ...session,
    aiMemories: finalMemories,
    aiFsm: ambushed ? { ...nextFsm, plannedFollowUp: null } : nextFsm,
    aiStepAccumulatorSec: 0,
    tactical: nextTac,
    commandLog: nextLog,
    cursor: computeAiFocusCoord(session, command, nextTac, defBefore),
    selectedUnitId: null,
    plannedPath: [],
    targetMode: null,
    productionPropertyId: null,
    unitFacing: computeAiFacing(session, command, nextTac, atkBefore, defBefore),
    lastCombatEvent: combatEvt,
    lastEliminatedPlayer: eliminated ?? session.lastEliminatedPlayer,
    victoryReason: winReason ?? session.victoryReason,
    statusMessage: nextTac.winState.isGameOver
      ? `${nextTac.winState.winner ? getPlayerShortLabel(nextTac.winState.winner) : 'Match'} wins (${winReason ?? 'Victory'}).`
      : statusLabel,
    nextAnimEventId: atkBefore && defBefore ? session.nextAnimEventId + 1 : session.nextAnimEventId,
  };
}

/** Step the active AI FSM by exactly ONE deterministic decision using its FoW view & memory port. */
export function handleBattleStepAi(session: BattleState): BattleState {
  if (session.tactical.winState.isGameOver || session.privacyCurtainActive) return session;
  const activePlayer = session.tactical.activePlayerId;
  const ctrl = session.controllers[activePlayer];
  if (ctrl.kind !== 'ai') return session;

  const config = getTacticalConfig();
  const aiConfig = loadAiConfig();
  const currentFsm: BattleAiFsmState =
    session.aiFsm.strategy === ctrl.strategy && session.aiFsm.difficulty === ctrl.difficulty
      ? session.aiFsm
      : buildFsmForController(ctrl);

  const view = projectFogOfWarView(asTacticalState(session.tactical), config, activePlayer);
  const port = createReadOnlyMemoryPort(asAiMem(session.aiMemories[activePlayer]));
  const result = stepAiFsm(asAiFsm(currentFsm), view, config, aiConfig, port);
  const updatedMemories = {
    ...session.aiMemories,
    [activePlayer]: asBattleAiMem(result.nextMemory),
  };

  if (!result.command) {
    return {
      ...session,
      aiMemories: updatedMemories,
      aiFsm: asBattleAiFsm(result.nextFsm),
      aiStepAccumulatorSec: 0,
    };
  }

  return applyAiExecutedCommand(
    session,
    result.command,
    asBattleAiFsm(result.nextFsm),
    updatedMemories,
    result.summary,
    config
  );
}

/** Advance stepped AI turn cadence via centralized `TICK` deltaSeconds (zero setInterval). */
export function handleBattleTickAi(session: BattleState, deltaSeconds: number): BattleState {
  if (session.tactical.winState.isGameOver || session.privacyCurtainActive) return session;
  if (!isActivePlayerAi(session)) return session;
  const aiConfig = loadAiConfig();
  const interval = aiConfig.stepIntervalSeconds[session.aiSpeed];
  const nextAccum = session.aiStepAccumulatorSec + deltaSeconds;
  if (nextAccum < interval) {
    return { ...session, aiStepAccumulatorSec: nextAccum };
  }
  return handleBattleStepAi({ ...session, aiStepAccumulatorSec: 0 });
}

function runAiStepsUntilTurnChanges(
  session: BattleState,
  startingPlayer: BattlePlayerId,
  remainingBudget: number
): BattleState {
  if (
    remainingBudget <= 0 ||
    session.tactical.winState.isGameOver ||
    session.tactical.activePlayerId !== startingPlayer ||
    !isActivePlayerAi(session)
  ) {
    return session;
  }
  const next = handleBattleStepAi(session);
  if (next === session) return session;
  return runAiStepsUntilTurnChanges(next, startingPlayer, remainingBudget - 1);
}

/** Synchronously resolve the rest of the active AI player's turn (bounded by maxCommandsPerTurn). */
export function handleBattleSkipAiTurn(session: BattleState): BattleState {
  if (!isActivePlayerAi(session) || session.tactical.winState.isGameOver) return session;
  const aiConfig = loadAiConfig();
  return runAiStepsUntilTurnChanges(
    session,
    session.tactical.activePlayerId,
    aiConfig.maxCommandsPerTurn + 4
  );
}

export function handleBattleSetAiSpeed(session: BattleState, speed: BattleAiSpeed): BattleState {
  return { ...session, aiSpeed: speed, statusMessage: `AI speed set to ${speed}.` };
}

export function handleBattleSetController(
  session: BattleState,
  playerId: BattlePlayerId,
  controller: BattlePlayerController
): BattleState {
  const nextControllers = { ...session.controllers, [playerId]: controller };
  const activeChanged = playerId === session.tactical.activePlayerId;
  const desc =
    controller.kind === 'human'
      ? 'Human'
      : `AI (${controller.strategy} / ${controller.difficulty})`;
  return {
    ...session,
    controllers: nextControllers,
    aiFsm: activeChanged ? buildFsmForController(controller) : session.aiFsm,
    aiStepAccumulatorSec: 0,
    statusMessage: `${getPlayerShortLabel(playerId)} set to ${desc}.`,
  };
}
