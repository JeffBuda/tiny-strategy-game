import { describe, expect, it } from 'vitest';
import {
  canLoadCargo,
  computePlayerScore,
  computeVisibilityMap,
  createTacticalState,
  findShortestPath,
  getEffectiveVision,
  getReachableTiles,
  isUnitVisibleToPlayer,
  loadDefaultConfig,
  projectFogOfWarView,
  step,
  validateMovePath,
  type Coordinates,
  type PlayerId,
  type TacticalGameConfig,
  type TacticalGameState,
  type TacticalMap,
  type TacticalProperty,
  type TacticalUnit,
} from './index';

const CONFIG = loadDefaultConfig();

function makePlainMap(width: number, height: number): TacticalMap {
  return {
    width,
    height,
    tiles: Array.from({ length: height }, () => Array.from({ length: width }, () => 'plain')),
  };
}

function makeUnit(
  id: string,
  owner: PlayerId,
  type: string,
  position: Coordinates,
  overrides: Partial<TacticalUnit> = {}
): TacticalUnit {
  const spec = CONFIG.units[type];
  if (!spec) throw new Error(`Unknown unit ${type}`);
  return {
    id,
    owner,
    type,
    hp: CONFIG.rules.hpMax,
    ammo: spec.maxAmmo,
    fuel: spec.maxFuel,
    position,
    hasActed: false,
    isLoaded: false,
    loadedUnitIds: [],
    isSubmerged: false,
    isStealthed: false,
    ...overrides,
  };
}

function begin(state: TacticalGameState, config: TacticalGameConfig = CONFIG): TacticalGameState {
  const res = step(state, { type: 'BEGIN_TURN' }, config);
  expect(res.ok).toBe(true);
  return res.nextState;
}

describe('Core tactics boundary & mutation-killer assertions', () => {
  it('enforces exact visibility boundaries (<= vs <, .some vs .every, non-FoW grid size, mountain domain, minVision)', () => {
    const map: TacticalMap = {
      width: 7,
      height: 3,
      tiles: [
        ['mountain', 'plain', 'plain', 'forest', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
      ],
    };

    const nonFow = createTacticalState({ seed: 1, fogOfWar: false, map }, CONFIG);
    const fullGrid = computeVisibilityMap(nonFow, CONFIG, 'p1');
    expect(fullGrid).toHaveLength(3);
    for (const row of fullGrid) {
      expect(row).toHaveLength(7);
      expect(row.every(Boolean)).toBe(true);
    }

    // Two p1 units: infantry at (0,0) on mountain (vision 2 + 3 = 5), tank at (0,2) (vision 1)
    // Enemy at (5,0) is dist === 5 from infantry (exact boundary!) and dist === 7 from tank
    // Enemy at (6,0) is dist === 6 from infantry (just outside!)
    const fowState = createTacticalState(
      {
        seed: 2,
        fogOfWar: true,
        map,
        properties: {
          p1_city: {
            id: 'p1_city',
            owner: 'p1',
            type: 'city',
            position: { x: 6, y: 2 },
            capturePoints: 20,
          },
        },
        units: {
          p1_inf: makeUnit('p1_inf', 'p1', 'infantry_squad', { x: 0, y: 0 }),
          p1_tank: makeUnit('p1_tank', 'p1', 'main_battle_tank', { x: 0, y: 2 }),
          p1_air: makeUnit('p1_air', 'p1', 'utility_copter', { x: 0, y: 1 }),
          p2_edge: makeUnit('p2_edge', 'p2', 'infantry_squad', { x: 5, y: 0 }),
          p2_far: makeUnit('p2_far', 'p2', 'infantry_squad', { x: 6, y: 0 }),
          p2_forest: makeUnit('p2_forest', 'p2', 'infantry_squad', { x: 3, y: 0 }),
          p2_on_p1_city: makeUnit('p2_on_p1_city', 'p2', 'infantry_squad', { x: 6, y: 2 }),
          p2_loaded: makeUnit(
            'p2_loaded',
            'p2',
            'infantry_squad',
            { x: 0, y: 0 },
            { isLoaded: true }
          ),
        },
      },
      CONFIG
    );

    const inf = fowState.units.p1_inf;
    const air = fowState.units.p1_air;
    expect(inf).toBeDefined();
    expect(air).toBeDefined();
    if (!inf || !air) return;

    // Ground unit on mountain gets +3 vision; air unit on mountain gets 0 mountain bonus
    expect(getEffectiveVision(fowState, CONFIG, inf)).toBe(5);
    expect(getEffectiveVision(fowState, CONFIG, { ...air, position: { x: 0, y: 0 } })).toBe(
      CONFIG.units.utility_copter?.vision
    );
    // Exact boundary: dist === 5 visible, dist === 6 hidden; forest at dist 3 hidden without adjacency
    expect(isUnitVisibleToPlayer(fowState, CONFIG, 'p2_edge', 'p1')).toBe(true);
    expect(isUnitVisibleToPlayer(fowState, CONFIG, 'p2_far', 'p1')).toBe(false);
    expect(isUnitVisibleToPlayer(fowState, CONFIG, 'p2_forest', 'p1')).toBe(false);
    // Own property reveals enemy standing on it even beyond unit vision
    expect(isUnitVisibleToPlayer(fowState, CONFIG, 'p2_on_p1_city', 'p1')).toBe(true);
    // Loaded unit is never visible on-map; unknown unit returns false
    expect(isUnitVisibleToPlayer(fowState, CONFIG, 'p2_loaded', 'p1')).toBe(false);
    expect(isUnitVisibleToPlayer(fowState, CONFIG, 'ghost', 'p1')).toBe(false);

    // Project view omits hidden enemy units but retains own units and visible enemies
    const view = projectFogOfWarView(fowState, CONFIG, 'p1');
    expect(view.visibleUnits.p2_edge).toBeDefined();
    expect(view.visibleUnits.p2_far).toBeUndefined();
    expect(view.visibleUnits.p2_forest).toBeUndefined();
    expect(view.visibilityMap[0]?.[5]).toBe(true);
    expect(view.visibilityMap[0]?.[6]).toBe(false);
    expect(view.visibilityMap[2]?.[6]).toBe(true);
  });

  it('enforces exact capture boundaries, 3-player HQ conquest transfer/neutralization, and propertyWinTarget', () => {
    const map: TacticalMap = {
      width: 5,
      height: 2,
      tiles: [
        ['hq', 'city', 'hq', 'city', 'hq'],
        ['plain', 'plain', 'silo', 'plain', 'plain'],
      ],
    };

    const baseProps: Record<string, TacticalProperty> = {
      p1_hq: { id: 'p1_hq', owner: 'p1', type: 'hq', position: { x: 0, y: 0 }, capturePoints: 20 },
      p2_c: { id: 'p2_c', owner: 'p2', type: 'city', position: { x: 1, y: 0 }, capturePoints: 10 },
      p2_hq: { id: 'p2_hq', owner: 'p2', type: 'hq', position: { x: 2, y: 0 }, capturePoints: 10 },
      p3_c: { id: 'p3_c', owner: 'p3', type: 'city', position: { x: 3, y: 0 }, capturePoints: 10 },
      p3_hq: { id: 'p3_hq', owner: 'p3', type: 'hq', position: { x: 4, y: 0 }, capturePoints: 20 },
      n_silo: {
        id: 'n_silo',
        owner: null,
        type: 'silo',
        position: { x: 2, y: 1 },
        capturePoints: 20,
        siloSpent: false,
      },
    };

    // 1. Exact boundary: 90 HP (power 9) on 10 capturePoints -> 1 point remaining (not captured yet)
    const partialState = begin(
      createTacticalState(
        {
          seed: 10,
          playerOrder: ['p1', 'p2', 'p3'],
          map,
          properties: baseProps,
          units: {
            p1_inf: makeUnit('p1_inf', 'p1', 'infantry_squad', { x: 1, y: 0 }, { hp: 90 }),
            p1_tank: makeUnit('p1_tank', 'p1', 'main_battle_tank', { x: 0, y: 1 }),
            p2_inf: makeUnit('p2_inf', 'p2', 'infantry_squad', { x: 2, y: 0 }),
            p3_inf: makeUnit('p3_inf', 'p3', 'infantry_squad', { x: 4, y: 0 }),
          },
        },
        CONFIG
      )
    );

    const partialCap = step(
      partialState,
      { type: 'CAPTURE_PROPERTY', unitId: 'p1_inf', propertyId: 'p2_c' },
      CONFIG
    );
    expect(partialCap.ok).toBe(true);
    expect(partialCap.nextState.properties.p2_c?.owner).toBe('p2');
    expect(partialCap.nextState.properties.p2_c?.capturePoints).toBe(1);
    expect(partialCap.events.some((e) => e.type === 'CAPTURE_ADVANCED')).toBe(true);

    // Non-capturable silo, wrong tile, non-capturer tank, already owned property all rejected
    expect(
      step(
        partialState,
        { type: 'CAPTURE_PROPERTY', unitId: 'p1_tank', propertyId: 'p2_c' },
        CONFIG
      ).ok
    ).toBe(false);
    expect(
      step(
        partialState,
        { type: 'CAPTURE_PROPERTY', unitId: 'p1_inf', propertyId: 'n_silo' },
        CONFIG
      ).ok
    ).toBe(false);
    expect(
      step(
        partialState,
        { type: 'CAPTURE_PROPERTY', unitId: 'p1_inf', propertyId: 'p1_hq' },
        CONFIG
      ).ok
    ).toBe(false);

    // 2. 3-player HQ capture with neutral property transfer rule: p2 eliminated, p3 still alive -> NOT game over
    const neutralConfig: TacticalGameConfig = {
      ...CONFIG,
      rules: { ...CONFIG.rules, hqCapturePropertyTransfer: 'neutral' },
    };
    const threePlayerHqState = begin(
      createTacticalState(
        {
          seed: 11,
          playerOrder: ['p1', 'p2', 'p3'],
          map,
          properties: baseProps,
          units: {
            p1_inf: makeUnit('p1_inf', 'p1', 'infantry_squad', { x: 2, y: 0 }, { hp: 100 }),
            p2_inf: makeUnit('p2_inf', 'p2', 'infantry_squad', { x: 1, y: 1 }),
            p3_inf: makeUnit('p3_inf', 'p3', 'infantry_squad', { x: 4, y: 0 }),
          },
        },
        neutralConfig
      ),
      neutralConfig
    );
    const hqCap = step(
      threePlayerHqState,
      { type: 'CAPTURE_PROPERTY', unitId: 'p1_inf', propertyId: 'p2_hq' },
      neutralConfig
    );
    expect(hqCap.ok).toBe(true);
    expect(hqCap.nextState.winState.isGameOver).toBe(false);
    expect(hqCap.nextState.eliminatedPlayers).toEqual(['p2']);
    expect(hqCap.nextState.properties.p2_hq?.owner).toBe('p1');
    expect(hqCap.nextState.properties.p2_hq?.type).toBe('city');
    expect(hqCap.nextState.map.tiles[0]?.[2]).toBe('city');
    expect(hqCap.nextState.properties.p2_c?.owner).toBeNull();
    expect(hqCap.nextState.units.p2_inf).toBeUndefined();

    // 3. 3-player HQ capture triggering propertyWinTarget exact equality -> immediate property_target victory
    const targetState = begin(
      createTacticalState(
        {
          seed: 12,
          playerOrder: ['p1', 'p2', 'p3'],
          propertyWinTarget: 3,
          map,
          properties: baseProps,
          units: {
            p1_inf: makeUnit('p1_inf', 'p1', 'infantry_squad', { x: 2, y: 0 }, { hp: 100 }),
            p2_inf: makeUnit('p2_inf', 'p2', 'infantry_squad', { x: 1, y: 1 }),
            p3_inf: makeUnit('p3_inf', 'p3', 'infantry_squad', { x: 4, y: 0 }),
          },
        },
        CONFIG
      )
    );
    const targetWin = step(
      targetState,
      { type: 'CAPTURE_PROPERTY', unitId: 'p1_inf', propertyId: 'p2_hq' },
      CONFIG
    );
    expect(targetWin.ok).toBe(true);
    expect(targetWin.nextState.winState).toEqual({ isGameOver: true, winner: 'p1' });
    expect(
      targetWin.events.some(
        (e) => e.type === 'VICTORY_DECLARED' && e.payload.reason === 'property_target'
      )
    ).toBe(true);
  });

  it('enforces exact victory boundaries (zero_units_and_production funds threshold, score formula, turn-limit tie draw)', () => {
    const map: TacticalMap = {
      width: 4,
      height: 2,
      tiles: [
        ['hq', 'factory', 'plain', 'hq'],
        ['plain', 'plain', 'plain', 'plain'],
      ],
    };

    const prodRuleConfig: TacticalGameConfig = {
      ...CONFIG,
      rules: { ...CONFIG.rules, eliminationRule: 'zero_units_and_production' },
    };
    const infCost = CONFIG.units.infantry_squad?.cost ?? 1000;

    // Case A: p2 loses last unit (0-fuel air crash on BEGIN_TURN) with empty factory and funds === infCost -> SURVIVES
    const surviveState = createTacticalState(
      {
        seed: 20,
        playerOrder: ['p1', 'p2'],
        map,
        properties: {
          p1_hq: {
            id: 'p1_hq',
            owner: 'p1',
            type: 'hq',
            position: { x: 0, y: 0 },
            capturePoints: 20,
          },
          p2_fac: {
            id: 'p2_fac',
            owner: 'p2',
            type: 'factory',
            position: { x: 1, y: 0 },
            capturePoints: 20,
          },
          p2_hq: {
            id: 'p2_hq',
            owner: 'p2',
            type: 'hq',
            position: { x: 3, y: 0 },
            capturePoints: 20,
          },
        },
        units: {
          p1_inf: makeUnit('p1_inf', 'p1', 'infantry_squad', { x: 0, y: 1 }),
          p2_air: makeUnit('p2_air', 'p2', 'utility_copter', { x: 2, y: 1 }, { fuel: 0 }),
        },
        startingFunds: { p1: 0, p2: 0 },
      },
      prodRuleConfig
    );
    // Advance to p2 turn: p2 gains 2000 income (hq + fac) >= infCost, copter crashes -> p2 NOT eliminated!
    const afterP1End = step(
      begin(surviveState, prodRuleConfig),
      { type: 'END_TURN' },
      prodRuleConfig
    );
    const p2Start = step(afterP1End.nextState, { type: 'BEGIN_TURN' }, prodRuleConfig);
    expect(p2Start.ok).toBe(true);
    expect(p2Start.nextState.units.p2_air).toBeUndefined();
    expect(p2Start.nextState.winState.isGameOver).toBe(false);
    expect(p2Start.nextState.eliminatedPlayers).toEqual([]);

    // Case B: p2 has NO production facility -> eliminated immediately when last unit crashes
    const elimState = createTacticalState(
      {
        seed: 21,
        playerOrder: ['p1', 'p2'],
        map,
        properties: {
          p1_hq: {
            id: 'p1_hq',
            owner: 'p1',
            type: 'hq',
            position: { x: 0, y: 0 },
            capturePoints: 20,
          },
          p2_hq: {
            id: 'p2_hq',
            owner: 'p2',
            type: 'hq',
            position: { x: 3, y: 0 },
            capturePoints: 20,
          },
        },
        units: {
          p1_inf: makeUnit('p1_inf', 'p1', 'infantry_squad', { x: 0, y: 1 }),
          p2_air: makeUnit('p2_air', 'p2', 'utility_copter', { x: 2, y: 1 }, { fuel: 0 }),
        },
        startingFunds: { p1: 0, p2: infCost - 1 },
      },
      prodRuleConfig
    );
    const elimEnd = step(begin(elimState, prodRuleConfig), { type: 'END_TURN' }, prodRuleConfig);
    const p2ElimStart = step(elimEnd.nextState, { type: 'BEGIN_TURN' }, prodRuleConfig);
    expect(p2ElimStart.nextState.winState).toEqual({ isGameOver: true, winner: 'p1' });
    expect(p2ElimStart.nextState.eliminatedPlayers).toEqual(['p2']);

    // Case C: Exact computePlayerScore formula & turn-limit exact tie -> winner === null (draw)
    const tieState = createTacticalState(
      {
        seed: 22,
        playerOrder: ['p1', 'p2'],
        maxTurns: 1,
        map: makePlainMap(4, 2),
        units: {
          p1_inf: makeUnit('p1_inf', 'p1', 'infantry_squad', { x: 0, y: 0 }, { hp: 50 }),
          p2_inf: makeUnit('p2_inf', 'p2', 'infantry_squad', { x: 3, y: 0 }, { hp: 50 }),
        },
        startingFunds: { p1: 500, p2: 500 },
      },
      CONFIG
    );
    expect(computePlayerScore(tieState, 'p1', CONFIG)).toBe(500 + Math.floor((infCost * 5) / 10));
    const s1 = step(begin(tieState), { type: 'END_TURN' }, CONFIG).nextState;
    const s2 = step(begin(s1), { type: 'END_TURN' }, CONFIG);
    expect(s2.ok).toBe(true);
    expect(s2.nextState.winState).toEqual({ isGameOver: true, winner: null });
  });

  it('enforces exact transport nesting depth, capacity, and join boundaries', () => {
    const map: TacticalMap = {
      width: 5,
      height: 2,
      tiles: [
        ['sea', 'shoal', 'plain', 'plain', 'plain'],
        ['sea', 'shoal', 'plain', 'plain', 'plain'],
      ],
    };

    const shallowConfig: TacticalGameConfig = {
      ...CONFIG,
      rules: { ...CONFIG.rules, maxCarryNestingDepth: 1 },
    };

    // Depth 1 allowed (IFV carrying Infantry), Depth 2 rejected (Lander carrying loaded IFV when maxCarryNestingDepth=1)
    const nestState = begin(
      createTacticalState(
        {
          seed: 30,
          map,
          units: {
            lander: makeUnit('lander', 'p1', 'amphibious_lander', { x: 1, y: 0 }),
            ifv: makeUnit('ifv', 'p1', 'ifv', { x: 2, y: 0 }, { loadedUnitIds: ['inf'] }),
            inf: makeUnit('inf', 'p1', 'infantry_squad', { x: 2, y: 0 }, { isLoaded: true }),
            p2_inf: makeUnit('p2_inf', 'p2', 'infantry_squad', { x: 4, y: 0 }),
          },
        },
        shallowConfig
      ),
      shallowConfig
    );

    expect(canLoadCargo(nestState, 'lander', 'ifv', shallowConfig).ok).toBe(false);
    expect(canLoadCargo(nestState, 'lander', 'ifv', CONFIG).ok).toBe(true);

    // Join boundary: target at full HP (100) rejected; target at 90 HP accepted with exact excess refund
    const joinState = begin(
      createTacticalState(
        {
          seed: 31,
          map,
          startingFunds: { p1: 0, p2: 0 },
          units: {
            inf_a: makeUnit('inf_a', 'p1', 'infantry_squad', { x: 2, y: 0 }, { hp: 60 }),
            inf_full: makeUnit('inf_full', 'p1', 'infantry_squad', { x: 3, y: 0 }, { hp: 100 }),
            inf_90: makeUnit('inf_90', 'p1', 'infantry_squad', { x: 2, y: 1 }, { hp: 90 }),
            p2_inf: makeUnit('p2_inf', 'p2', 'infantry_squad', { x: 4, y: 0 }),
          },
        },
        CONFIG
      )
    );

    expect(
      step(
        joinState,
        {
          type: 'JOIN_UNITS',
          sourceUnitId: 'inf_a',
          targetUnitId: 'inf_full',
          path: [
            { x: 2, y: 0 },
            { x: 3, y: 0 },
          ],
        },
        CONFIG
      ).ok
    ).toBe(false);

    const joined = step(
      joinState,
      {
        type: 'JOIN_UNITS',
        sourceUnitId: 'inf_a',
        targetUnitId: 'inf_90',
        path: [
          { x: 2, y: 0 },
          { x: 2, y: 1 },
        ],
      },
      CONFIG
    );
    expect(joined.ok).toBe(true);
    expect(joined.nextState.units.inf_90?.hp).toBe(100);
    expect(joined.nextState.units.inf_a).toBeUndefined();
    // Excess 50 HP = 50% of infantry cost refunded
    expect(joined.nextState.funds.p1).toBe(
      Math.floor(((CONFIG.units.infantry_squad?.cost ?? 1000) * 50) / 100)
    );
  });

  it('enforces validateMovePath, getReachableTiles, and findShortestPath rejection reasons and fuel/bounds edges', () => {
    const map: TacticalMap = {
      width: 5,
      height: 3,
      tiles: [
        ['plain', 'plain', 'sea', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain'],
      ],
    };
    const state = begin(
      createTacticalState(
        {
          seed: 91,
          fogOfWar: true,
          map,
          units: {
            p1_tank: makeUnit('p1_tank', 'p1', 'main_battle_tank', { x: 0, y: 0 }, { fuel: 1 }),
            p1_dry: makeUnit('p1_dry', 'p1', 'main_battle_tank', { x: 0, y: 2 }, { fuel: 0 }),
            p1_loaded: makeUnit(
              'p1_loaded',
              'p1',
              'infantry_squad',
              { x: 0, y: 1 },
              { isLoaded: true }
            ),
            p1_ally: makeUnit('p1_ally', 'p1', 'infantry_squad', { x: 1, y: 1 }),
            p2_enemy: makeUnit('p2_enemy', 'p2', 'infantry_squad', { x: 4, y: 2 }),
          },
        },
        CONFIG
      )
    );

    // Missing / loaded / 0-fuel units cannot reach tiles or validate paths
    expect(getReachableTiles(state, CONFIG, 'missing')).toEqual([]);
    expect(getReachableTiles(state, CONFIG, 'p1_loaded')).toEqual([]);
    expect(getReachableTiles(state, CONFIG, 'p1_dry')).toEqual([
      { coord: { x: 0, y: 2 }, moveCost: 0, fuelCost: 0, steps: 0 },
    ]);
    expect(findShortestPath(state, CONFIG, 'p1_loaded', { x: 1, y: 1 })).toBeNull();
    expect(findShortestPath(state, CONFIG, 'p1_tank', { x: -1, y: 0 })).toBeNull();

    // Exact 1-fuel boundary: moving 1 tile (fuelCost=1) succeeds, moving 2 tiles (fuelCost=2 > 1) rejects
    const exactFuel = validateMovePath(state, CONFIG, 'p1_tank', [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ]);
    expect(exactFuel.ok).toBe(true);
    if (exactFuel.ok) {
      expect(exactFuel.fuelSpent).toBe(1);
      expect(exactFuel.traversedPath).toEqual([
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ]);
    }

    const overFuel = validateMovePath(
      state,
      CONFIG,
      'p1_tank',
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
      ],
      { allowOccupiedEnd: true }
    );
    expect(overFuel.ok).toBe(false);
    if (!overFuel.ok) expect(overFuel.reason).toContain('fuel');

    // Stay-in-place path preserves traversedPath = [unit.position]
    const stay = validateMovePath(state, CONFIG, 'p1_tank', [{ x: 0, y: 0 }]);
    expect(stay.ok).toBe(true);
    if (stay.ok) {
      expect(stay.traversedPath).toEqual([{ x: 0, y: 0 }]);
      expect(stay.moveCost).toBe(0);
      expect(stay.fuelSpent).toBe(0);
    }

    // Specific rejection messages across invalid move paths
    const rejectCases: readonly {
      readonly unitId: string;
      readonly path: readonly Coordinates[];
      readonly expectedReason: string;
    }[] = [
      { unitId: 'missing', path: [{ x: 0, y: 0 }], expectedReason: 'does not exist' },
      { unitId: 'p1_loaded', path: [{ x: 0, y: 1 }], expectedReason: 'loaded' },
      { unitId: 'p1_tank', path: [], expectedReason: 'empty' },
      { unitId: 'p1_tank', path: [{ x: 1, y: 0 }], expectedReason: 'start at unit' },
      {
        unitId: 'p1_dry',
        path: [
          { x: 0, y: 2 },
          { x: 1, y: 2 },
        ],
        expectedReason: '0 fuel',
      },
      {
        unitId: 'p1_tank',
        path: [
          { x: 0, y: 0 },
          { x: -1, y: 0 },
        ],
        expectedReason: 'out of bounds',
      },
      {
        unitId: 'p1_tank',
        path: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        expectedReason: 'orthogonally adjacent',
      },
      {
        unitId: 'p1_tank',
        path: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 2, y: 0 },
        ],
        expectedReason: 'impassable',
      },
      {
        unitId: 'p1_tank',
        path: [
          { x: 0, y: 0 },
          { x: 0, y: 1 },
          { x: 1, y: 1 },
        ],
        expectedReason: 'fuel',
      },
    ];
    for (const tc of rejectCases) {
      const res = validateMovePath(state, CONFIG, tc.unitId, tc.path);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toContain(tc.expectedReason);
    }

    // Friendly occupied end rejected when allowOccupiedEnd is false
    const friendlyEnd = validateMovePath(
      {
        ...state,
        units: {
          ...state.units,
          p1_tank: makeUnit('p1_tank', 'p1', 'main_battle_tank', { x: 0, y: 0 }, { fuel: 10 }),
        },
      },
      CONFIG,
      'p1_tank',
      [
        { x: 0, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
      ]
    );
    expect(friendlyEnd.ok).toBe(false);
    if (!friendlyEnd.ok) expect(friendlyEnd.reason).toContain('occupied friendly');
  });
});
