import { describe, expect, it } from 'vitest';
import { createAiFsmState, createEmptyAiMemory, loadAiConfig } from '@/engine/ai/index';
import type { BattlePlayerController, BattleState } from '@/engine/battle.types';
import { getPlayerShortLabel, getTacticalConfig, getUnitChrome } from '@/engine/tacticsCatalog';
import { createInitialBattleSession } from '@/engine/tacticsSession';
import { toVisualHp } from '@/engine/tacticsSessionHelpers';
import {
  buildDefaultControllers,
  buildFsmForController,
  buildInitialAiMemories,
  handleBattleSetAiSpeed,
  handleBattleSetController,
  handleBattleSkipAiTurn,
  handleBattleStepAi,
  handleBattleTickAi,
  isActivePlayerAi,
  needsPrivacyCurtainForPlayer,
} from '@/engine/tacticsSessionAi';

const AI: BattlePlayerController = { kind: 'ai', strategy: 'balanced', difficulty: 'tactical' };
const HUMAN: BattlePlayerController = { kind: 'human' };
const ALL_AI = { p1: AI, p2: AI, p3: AI, p4: AI } as const;

/** Drive an all-AI match to its turn limit (maxTurns: 1) so the game-over branches run. */
function playToGameOver(seed: string): BattleState {
  let cur = createInitialBattleSession(seed, { maxTurns: 1, controllers: ALL_AI });
  for (let i = 0; i < 50 && !cur.tactical.winState.isGameOver; i += 1) {
    cur = handleBattleSkipAiTurn(cur);
  }
  expect(cur.tactical.winState.isGameOver).toBe(true);
  return cur;
}

/** Step the AI one decision at a time until the latest logged command has `type`. */
function stepUntilCommand(
  start: BattleState,
  type: BattleState['commandLog'][number]['type'],
  limit = 400
): { before: BattleState; after: BattleState } {
  let cur = start;
  for (let i = 0; i < limit; i += 1) {
    const next = handleBattleStepAi(cur);
    if (next.commandLog.at(-1)?.type === type) return { before: cur, after: next };
    if (next === cur) break;
    cur = next;
  }
  throw new Error(`AI never logged a ${type} within ${limit} steps`);
}

describe('tacticsSessionAi exports', () => {
  it('gives p1 a human seat and every other seat the configured AI by default', () => {
    const controllers = buildDefaultControllers();
    expect(controllers.p1).toEqual({ kind: 'human' });
    expect(controllers.p2).toEqual(AI);
    expect(controllers.p3).toEqual(AI);
    expect(controllers.p4).toEqual(AI);
  });

  it('honours per-seat overrides without disturbing the remaining seats', () => {
    const controllers = buildDefaultControllers({ p1: AI, p3: HUMAN });
    expect(controllers.p1).toEqual(AI);
    expect(controllers.p2).toEqual(AI);
    expect(controllers.p3).toEqual(HUMAN);
    expect(controllers.p4).toEqual(AI);
  });

  it('seeds an empty memory owned by each seat', () => {
    const memories = buildInitialAiMemories();
    expect(memories.p1).toEqual(createEmptyAiMemory('p1'));
    expect(memories.p2).toEqual(createEmptyAiMemory('p2'));
    expect(memories.p3).toEqual(createEmptyAiMemory('p3'));
    expect(memories.p4).toEqual(createEmptyAiMemory('p4'));
    expect(memories.p4.ownerPlayerId).toBe('p4');
  });

  it('builds the FSM from an AI seat controller, and falls back to config defaults for humans', () => {
    const fsm = buildFsmForController({ kind: 'ai', strategy: 'blitz', difficulty: 'commander' });
    expect(fsm).toEqual(createAiFsmState('blitz', 'commander'));
    expect(fsm.phase).toBe('IDLE');

    const cfg = loadAiConfig();
    expect(cfg.defaultStrategy).toBe('balanced');
    expect(cfg.defaultDifficulty).toBe('tactical');
    expect(buildFsmForController(HUMAN)).toEqual(createAiFsmState('balanced', 'tactical'));
  });

  it('reports whether the active seat is computer controlled', () => {
    const humanFirst = createInitialBattleSession('ai-active-human', {
      controllers: { p1: HUMAN, p2: AI },
    });
    expect(humanFirst.tactical.activePlayerId).toBe('p1');
    expect(isActivePlayerAi(humanFirst)).toBe(false);

    const aiFirst = createInitialBattleSession('ai-active-ai', { controllers: ALL_AI });
    expect(isActivePlayerAi(aiFirst)).toBe(true);
  });

  it('raises the privacy curtain only for fog of war, a human next seat, and two living humans', () => {
    const fogHumans = createInitialBattleSession('curtain-humans', {
      fogOfWar: true,
      controllers: { p1: HUMAN, p2: HUMAN },
    });
    expect(needsPrivacyCurtainForPlayer(fogHumans, 'p1')).toBe(true);
    expect(needsPrivacyCurtainForPlayer(fogHumans, 'p2')).toBe(true);

    expect(needsPrivacyCurtainForPlayer({ ...fogHumans, skipPrivacyCurtain: true }, 'p1')).toBe(
      false
    );

    const openFog = createInitialBattleSession('curtain-open', {
      fogOfWar: false,
      controllers: { p1: HUMAN, p2: HUMAN },
    });
    expect(needsPrivacyCurtainForPlayer(openFog, 'p1')).toBe(false);

    const mixed = createInitialBattleSession('curtain-mixed', {
      fogOfWar: true,
      controllers: { p1: HUMAN, p2: AI },
    });
    expect(needsPrivacyCurtainForPlayer(mixed, 'p1')).toBe(false);
    expect(needsPrivacyCurtainForPlayer(mixed, 'p2')).toBe(false);

    const eliminated = {
      ...fogHumans,
      tactical: { ...fogHumans.tactical, eliminatedPlayers: ['p2' as const] },
    };
    expect(needsPrivacyCurtainForPlayer(eliminated, 'p1')).toBe(false);
  });
});

describe('handleBattleSetController / handleBattleSetAiSpeed', () => {
  it('swaps a seat controller and rebuilds the FSM only when the active seat changes', () => {
    const session = {
      ...createInitialBattleSession('set-controller', {
        controllers: { p1: HUMAN, p2: HUMAN },
      }),
      aiStepAccumulatorSec: 0.2,
    };

    const active = handleBattleSetController(session, 'p1', {
      kind: 'ai',
      strategy: 'blitz',
      difficulty: 'commander',
    });
    expect(active.controllers.p1).toEqual({
      kind: 'ai',
      strategy: 'blitz',
      difficulty: 'commander',
    });
    expect(active.aiFsm).toEqual(createAiFsmState('blitz', 'commander'));
    expect(active.aiStepAccumulatorSec).toBe(0);
    expect(active.statusMessage).toBe(
      `${getPlayerShortLabel('p1')} set to AI (blitz / commander).`
    );

    const inactive = handleBattleSetController(session, 'p2', AI);
    expect(inactive.controllers.p2).toEqual(AI);
    expect(inactive.aiFsm).toBe(session.aiFsm);
    expect(inactive.statusMessage).toBe(
      `${getPlayerShortLabel('p2')} set to AI (balanced / tactical).`
    );

    const human = handleBattleSetController(session, 'p1', HUMAN);
    expect(human.statusMessage).toBe(`${getPlayerShortLabel('p1')} set to Human.`);
    expect(human.aiFsm).toEqual(createAiFsmState('balanced', 'tactical'));
  });

  it('records the AI speed and announces it', () => {
    const session = createInitialBattleSession('speed', { controllers: ALL_AI });
    expect(session.aiSpeed).toBe('normal');

    const fast = handleBattleSetAiSpeed(session, 'fast');
    expect(fast.aiSpeed).toBe('fast');
    expect(fast.statusMessage).toBe('AI speed set to fast.');

    const normal = handleBattleSetAiSpeed(fast, 'normal');
    expect(normal.aiSpeed).toBe('normal');
    expect(normal.statusMessage).toBe('AI speed set to normal.');
  });
});

describe('handleBattleTickAi', () => {
  it('accumulates time until the speed interval elapses, then takes one AI step', () => {
    const cfg = loadAiConfig();
    const session = createInitialBattleSession('tick', { controllers: ALL_AI });
    const normalInterval = cfg.stepIntervalSeconds.normal;
    const fastInterval = cfg.stepIntervalSeconds.fast;
    expect(fastInterval).toBeLessThan(normalInterval);

    const partial = handleBattleTickAi(session, normalInterval / 2);
    expect(partial.aiStepAccumulatorSec).toBeCloseTo(normalInterval / 2);
    expect(partial.tactical).toBe(session.tactical);
    expect(partial.commandLog).toBe(session.commandLog);

    const normalTooFast = handleBattleTickAi(session, fastInterval);
    expect(normalTooFast.commandLog).toBe(session.commandLog);
    expect(normalTooFast.aiStepAccumulatorSec).toBeCloseTo(fastInterval);

    const fastSession = handleBattleSetAiSpeed(session, 'fast');
    const fastStepped = handleBattleTickAi(fastSession, fastInterval);
    expect(fastStepped.commandLog.length).toBe(session.commandLog.length + 1);
    expect(fastStepped.aiStepAccumulatorSec).toBe(0);
  });

  it('ignores ticks for human seats, while a curtain is up, and once the match is over', () => {
    const humanSeat = createInitialBattleSession('tick-human', {
      controllers: { p1: HUMAN, p2: AI },
    });
    expect(handleBattleTickAi(humanSeat, 10)).toBe(humanSeat);

    const curtain = {
      ...createInitialBattleSession('tick-curtain', { controllers: ALL_AI }),
      privacyCurtainActive: true,
    };
    expect(handleBattleTickAi(curtain, 10)).toBe(curtain);

    const over = playToGameOver('tick-over');
    expect(handleBattleTickAi(over, 10)).toBe(over);
  });
});

describe('handleBattleStepAi', () => {
  it('makes exactly one AI decision and leaves the rest of the turn for later', () => {
    const session = createInitialBattleSession('step-one', { controllers: ALL_AI });
    const next = handleBattleStepAi(session);

    expect(next.commandLog.length).toBe(session.commandLog.length + 1);
    expect(next.aiStepAccumulatorSec).toBe(0);
    expect(next.tactical.activePlayerId).toBe('p1');
    expect(next.statusMessage).toBe(`${getPlayerShortLabel('p1')}: AI launching silo at (9,3)`);
  });

  it('points facing and the cursor at the unit that just moved', () => {
    const session = createInitialBattleSession('step-move', { controllers: ALL_AI });
    const next = handleBattleStepAi(session);
    const cmd = next.commandLog.at(-1);
    expect(cmd?.type).toBe('MOVE_UNIT');
    if (cmd?.type !== 'MOVE_UNIT') return;

    const before = session.tactical.units[cmd.unitId]?.position;
    const after = next.tactical.units[cmd.unitId]?.position;
    expect(before).toBeDefined();
    expect(after).toBeDefined();
    if (!before || !after) return;

    expect(next.cursor).toEqual(after);
    const expectedFacing =
      after.x < before.x
        ? 'west'
        : after.x > before.x
          ? 'east'
          : (session.unitFacing[cmd.unitId] ?? 'east');
    expect(next.unitFacing[cmd.unitId]).toBe(expectedFacing);
    expect(next.lastCombatEvent).toBe(session.lastCombatEvent);
    expect(next.nextAnimEventId).toBe(session.nextAnimEventId);
  });

  it('records combat: attacker and defender face each other and the animation id advances', () => {
    const config = getTacticalConfig();
    const { before, after } = stepUntilCommand(
      createInitialBattleSession('step-attack', { controllers: ALL_AI }),
      'ATTACK_UNIT'
    );
    const cmd = after.commandLog.at(-1);
    if (cmd?.type !== 'ATTACK_UNIT') throw new Error('expected an ATTACK_UNIT command');

    const atk = before.tactical.units[cmd.attackerId];
    const def = before.tactical.units[cmd.defenderId];
    expect(atk).toBeDefined();
    expect(def).toBeDefined();
    if (!atk || !def) return;

    const evt = after.lastCombatEvent;
    expect(evt?.attackerId).toBe(cmd.attackerId);
    expect(evt?.defenderId).toBe(cmd.defenderId);
    expect(evt?.attackerType).toBe(atk.type);
    expect(evt?.defenderType).toBe(def.type);
    expect(evt?.attackerPos).toEqual(atk.position);
    expect(evt?.defenderPos).toEqual(def.position);
    expect(after.nextAnimEventId).toBe(before.nextAnimEventId + 1);

    const defAfter = after.tactical.units[cmd.defenderId];
    const atkAfter = after.tactical.units[cmd.attackerId];
    expect(evt?.defenderSurvived).toBe(defAfter !== undefined);
    if (defAfter) {
      expect(evt?.damageHp).toBe(
        Math.max(1, toVisualHp(def.hp, config) - toVisualHp(defAfter.hp, config))
      );
    }
    if (atkAfter) {
      const counter = (evt?.counterDamageHp ?? 0) > 0;
      expect(counter).toBe(atkAfter.hp < atk.hp);
    }

    const towardDefender = def.position.x < atk.position.x ? 'west' : 'east';
    const towardAttacker = atk.position.x < def.position.x ? 'west' : 'east';
    expect(after.unitFacing[cmd.attackerId]).toBe(towardDefender);
    expect(after.unitFacing[cmd.defenderId]).toBe(towardAttacker);
  });

  it('announces a produced unit by its theme short name and centres the cursor on the factory', () => {
    const { before, after } = stepUntilCommand(
      createInitialBattleSession('step-produce', { controllers: ALL_AI }),
      'PRODUCE_UNIT'
    );
    const cmd = after.commandLog.at(-1);
    if (cmd?.type !== 'PRODUCE_UNIT') throw new Error('expected a PRODUCE_UNIT command');

    const producer = getPlayerShortLabel(before.tactical.activePlayerId);
    const shortName = getUnitChrome(after.themeId, cmd.unitType).shortName;
    expect(after.statusMessage).toBe(`${producer} deployed ${shortName}.`);
    expect(after.cursor).toEqual(after.tactical.properties[cmd.factoryId]?.position);
  });

  it('centres the cursor on the silo target after a missile launch', () => {
    const { after } = stepUntilCommand(
      createInitialBattleSession('step-silo', { controllers: ALL_AI }),
      'FIRE_SILO'
    );
    const cmd = after.commandLog.at(-1);
    if (cmd?.type !== 'FIRE_SILO') throw new Error('expected a FIRE_SILO command');
    expect(after.cursor).toEqual(cmd.targetCoord);
  });

  it('is a no-op once the match is over, while a curtain is up, or for a human seat', () => {
    const humanSeat = createInitialBattleSession('step-human', {
      controllers: { p1: HUMAN, p2: AI },
    });
    expect(handleBattleStepAi(humanSeat)).toBe(humanSeat);

    const curtain = {
      ...createInitialBattleSession('step-curtain', { controllers: ALL_AI }),
      privacyCurtainActive: true,
    };
    expect(handleBattleStepAi(curtain)).toBe(curtain);

    const over = playToGameOver('step-over');
    expect(handleBattleStepAi(over)).toBe(over);
  });
});

describe('handleBattleSkipAiTurn', () => {
  it('resolves the whole AI turn and hands play to the next seat', () => {
    const session = createInitialBattleSession('skip-turn', { controllers: ALL_AI });
    const after = handleBattleSkipAiTurn(session);

    expect(after.tactical.activePlayerId).toBe('p2');
    expect(after.tactical.turn).toBe(1);
    expect(after.statusMessage).toBe(`Day 1 · ${getPlayerShortLabel('p2')} turn.`);
    expect(after.commandLog.at(-1)).toEqual({ type: 'BEGIN_TURN' });
    expect(after.commandLog.length).toBeGreaterThan(session.commandLog.length + 1);
    expect(after.aiStepAccumulatorSec).toBe(0);
    expect(after.selectedUnitId).toBeNull();
    expect(after.plannedPath).toEqual([]);
    expect(after.privacyCurtainActive).toBe(false);
    expect(after.aiFsm).toEqual(buildFsmForController(AI));
  });

  it('raises the curtain when the AI hands a fog-of-war match to a second human', () => {
    const session = createInitialBattleSession('skip-curtain', {
      mapId: 'four-way-basin',
      fogOfWar: true,
      controllers: { p1: AI, p2: HUMAN, p3: HUMAN, p4: AI },
    });
    const after = handleBattleSkipAiTurn(session);
    expect(after.tactical.activePlayerId).toBe('p2');
    expect(after.privacyCurtainActive).toBe(true);

    const skipped = handleBattleSkipAiTurn({ ...session, skipPrivacyCurtain: true });
    expect(skipped.privacyCurtainActive).toBe(false);
  });

  it('does nothing for a human seat or a finished match', () => {
    const humanSeat = createInitialBattleSession('skip-human', {
      controllers: { p1: HUMAN, p2: AI },
    });
    expect(handleBattleSkipAiTurn(humanSeat)).toBe(humanSeat);

    const over = playToGameOver('skip-over');
    expect(handleBattleSkipAiTurn(over)).toBe(over);
  });

  it('ends the match with a turn-limit score victory when the last day closes', () => {
    const over = playToGameOver('skip-turn-limit');
    expect(over.tactical.winState.winner).toBe('p2');
    expect(over.victoryReason).toBe('Turn Limit Score Victory');
    expect(over.statusMessage).toBe(
      `${getPlayerShortLabel('p2')} wins (Turn Limit Score Victory).`
    );
    expect(over.commandLog.at(-1)).toEqual({ type: 'END_TURN' });
  });
});

type BattleFacingLike = BattleState['unitFacing'][string];

/** Spec for the facing rule: horizontal motion wins, otherwise keep the previous facing. */
function expectedFacing(
  from: { readonly x: number },
  to: { readonly x: number },
  fallback: BattleFacingLike
): BattleFacingLike {
  if (to.x < from.x) return 'west';
  if (to.x > from.x) return 'east';
  return fallback ?? 'east';
}

/** Independent check of what a single AI decision must leave behind on the session. */
function expectStepOutcome(before: BattleState, after: BattleState): void {
  const cmd = after.commandLog.at(-1);
  const logged = after.commandLog.length > before.commandLog.length;
  const label = getPlayerShortLabel(before.tactical.activePlayerId);
  expect(after.aiStepAccumulatorSec).toBe(0);

  if (!logged || cmd === undefined) {
    expect(after.cursor).toBe(before.cursor);
    expect(after.lastCombatEvent).toBe(before.lastCombatEvent);
    return;
  }

  if (cmd.type === 'MOVE_UNIT') {
    const from = before.tactical.units[cmd.unitId]?.position;
    const to = after.tactical.units[cmd.unitId]?.position;
    if (!from || !to) throw new Error('moved unit missing');
    expect(after.cursor).toEqual(to);
    expect(after.unitFacing[cmd.unitId]).toBe(
      expectedFacing(from, to, before.unitFacing[cmd.unitId])
    );
    expect(after.lastCombatEvent).toBe(before.lastCombatEvent);
    expect(after.nextAnimEventId).toBe(before.nextAnimEventId);
    return;
  }

  if (cmd.type === 'ATTACK_UNIT') {
    const atk = before.tactical.units[cmd.attackerId];
    const def = before.tactical.units[cmd.defenderId];
    if (!atk || !def) throw new Error('attack participants missing');
    expect(after.cursor).toEqual(def.position);
    expect(after.lastCombatEvent?.attackerId).toBe(cmd.attackerId);
    expect(after.lastCombatEvent?.defenderId).toBe(cmd.defenderId);
    expect(after.nextAnimEventId).toBe(before.nextAnimEventId + 1);
    expect(after.unitFacing[cmd.attackerId]).toBe(
      expectedFacing(atk.position, def.position, before.unitFacing[cmd.attackerId])
    );
    expect(after.unitFacing[cmd.defenderId]).toBe(
      expectedFacing(def.position, atk.position, before.unitFacing[cmd.defenderId])
    );
    return;
  }

  expect(after.lastCombatEvent).toBe(before.lastCombatEvent);
  expect(after.nextAnimEventId).toBe(before.nextAnimEventId);

  if (cmd.type === 'FIRE_SILO') {
    expect(after.cursor).toEqual(cmd.targetCoord);
  } else if (cmd.type === 'PRODUCE_UNIT') {
    expect(after.cursor).toEqual(after.tactical.properties[cmd.factoryId]?.position);
    if (!after.tactical.winState.isGameOver) {
      expect(after.statusMessage).toBe(
        `${label} deployed ${getUnitChrome(after.themeId, cmd.unitType).shortName}.`
      );
    }
  } else {
    expect(after.cursor).toBe(before.cursor);
  }

  if (
    (cmd.type === 'END_TURN' || cmd.type === 'BEGIN_TURN') &&
    !after.tactical.winState.isGameOver
  ) {
    const next = getPlayerShortLabel(after.tactical.activePlayerId);
    expect(after.statusMessage.startsWith(`Day ${after.tactical.turn} · ${next} turn.`)).toBe(true);
  } else if (cmd.type !== 'PRODUCE_UNIT' && !after.tactical.winState.isGameOver) {
    expect(after.statusMessage.startsWith(`${label}: `)).toBe(true);
  }
}

describe('AI decisions keep the session bookkeeping honest across a match', () => {
  const SWEEPS = [
    { seed: 'sweep-island', mapId: 'island-strait' },
    { seed: 'sweep-crossroads', mapId: 'crossroads' },
    { seed: 'sweep-basin', mapId: 'four-way-basin' },
    { seed: 'sweep-fog', mapId: 'island-strait', fogOfWar: true },
  ] as const;

  for (const sweep of SWEEPS) {
    it(`${sweep.mapId}${'fogOfWar' in sweep ? ' (fog)' : ''} keeps cursor, facing, and status in step`, () => {
      let cur = createInitialBattleSession(sweep.seed, {
        mapId: sweep.mapId,
        controllers: ALL_AI,
        ...('fogOfWar' in sweep ? { fogOfWar: sweep.fogOfWar } : {}),
      });
      for (let i = 0; i < 120; i += 1) {
        const next = handleBattleStepAi(cur);
        expectStepOutcome(cur, next);
        cur = next;
      }
      expect(cur.commandLog.length).toBeGreaterThan(1);
    });
  }
});
