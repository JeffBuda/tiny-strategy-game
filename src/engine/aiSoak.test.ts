import { describe, expect, it } from 'vitest';
import {
  createAiFsmState,
  createEmptyAiMemory,
  loadAiConfig,
  recordAmbushMemory,
  stepAiFsm,
  type AiFsmState,
  type AiMemoryPort,
  type AiMemorySnapshot,
  type AiStrategyId,
} from '@/engine/ai/index';
import type { BattleMapId } from '@/engine/battle.types';
import {
  buildMapProperties,
  buildMapUnits,
  getBattleMapDefinition,
  getTacticalConfig,
} from '@/engine/tacticsCatalog';
import {
  computePlayerScore,
  createTacticalState,
  deserializeReplay,
  hashState,
  projectFogOfWarView,
  replay,
  serializeReplay,
  step,
  type PlayerId,
  type TacticalCommand,
  type TacticalGameState,
} from '@/engine/tactics/index';

const CONFIG = getTacticalConfig();
const AI_CONFIG = loadAiConfig();

const CURATED_MAPS: readonly BattleMapId[] = ['island-strait', 'crossroads', 'four-way-basin'];
const AI_STRATEGIES: readonly AiStrategyId[] = ['balanced', 'blitz', 'fortress'];
const FOW_MODES = [false, true] as const;

const IS_COVERAGE = process.env.COVERAGE_RUN === '1';
const MAX_SOAK_TURNS_2P = IS_COVERAGE ? 5 : process.env.RUN_SLOW_TESTS === '1' ? 10 : 7;
const MAX_SOAK_TURNS_4P = IS_COVERAGE ? 3 : process.env.RUN_SLOW_TESTS === '1' ? 6 : 4;

function maxTurnsForMap(mapId: BattleMapId): number {
  return mapId === 'four-way-basin' ? MAX_SOAK_TURNS_4P : MAX_SOAK_TURNS_2P;
}

interface SoakResult {
  readonly finalState: TacticalGameState;
  readonly turnsCompleted: number;
  readonly totalCommands: number;
  readonly illegalCommands: readonly string[];
  readonly stuckTurns: number;
  readonly replayValid: boolean;
  readonly replayHashMatches: boolean;
}

function runCuratedMapAiSoak(
  mapId: BattleMapId,
  strategy: AiStrategyId,
  fogOfWar: boolean
): SoakResult {
  const mapDef = getBattleMapDefinition(mapId);
  const seedBase = mapId.length * 1009 + strategy.length * 37 + (fogOfWar ? 503 : 101);

  const maxSoakTurns = maxTurnsForMap(mapId);
  const initial = createTacticalState(
    {
      seed: seedBase,
      playerOrder: mapDef.playerOrder,
      fogOfWar,
      luckEnabled: false,
      weather: CONFIG.defaultWeather,
      propertyWinTarget: mapDef.defaultPropertyWinTarget,
      maxTurns: maxSoakTurns,
      map: { width: mapDef.width, height: mapDef.height, tiles: mapDef.tiles },
      properties: buildMapProperties(mapDef, CONFIG),
      units: buildMapUnits(mapDef, CONFIG),
      startingFunds: mapDef.startingFunds,
    },
    CONFIG
  );

  const memories: Record<PlayerId, AiMemorySnapshot> = {
    p1: createEmptyAiMemory('p1'),
    p2: createEmptyAiMemory('p2'),
    p3: createEmptyAiMemory('p3'),
    p4: createEmptyAiMemory('p4'),
  };
  const fsms: Record<PlayerId, AiFsmState> = {
    p1: createAiFsmState(strategy, 'tactical'),
    p2: createAiFsmState(strategy, 'tactical'),
    p3: createAiFsmState(strategy, 'tactical'),
    p4: createAiFsmState(strategy, 'tactical'),
  };

  const commandLog: TacticalCommand[] = [];
  const illegalCommands: string[] = [];
  let stuckTurns = 0;

  const began = step(initial, { type: 'BEGIN_TURN' }, CONFIG);
  expect(began.ok).toBe(true);
  commandLog.push({ type: 'BEGIN_TURN' });
  let state = began.nextState;

  const maxTurnCycles = maxSoakTurns * mapDef.playerOrder.length + 4;
  let turnCycles = 0;

  while (!state.winState.isGameOver && turnCycles < maxTurnCycles) {
    turnCycles += 1;
    const turnOwner = state.activePlayerId;
    fsms[turnOwner] = createAiFsmState(strategy, 'tactical');

    let turnEnded = false;
    let commandsInTurn = 0;
    const maxCommandsThisTurn = AI_CONFIG.maxCommandsPerTurn + 8;

    while (!state.winState.isGameOver && !turnEnded && commandsInTurn < maxCommandsThisTurn) {
      commandsInTurn += 1;
      const view = projectFogOfWarView(state, CONFIG, turnOwner);
      const port: AiMemoryPort = {
        getMemory: () => memories[turnOwner],
        setMemory: (next) => {
          memories[turnOwner] = next;
        },
      };
      const outcome = stepAiFsm(fsms[turnOwner], view, CONFIG, AI_CONFIG, port);
      fsms[turnOwner] = outcome.nextFsm;

      if (!outcome.command) {
        stuckTurns += 1;
        break;
      }

      const applied = step(state, outcome.command, CONFIG);
      if (!applied.ok) {
        illegalCommands.push(
          `turn=${state.turn} player=${turnOwner} cmd=${outcome.command.type} reason=${applied.reason}`
        );
        // Attempt clean recovery so soak reports all issues without infinite looping
        const fallback: TacticalCommand =
          state.pendingAction !== null
            ? { type: 'WAIT_UNIT', unitId: state.pendingAction.unitId }
            : { type: 'END_TURN' };
        const rec = step(state, fallback, CONFIG);
        if (!rec.ok) {
          stuckTurns += 1;
          break;
        }
        commandLog.push(fallback);
        state = rec.nextState;
        if (fallback.type === 'END_TURN') turnEnded = true;
        continue;
      }

      commandLog.push(outcome.command);
      state = applied.nextState;

      if (
        applied.events.some((e) => e.type === 'UNIT_AMBUSHED') &&
        outcome.command.type === 'MOVE_UNIT'
      ) {
        const movedUnit = state.units[outcome.command.unitId];
        if (movedUnit) {
          memories[turnOwner] = recordAmbushMemory(memories[turnOwner], movedUnit.position);
        }
        fsms[turnOwner] = { ...fsms[turnOwner], plannedFollowUp: null };
      }

      if (outcome.command.type === 'END_TURN') {
        turnEnded = true;
      }
    }

    if (!state.winState.isGameOver && !turnEnded) {
      stuckTurns += 1;
      break;
    }

    if (!state.winState.isGameOver) {
      const nextBegin = step(state, { type: 'BEGIN_TURN' }, CONFIG);
      expect(nextBegin.ok).toBe(true);
      commandLog.push({ type: 'BEGIN_TURN' });
      state = nextBegin.nextState;
    }
  }

  const replayJson = serializeReplay(initial, commandLog, CONFIG);
  const parsed = deserializeReplay(replayJson, CONFIG);
  const replayed = parsed.ok ? replay(parsed.initialState, parsed.commands, CONFIG) : null;

  return {
    finalState: state,
    turnsCompleted: state.turn,
    totalCommands: commandLog.length,
    illegalCommands,
    stuckTurns,
    replayValid: Boolean(parsed.ok && replayed?.isValid && replayed.mismatches.length === 0),
    replayHashMatches: replayed?.finalHash === hashState(state),
  };
}

describe('Multi-map AI-vs-AI soak tests (all 3 maps × 3 strategies × FoW on/off)', () => {
  const cases = CURATED_MAPS.flatMap((mapId) =>
    AI_STRATEGIES.flatMap((strategy) =>
      FOW_MODES.map((fogOfWar) => ({ mapId, strategy, fogOfWar }))
    )
  );

  it.each(cases)(
    'completes $mapId with $strategy AI (fogOfWar=$fogOfWar): zero stuck turns, zero illegal commands, valid replay',
    ({ mapId, strategy, fogOfWar }) => {
      const res = runCuratedMapAiSoak(mapId, strategy, fogOfWar);

      expect(res.stuckTurns).toBe(0);
      expect(res.illegalCommands).toEqual([]);
      expect(res.finalState.winState.isGameOver).toBe(true);
      expect(res.finalState.phase).toBe('GAME_OVER');
      if (res.finalState.winState.winner !== null) {
        expect(res.finalState.playerOrder).toContain(res.finalState.winState.winner);
      } else {
        // Turn-limit draws are valid when multiple active players tie for the top score.
        const activePlayers = res.finalState.playerOrder.filter(
          (pid) => !res.finalState.eliminatedPlayers.includes(pid)
        );
        const scores = activePlayers.map((pid) => computePlayerScore(res.finalState, pid, CONFIG));
        const maxScore = scores.reduce((best, s) => Math.max(best, s), -1);
        const tiedLeaders = scores.filter((s) => s === maxScore);
        expect(activePlayers.length === 0 || tiedLeaders.length > 1).toBe(true);
      }
      expect(res.turnsCompleted).toBeLessThanOrEqual(maxTurnsForMap(mapId) + 1);
      expect(res.totalCommands).toBeGreaterThan(2);
      expect(res.replayValid).toBe(true);
      expect(res.replayHashMatches).toBe(true);

      // Verify clean final board coordinates & non-negative funds
      const occupied = new Set<string>();
      for (const unit of Object.values(res.finalState.units)) {
        if (!unit || unit.isLoaded) continue;
        const key = `${unit.position.x},${unit.position.y}`;
        expect(occupied.has(key)).toBe(false);
        occupied.add(key);
      }
      for (const pid of res.finalState.playerOrder) {
        expect(res.finalState.funds[pid]).toBeGreaterThanOrEqual(0);
      }
    }
  );

  it('safely aborts a planned UNLOAD_UNIT follow-up to WAIT_UNIT if a Fog-of-War move reveals an enemy on the drop tile', () => {
    const mapDef = getBattleMapDefinition('island-strait');
    const initial = createTacticalState(
      {
        seed: 42,
        playerOrder: ['p1', 'p2'],
        fogOfWar: true,
        map: { width: mapDef.width, height: mapDef.height, tiles: mapDef.tiles },
        units: {
          p1_ifv: {
            id: 'p1_ifv',
            owner: 'p1',
            type: 'ifv',
            hp: 100,
            ammo: 6,
            fuel: 60,
            position: { x: 2, y: 2 },
            hasActed: false,
            isLoaded: false,
            loadedUnitIds: ['p1_cargo'],
            isSubmerged: false,
            isStealthed: false,
          },
          p1_cargo: {
            id: 'p1_cargo',
            owner: 'p1',
            type: 'infantry_squad',
            hp: 100,
            ammo: -1,
            fuel: 99,
            position: { x: 2, y: 2 },
            hasActed: false,
            isLoaded: true,
            loadedUnitIds: [],
            isSubmerged: false,
            isStealthed: false,
          },
          p2_blocker: {
            id: 'p2_blocker',
            owner: 'p2',
            type: 'infantry_squad',
            hp: 100,
            ammo: -1,
            fuel: 99,
            position: { x: 3, y: 2 },
            hasActed: false,
            isLoaded: false,
            loadedUnitIds: [],
            isSubmerged: false,
            isStealthed: false,
          },
        },
      },
      CONFIG
    );
    const began = step(initial, { type: 'BEGIN_TURN' }, CONFIG);
    expect(began.ok).toBe(true);
    const moved = step(
      began.nextState,
      { type: 'MOVE_UNIT', unitId: 'p1_ifv', path: [{ x: 2, y: 2 }] },
      CONFIG
    );
    expect(moved.ok).toBe(true);
    const view = projectFogOfWarView(moved.nextState, CONFIG, 'p1');
    const mem = createEmptyAiMemory('p1');
    const fsm: AiFsmState = {
      ...createAiFsmState('balanced', 'tactical'),
      phase: 'FOLLOW_UP',
      plannedFollowUp: {
        type: 'UNLOAD_UNIT',
        transportId: 'p1_ifv',
        cargoUnitId: 'p1_cargo',
        destination: { x: 3, y: 2 },
      },
    };
    const outcome = stepAiFsm(fsm, view, CONFIG, AI_CONFIG, {
      getMemory: () => mem,
      setMemory: () => undefined,
    });
    expect(outcome.command).toEqual({ type: 'WAIT_UNIT', unitId: 'p1_ifv' });
  });
});
