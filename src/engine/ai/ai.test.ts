import { describe, expect, it, vi } from 'vitest';
import { deepFreeze } from '@/test/deepFreeze';
import {
  createTacticalState,
  hashState,
  loadDefaultConfig,
  projectFogOfWarView,
  step,
  type PlayerId,
  type TacticalGameState,
  type TacticalMap,
  type TacticalUnit,
} from '../tactics/index';
import {
  BALANCED_AI_FSM,
  BLITZ_AI_FSM,
  createAiFsmState,
  createEmptyAiMemory,
  createReadOnlyMemoryPort,
  FORTRESS_AI_FSM,
  isAiDifficultyId,
  isAiStrategyId,
  loadAiConfig,
  mergeObservationIntoMemory,
  recordAmbushMemory,
  stepAiFsm,
  type AiFsmState,
  type AiMemoryPort,
  type AiMemorySnapshot,
  type AiStrategyId,
} from './index';

const GAME_CONFIG = loadDefaultConfig();
const AI_CONFIG = loadAiConfig();

function makeMap(width: number, height: number, fill = 'plain'): TacticalMap {
  return {
    width,
    height,
    tiles: Array.from({ length: height }, () => Array.from({ length: width }, () => fill)),
  };
}

function makeUnit(
  overrides: Partial<TacticalUnit> & { readonly id: string; readonly type: string }
): TacticalUnit {
  const spec = GAME_CONFIG.units[overrides.type];
  return {
    owner: 'p1',
    hp: 100,
    ammo: spec?.maxAmmo ?? 0,
    fuel: spec?.maxFuel ?? 99,
    position: { x: 0, y: 0 },
    hasActed: false,
    isLoaded: false,
    loadedUnitIds: [],
    isSubmerged: false,
    isStealthed: false,
    ...overrides,
  };
}

function beginOrders(state: TacticalGameState): TacticalGameState {
  const res = step(state, { type: 'BEGIN_TURN' }, GAME_CONFIG);
  expect(res.ok).toBe(true);
  return res.nextState;
}

describe('Standalone AI FSM suite (FoW-honest + injected memory port + multi-strategy)', () => {
  it('validates config loader & strategy registry', () => {
    expect(AI_CONFIG.defaultDifficulty).toBe('tactical');
    expect(AI_CONFIG.defaultStrategy).toBe('balanced');
    expect(isAiDifficultyId('recruit')).toBe(true);
    expect(isAiDifficultyId('invalid')).toBe(false);
    expect(isAiStrategyId('blitz')).toBe(true);
    expect(isAiStrategyId('fortress')).toBe(true);
    expect(isAiStrategyId('unknown')).toBe(false);
    expect(BALANCED_AI_FSM.phaseOrder).not.toEqual(BLITZ_AI_FSM.phaseOrder);
    expect(FORTRESS_AI_FSM.phaseOrder).not.toEqual(BLITZ_AI_FSM.phaseOrder);
  });

  it('strictly honors Fog of War via projectFogOfWarView and never targets hidden enemies', () => {
    const map: TacticalMap = {
      width: 8,
      height: 4,
      tiles: [
        ['plain', 'plain', 'forest', 'plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
      ],
    };
    const state = beginOrders(
      createTacticalState(
        {
          seed: 42,
          fogOfWar: true,
          map,
          units: {
            p1_tank: makeUnit({
              id: 'p1_tank',
              type: 'main_battle_tank',
              owner: 'p1',
              position: { x: 0, y: 0 },
            }),
            p2_hidden_forest: makeUnit({
              id: 'p2_hidden_forest',
              type: 'infantry_squad',
              owner: 'p2',
              position: { x: 2, y: 0 },
            }),
            p2_hidden_far: makeUnit({
              id: 'p2_hidden_far',
              type: 'main_battle_tank',
              owner: 'p2',
              position: { x: 7, y: 3 },
            }),
            p2_stealthed: makeUnit({
              id: 'p2_stealthed',
              type: 'stealth_multirole',
              owner: 'p2',
              position: { x: 0, y: 2 },
              isStealthed: true,
            }),
          },
        },
        GAME_CONFIG
      )
    );

    const view = projectFogOfWarView(state, GAME_CONFIG, 'p1');
    expect(view.visibleUnits.p1_tank).toBeDefined();
    expect(view.visibleUnits.p2_hidden_forest).toBeUndefined();
    expect(view.visibleUnits.p2_hidden_far).toBeUndefined();
    expect(view.visibleUnits.p2_stealthed).toBeUndefined();

    const getMemory = vi.fn(() => createEmptyAiMemory('p1'));
    const setMemory = vi.fn();
    const port: AiMemoryPort = { getMemory, setMemory };

    const outcome = stepAiFsm(
      createAiFsmState('blitz', 'commander'),
      deepFreeze(view),
      GAME_CONFIG,
      AI_CONFIG,
      port
    );
    expect(getMemory).toHaveBeenCalled();
    expect(setMemory).toHaveBeenCalled();
    expect(outcome.command?.type).not.toBe('ATTACK_UNIT');
  });

  it('persists sightings via injected memory getter/setter, hunts remembered FoW units, and invalidates cleared tiles', () => {
    const map = makeMap(8, 3);
    const turn1 = beginOrders(
      createTacticalState(
        {
          seed: 77,
          fogOfWar: true,
          map,
          units: {
            p1_scout: makeUnit({
              id: 'p1_scout',
              type: 'scout_car',
              owner: 'p1',
              position: { x: 0, y: 1 },
            }),
            p2_chopper: makeUnit({
              id: 'p2_chopper',
              type: 'attack_copter',
              owner: 'p2',
              position: { x: 3, y: 1 },
            }),
          },
          properties: {
            p1_fac: {
              id: 'p1_fac',
              owner: 'p1',
              type: 'factory',
              position: { x: 0, y: 0 },
              capturePoints: 20,
            },
          },
          startingFunds: { p1: 10000, p2: 0 },
        },
        GAME_CONFIG
      )
    );

    const view1 = projectFogOfWarView(turn1, GAME_CONFIG, 'p1');
    const mem1 = mergeObservationIntoMemory(
      createEmptyAiMemory('p1'),
      view1,
      AI_CONFIG.memoryHorizonTurns
    );
    expect(mem1.lastSeenEnemies.p2_chopper?.lastPos).toEqual({ x: 3, y: 1 });

    const scoutUnit = turn1.units.p1_scout;
    const chopperUnit = turn1.units.p2_chopper;
    expect(scoutUnit).toBeDefined();
    expect(chopperUnit).toBeDefined();
    if (!scoutUnit || !chopperUnit) return;

    const turn2: TacticalGameState = {
      ...turn1,
      turn: 2,
      units: {
        p1_scout: { ...scoutUnit, position: { x: 0, y: 1 } },
        p2_chopper: { ...chopperUnit, position: { x: 7, y: 1 } },
      },
    };
    const view2 = projectFogOfWarView(turn2, GAME_CONFIG, 'p1');
    expect(view2.visibleUnits.p2_chopper).toBeUndefined();

    let storedMem = mem1;
    const port1: AiMemoryPort = {
      getMemory: () => storedMem,
      setMemory: (next) => {
        storedMem = next;
      },
    };
    const result = stepAiFsm(
      createAiFsmState('blitz', 'tactical'),
      view2,
      GAME_CONFIG,
      AI_CONFIG,
      port1
    );
    expect(storedMem.lastSeenEnemies.p2_chopper).toBeUndefined();
    expect(result.command).not.toBeNull();

    const unseenMemory: AiMemorySnapshot = {
      ...createEmptyAiMemory('p1'),
      lastObservedTurn: 1,
      lastSeenEnemies: {
        p2_chopper: {
          unitId: 'p2_chopper',
          type: 'attack_copter',
          owner: 'p2',
          lastPos: { x: 6, y: 1 },
          lastHp: 100,
          lastSeenTurn: 1,
        },
      },
    };
    const prodStep = stepAiFsm(
      { ...createAiFsmState('fortress', 'tactical'), phase: 'PRODUCTION' },
      view2,
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(unseenMemory)
    );
    expect(prodStep.nextMemory.lastSeenEnemies.p2_chopper).toBeDefined();
    expect(prodStep.command?.type).toBe('PRODUCE_UNIT');

    const amb1 = recordAmbushMemory(unseenMemory, { x: 2, y: 1 });
    const amb2 = recordAmbushMemory(amb1, { x: 2, y: 1 });
    expect(amb2.ambushCoords).toEqual([{ x: 2, y: 1 }]);
  });

  it('produces genuinely different priorities between Blitz and Fortress FSMs on the same board', () => {
    const map: TacticalMap = {
      width: 6,
      height: 4,
      tiles: [
        ['plain', 'city', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
      ],
    };
    const state = beginOrders(
      createTacticalState(
        {
          seed: 101,
          luckEnabled: false,
          map,
          units: {
            p1_inf: makeUnit({
              id: 'p1_inf',
              type: 'infantry_squad',
              owner: 'p1',
              position: { x: 1, y: 0 },
            }),
            p1_tank: makeUnit({
              id: 'p1_tank',
              type: 'main_battle_tank',
              owner: 'p1',
              position: { x: 2, y: 1 },
            }),
            p2_inf: makeUnit({
              id: 'p2_inf',
              type: 'infantry_squad',
              owner: 'p2',
              position: { x: 3, y: 1 },
            }),
          },
          properties: {
            n_city: {
              id: 'n_city',
              owner: null,
              type: 'city',
              position: { x: 1, y: 0 },
              capturePoints: 20,
            },
          },
        },
        GAME_CONFIG
      )
    );
    const view = projectFogOfWarView(state, GAME_CONFIG, 'p1');

    const blitzRes = stepAiFsm(
      createAiFsmState('blitz', 'tactical'),
      view,
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    const fortressRes = stepAiFsm(
      createAiFsmState('fortress', 'tactical'),
      view,
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );

    expect(blitzRes.command?.type).toBe('ATTACK_UNIT');
    expect(fortressRes.command?.type).toBe('CAPTURE_PROPERTY');
  });

  it('executes silo launches, supply, unload, load, join, and concealment commands cleanly', () => {
    const map: TacticalMap = {
      width: 8,
      height: 5,
      tiles: [
        ['plain', 'silo', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'city', 'plain', 'plain', 'plain'],
        ['sea', 'sea', 'sea', 'sea', 'sea', 'sea', 'sea', 'sea'],
      ],
    };
    const state = beginOrders(
      createTacticalState(
        {
          seed: 55,
          luckEnabled: false,
          map,
          units: {
            p1_inf: makeUnit({
              id: 'p1_inf',
              type: 'infantry_squad',
              owner: 'p1',
              position: { x: 1, y: 0 },
            }),
            p1_truck: makeUnit({
              id: 'p1_truck',
              type: 'supply_truck',
              owner: 'p1',
              position: { x: 0, y: 2 },
            }),
            p1_lowfuel: makeUnit({
              id: 'p1_lowfuel',
              type: 'main_battle_tank',
              owner: 'p1',
              position: { x: 1, y: 2 },
              fuel: 10,
            }),
            p1_ifv: makeUnit({
              id: 'p1_ifv',
              type: 'ifv',
              owner: 'p1',
              position: { x: 3, y: 3 },
              loadedUnitIds: ['p1_cargo'],
            }),
            p1_cargo: makeUnit({
              id: 'p1_cargo',
              type: 'infantry_squad',
              owner: 'p1',
              position: { x: 3, y: 3 },
              isLoaded: true,
            }),
            p1_sub: makeUnit({
              id: 'p1_sub',
              type: 'attack_submarine',
              owner: 'p1',
              position: { x: 0, y: 4 },
            }),
            p2_a: makeUnit({
              id: 'p2_a',
              type: 'main_battle_tank',
              owner: 'p2',
              position: { x: 6, y: 1 },
            }),
            p2_b: makeUnit({
              id: 'p2_b',
              type: 'infantry_squad',
              owner: 'p2',
              position: { x: 6, y: 2 },
            }),
          },
          properties: {
            s1: {
              id: 's1',
              owner: null,
              type: 'silo',
              position: { x: 1, y: 0 },
              capturePoints: 20,
              siloSpent: false,
            },
            c1: {
              id: 'c1',
              owner: null,
              type: 'city',
              position: { x: 4, y: 3 },
              capturePoints: 20,
            },
          },
        },
        GAME_CONFIG
      )
    );

    const postBeginLowFuel = state.units.p1_lowfuel;
    expect(postBeginLowFuel).toBeDefined();
    if (!postBeginLowFuel) return;
    const supplyState: TacticalGameState = {
      ...state,
      units: {
        ...state.units,
        p1_lowfuel: { ...postBeginLowFuel, fuel: 10 },
      },
    };
    const view = projectFogOfWarView(supplyState, GAME_CONFIG, 'p1');
    const siloStep = stepAiFsm(
      createAiFsmState('balanced', 'tactical'),
      view,
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(siloStep.command?.type).toBe('FIRE_SILO');

    const logStep = stepAiFsm(
      { ...createAiFsmState('balanced', 'tactical'), phase: 'LOGISTICS' },
      view,
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(logStep.command?.type).toBe('SUPPLY_ADJACENT');

    const noTruckState: TacticalGameState = {
      ...supplyState,
      units: { ...supplyState.units, p1_truck: undefined },
    };
    const unloadStep = stepAiFsm(
      { ...createAiFsmState('balanced', 'tactical'), phase: 'LOGISTICS' },
      projectFogOfWarView(noTruckState, GAME_CONFIG, 'p1'),
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(unloadStep.command?.type).toBe('UNLOAD_UNIT');

    const subOnlyState = beginOrders(
      createTacticalState(
        {
          seed: 56,
          map,
          units: {
            p1_sub: makeUnit({
              id: 'p1_sub',
              type: 'attack_submarine',
              owner: 'p1',
              position: { x: 0, y: 4 },
            }),
            p2_a: makeUnit({
              id: 'p2_a',
              type: 'main_battle_tank',
              owner: 'p2',
              position: { x: 6, y: 1 },
            }),
          },
        },
        GAME_CONFIG
      )
    );
    const subStep = stepAiFsm(
      { ...createAiFsmState('balanced', 'tactical'), phase: 'COMBAT' },
      projectFogOfWarView(subOnlyState, GAME_CONFIG, 'p1'),
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(subStep.command?.type).toBe('SUBMERGE_UNIT');

    // Join low-HP squads, load infantry onto empty transport, and engage aircraft stealth
    const joinState = beginOrders(
      createTacticalState(
        {
          seed: 57,
          map,
          units: {
            p1_inf_a: makeUnit({
              id: 'p1_inf_a',
              type: 'infantry_squad',
              owner: 'p1',
              hp: 30,
              position: { x: 0, y: 1 },
            }),
            p1_inf_b: makeUnit({
              id: 'p1_inf_b',
              type: 'infantry_squad',
              owner: 'p1',
              hp: 60,
              position: { x: 1, y: 1 },
            }),
            p2_a: makeUnit({
              id: 'p2_a',
              type: 'main_battle_tank',
              owner: 'p2',
              position: { x: 6, y: 1 },
            }),
          },
        },
        GAME_CONFIG
      )
    );
    const joinStep = stepAiFsm(
      { ...createAiFsmState('balanced', 'tactical'), phase: 'LOGISTICS' },
      projectFogOfWarView(joinState, GAME_CONFIG, 'p1'),
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(joinStep.command?.type).toBe('JOIN_UNITS');

    const loadState = beginOrders(
      createTacticalState(
        {
          seed: 58,
          map,
          units: {
            p1_inf_c: makeUnit({
              id: 'p1_inf_c',
              type: 'infantry_squad',
              owner: 'p1',
              position: { x: 0, y: 1 },
            }),
            p1_ifv_empty: makeUnit({
              id: 'p1_ifv_empty',
              type: 'ifv',
              owner: 'p1',
              position: { x: 1, y: 1 },
            }),
            p2_a: makeUnit({
              id: 'p2_a',
              type: 'main_battle_tank',
              owner: 'p2',
              position: { x: 6, y: 1 },
            }),
          },
        },
        GAME_CONFIG
      )
    );
    const loadStep = stepAiFsm(
      { ...createAiFsmState('balanced', 'tactical'), phase: 'LOGISTICS' },
      projectFogOfWarView(loadState, GAME_CONFIG, 'p1'),
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(loadStep.command?.type).toBe('LOAD_UNIT');

    const stealthState = beginOrders(
      createTacticalState(
        {
          seed: 59,
          map,
          units: {
            p1_stealth: makeUnit({
              id: 'p1_stealth',
              type: 'stealth_multirole',
              owner: 'p1',
              position: { x: 0, y: 0 },
            }),
            p2_a: makeUnit({
              id: 'p2_a',
              type: 'main_battle_tank',
              owner: 'p2',
              position: { x: 7, y: 3 },
            }),
          },
        },
        GAME_CONFIG
      )
    );
    const stealthStep = stepAiFsm(
      { ...createAiFsmState('balanced', 'commander'), phase: 'COMBAT' },
      projectFogOfWarView(stealthState, GAME_CONFIG, 'p1'),
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(stealthStep.command?.type).toBe('ENABLE_STEALTH');

    // Guard branches: non-active viewer, maxCommandsPerTurn cap, and memory horizon expiry
    const wrongViewerView = projectFogOfWarView(stealthState, GAME_CONFIG, 'p2');
    const idleStep = stepAiFsm(
      createAiFsmState('balanced', 'tactical'),
      wrongViewerView,
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p2'))
    );
    expect(idleStep.command).toBeNull();

    const cappedStep = stepAiFsm(
      {
        ...createAiFsmState('balanced', 'tactical'),
        commandsThisTurn: AI_CONFIG.maxCommandsPerTurn,
      },
      projectFogOfWarView(stealthState, GAME_CONFIG, 'p1'),
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(cappedStep.command?.type).toBe('END_TURN');

    const expiredMem = mergeObservationIntoMemory(
      {
        ...createEmptyAiMemory('p1'),
        lastObservedTurn: 1,
        lastSeenEnemies: {
          old_enemy: {
            unitId: 'old_enemy',
            type: 'main_battle_tank',
            owner: 'p2',
            lastPos: { x: 7, y: 0 },
            lastHp: 100,
            lastSeenTurn: 1,
          },
        },
      },
      { ...projectFogOfWarView(stealthState, GAME_CONFIG, 'p1'), turn: 10 },
      AI_CONFIG.memoryHorizonTurns
    );
    expect(expiredMem.lastSeenEnemies.old_enemy).toBeUndefined();
  });

  it('runs a deterministic multi-turn Blitz vs Fortress AI-vs-AI match with identical SHA-256 hashes', () => {
    const runArena = (seed: number): string => {
      const map: TacticalMap = {
        width: 8,
        height: 5,
        tiles: [
          ['hq', 'factory', 'road', 'plain', 'plain', 'road', 'factory', 'hq'],
          ['city', 'plain', 'forest', 'plain', 'plain', 'forest', 'plain', 'city'],
          ['plain', 'road', 'road', 'road', 'road', 'road', 'road', 'plain'],
          ['plain', 'forest', 'plain', 'city', 'city', 'plain', 'forest', 'plain'],
          ['plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
        ],
      };
      let state = createTacticalState(
        {
          seed,
          fogOfWar: true,
          luckEnabled: true,
          map,
          properties: {
            p1_hq: {
              id: 'p1_hq',
              owner: 'p1',
              type: 'hq',
              position: { x: 0, y: 0 },
              capturePoints: 20,
            },
            p1_fac: {
              id: 'p1_fac',
              owner: 'p1',
              type: 'factory',
              position: { x: 1, y: 0 },
              capturePoints: 20,
            },
            p1_c: {
              id: 'p1_c',
              owner: 'p1',
              type: 'city',
              position: { x: 0, y: 1 },
              capturePoints: 20,
            },
            n_c1: {
              id: 'n_c1',
              owner: null,
              type: 'city',
              position: { x: 3, y: 3 },
              capturePoints: 20,
            },
            n_c2: {
              id: 'n_c2',
              owner: null,
              type: 'city',
              position: { x: 4, y: 3 },
              capturePoints: 20,
            },
            p2_hq: {
              id: 'p2_hq',
              owner: 'p2',
              type: 'hq',
              position: { x: 7, y: 0 },
              capturePoints: 20,
            },
            p2_fac: {
              id: 'p2_fac',
              owner: 'p2',
              type: 'factory',
              position: { x: 6, y: 0 },
              capturePoints: 20,
            },
            p2_c: {
              id: 'p2_c',
              owner: 'p2',
              type: 'city',
              position: { x: 7, y: 1 },
              capturePoints: 20,
            },
          },
          units: {
            p1_inf: makeUnit({
              id: 'p1_inf',
              type: 'infantry_squad',
              owner: 'p1',
              position: { x: 1, y: 2 },
            }),
            p1_tank: makeUnit({
              id: 'p1_tank',
              type: 'main_battle_tank',
              owner: 'p1',
              position: { x: 2, y: 2 },
            }),
            p2_inf: makeUnit({
              id: 'p2_inf',
              type: 'infantry_squad',
              owner: 'p2',
              position: { x: 6, y: 2 },
            }),
            p2_tank: makeUnit({
              id: 'p2_tank',
              type: 'main_battle_tank',
              owner: 'p2',
              position: { x: 5, y: 2 },
            }),
          },
          startingFunds: { p1: 4000, p2: 4000 },
        },
        GAME_CONFIG
      );

      const strategies: Record<PlayerId, AiStrategyId> = {
        p1: 'blitz',
        p2: 'fortress',
        p3: 'balanced',
        p4: 'balanced',
      };
      const memories: Record<PlayerId, AiMemorySnapshot> = {
        p1: createEmptyAiMemory('p1'),
        p2: createEmptyAiMemory('p2'),
        p3: createEmptyAiMemory('p3'),
        p4: createEmptyAiMemory('p4'),
      };
      const fsms = {
        p1: createAiFsmState(strategies.p1, 'tactical'),
        p2: createAiFsmState(strategies.p2, 'tactical'),
      };

      for (
        let steps = 0;
        steps < 140 && !state.winState.isGameOver && state.turn <= 4;
        steps += 1
      ) {
        const active = state.activePlayerId;
        if (active !== 'p1' && active !== 'p2') break;
        const view = projectFogOfWarView(state, GAME_CONFIG, active);
        const port: AiMemoryPort = {
          getMemory: () => memories[active],
          setMemory: (next) => {
            memories[active] = next;
          },
        };
        const result = stepAiFsm(fsms[active], view, GAME_CONFIG, AI_CONFIG, port);
        fsms[active] = result.nextFsm;
        if (!result.command) break;
        const applied = step(state, result.command, GAME_CONFIG);
        if (applied.ok) {
          state = applied.nextState;
        } else {
          const fallback =
            state.pendingAction !== null
              ? step(state, { type: 'WAIT_UNIT', unitId: state.pendingAction.unitId }, GAME_CONFIG)
              : step(state, { type: 'END_TURN' }, GAME_CONFIG);
          expect(fallback.ok).toBe(true);
          state = fallback.nextState;
        }
      }

      expect(state.turn).toBeGreaterThanOrEqual(2);
      return hashState(state);
    };

    const hashA = runArena(2026);
    const hashB = runArena(2026);
    expect(hashA).toBe(hashB);
    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
  });

  it('aborts a planned UNLOAD_UNIT follow-up to WAIT_UNIT only when the drop tile is visibly occupied', () => {
    const map: TacticalMap = {
      width: 5,
      height: 3,
      tiles: [
        ['plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain'],
      ],
    };
    const buildPendingState = (includeBlocker: boolean) => {
      const base = createTacticalState(
        {
          seed: 77,
          playerOrder: ['p1', 'p2'],
          fogOfWar: true,
          map,
          units: {
            p1_ifv: makeUnit({
              id: 'p1_ifv',
              type: 'ifv',
              owner: 'p1',
              position: { x: 1, y: 1 },
              loadedUnitIds: ['p1_cargo'],
            }),
            p1_cargo: makeUnit({
              id: 'p1_cargo',
              type: 'infantry_squad',
              owner: 'p1',
              position: { x: 1, y: 1 },
              isLoaded: true,
            }),
            ...(includeBlocker
              ? {
                  p2_blocker: makeUnit({
                    id: 'p2_blocker',
                    type: 'infantry_squad',
                    owner: 'p2',
                    position: { x: 2, y: 1 },
                  }),
                }
              : {}),
          },
        },
        GAME_CONFIG
      );
      const began = step(base, { type: 'BEGIN_TURN' }, GAME_CONFIG);
      expect(began.ok).toBe(true);
      const moved = step(
        began.nextState,
        { type: 'MOVE_UNIT', unitId: 'p1_ifv', path: [{ x: 1, y: 1 }] },
        GAME_CONFIG
      );
      expect(moved.ok).toBe(true);
      return moved.nextState;
    };

    const plannedUnload = {
      type: 'UNLOAD_UNIT' as const,
      transportId: 'p1_ifv',
      cargoUnitId: 'p1_cargo',
      destination: { x: 2, y: 1 },
    };
    const fsm: AiFsmState = {
      ...createAiFsmState('balanced', 'tactical'),
      phase: 'FOLLOW_UP',
      plannedFollowUp: plannedUnload,
    };

    const blockedOutcome = stepAiFsm(
      fsm,
      projectFogOfWarView(buildPendingState(true), GAME_CONFIG, 'p1'),
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(blockedOutcome.command).toEqual({ type: 'WAIT_UNIT', unitId: 'p1_ifv' });
    expect(blockedOutcome.nextFsm.commandsThisTurn).toBe(1);
    expect(blockedOutcome.nextFsm.actedUnitIds).toEqual(['p1_ifv']);
    expect(blockedOutcome.summary).toBe('AI resolving action');

    // Null plannedFollowUp falls back to WAIT_UNIT
    const nullFollowUpOutcome = stepAiFsm(
      { ...fsm, plannedFollowUp: null },
      projectFogOfWarView(buildPendingState(false), GAME_CONFIG, 'p1'),
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(nullFollowUpOutcome.command).toEqual({ type: 'WAIT_UNIT', unitId: 'p1_ifv' });

    // Adjacent off-target blockers (same x/different y, different x/same y) and loaded cargo do NOT block drop tile
    const offTargetState = (() => {
      const base = createTacticalState(
        {
          seed: 78,
          playerOrder: ['p1', 'p2'],
          fogOfWar: false,
          map,
          units: {
            p1_ifv: makeUnit({
              id: 'p1_ifv',
              type: 'ifv',
              owner: 'p1',
              position: { x: 1, y: 1 },
              loadedUnitIds: ['p1_cargo'],
            }),
            p1_cargo: makeUnit({
              id: 'p1_cargo',
              type: 'infantry_squad',
              owner: 'p1',
              position: { x: 2, y: 1 },
              isLoaded: true,
            }),
            p2_same_x: makeUnit({
              id: 'p2_same_x',
              type: 'infantry_squad',
              owner: 'p2',
              position: { x: 2, y: 0 },
            }),
            p2_same_y: makeUnit({
              id: 'p2_same_y',
              type: 'infantry_squad',
              owner: 'p2',
              position: { x: 0, y: 1 },
            }),
          },
        },
        GAME_CONFIG
      );
      const began = step(base, { type: 'BEGIN_TURN' }, GAME_CONFIG);
      expect(began.ok).toBe(true);
      const moved = step(
        began.nextState,
        { type: 'MOVE_UNIT', unitId: 'p1_ifv', path: [{ x: 1, y: 1 }] },
        GAME_CONFIG
      );
      expect(moved.ok).toBe(true);
      return moved.nextState;
    })();

    const clearOutcome = stepAiFsm(
      fsm,
      projectFogOfWarView(offTargetState, GAME_CONFIG, 'p1'),
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(clearOutcome.command).toEqual(plannedUnload);
  });

  it('transitions FSM phases, command counters, actedUnitIds, and summaries cleanly across lifecycle states', () => {
    const initialFsm = createAiFsmState('balanced', 'tactical');
    expect(initialFsm.phase).toBe('IDLE');
    expect(initialFsm.actedUnitIds).toEqual([]);
    expect(initialFsm.commandsThisTurn).toBe(0);

    const map: TacticalMap = {
      width: 6,
      height: 3,
      tiles: [
        ['factory', 'plain', 'plain', 'plain', 'plain', 'hq'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
      ],
    };
    const turnStartState = createTacticalState(
      {
        seed: 81,
        playerOrder: ['p1', 'p2'],
        fogOfWar: false,
        map,
        properties: {
          p1_fac: {
            id: 'p1_fac',
            owner: 'p1',
            type: 'factory',
            position: { x: 0, y: 0 },
            capturePoints: 20,
          },
          p2_hq: {
            id: 'p2_hq',
            owner: 'p2',
            type: 'hq',
            position: { x: 5, y: 0 },
            capturePoints: 20,
          },
        },
        units: {
          p1_inf: makeUnit({
            id: 'p1_inf',
            type: 'infantry_squad',
            owner: 'p1',
            position: { x: 1, y: 1 },
          }),
          p2_inf: makeUnit({
            id: 'p2_inf',
            type: 'infantry_squad',
            owner: 'p2',
            position: { x: 5, y: 1 },
          }),
        },
        startingFunds: { p1: 5000, p2: 0 },
      },
      GAME_CONFIG
    );

    // Non-active viewer -> IDLE
    const idleOutcome = stepAiFsm(
      initialFsm,
      projectFogOfWarView(turnStartState, GAME_CONFIG, 'p2'),
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p2'))
    );
    expect(idleOutcome.command).toBeNull();
    expect(idleOutcome.nextFsm.phase).toBe('IDLE');
    expect(idleOutcome.summary).toBe('AI idle');

    // TURN_START -> OBSERVE + BEGIN_TURN
    const startOutcome = stepAiFsm(
      { ...initialFsm, actedUnitIds: ['stale_unit'], commandsThisTurn: 5 },
      projectFogOfWarView(turnStartState, GAME_CONFIG, 'p1'),
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(startOutcome.command).toEqual({ type: 'BEGIN_TURN' });
    expect(startOutcome.nextFsm.phase).toBe('OBSERVE');
    expect(startOutcome.nextFsm.actedUnitIds).toEqual([]);
    expect(startOutcome.nextFsm.commandsThisTurn).toBe(0);
    expect(startOutcome.summary).toBe('AI starting turn');

    const orders = step(turnStartState, { type: 'BEGIN_TURN' }, GAME_CONFIG);
    expect(orders.ok).toBe(true);
    const ordersView = projectFogOfWarView(orders.nextState, GAME_CONFIG, 'p1');

    // From OBSERVE, IDLE, or FOLLOW_UP, FSM scans from start of phaseOrder -> advances infantry toward enemy HQ
    for (const startPhase of ['IDLE', 'OBSERVE', 'FOLLOW_UP'] as const) {
      const adv = stepAiFsm(
        { ...initialFsm, phase: startPhase, commandsThisTurn: 2 },
        ordersView,
        GAME_CONFIG,
        AI_CONFIG,
        createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
      );
      expect(adv.command?.type).toBe('MOVE_UNIT');
      expect(adv.nextFsm.phase).toBe('FOLLOW_UP');
      expect(adv.nextFsm.commandsThisTurn).toBe(3);
      expect(adv.nextFsm.actedUnitIds).toEqual([]);
    }

    // Starting directly at PRODUCTION skips ADVANCE and emits PRODUCE_UNIT
    const prod = stepAiFsm(
      { ...initialFsm, phase: 'PRODUCTION', commandsThisTurn: 2 },
      ordersView,
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(prod.command?.type).toBe('PRODUCE_UNIT');
    expect(prod.nextFsm.phase).toBe('PRODUCTION');
    expect(prod.nextFsm.commandsThisTurn).toBe(3);
    expect(prod.summary).toBe('AI deploying reinforcements');

    // Starting at END_TURN (or hitting maxCommandsPerTurn) emits END_TURN and resets to IDLE
    const endTurn = stepAiFsm(
      { ...initialFsm, phase: 'END_TURN', commandsThisTurn: 1 },
      ordersView,
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(endTurn.command).toEqual({ type: 'END_TURN' });
    expect(endTurn.nextFsm.phase).toBe('IDLE');
    expect(endTurn.summary).toBe('AI ending turn');

    const capped = stepAiFsm(
      { ...initialFsm, commandsThisTurn: AI_CONFIG.maxCommandsPerTurn },
      ordersView,
      GAME_CONFIG,
      AI_CONFIG,
      createReadOnlyMemoryPort(createEmptyAiMemory('p1'))
    );
    expect(capped.command).toEqual({ type: 'END_TURN' });
    expect(capped.nextFsm.phase).toBe('IDLE');
    expect(capped.summary).toBe('AI ending turn');
  });
});
