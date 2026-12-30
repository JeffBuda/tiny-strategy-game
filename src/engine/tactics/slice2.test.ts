import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { deepFreeze } from '@/test/deepFreeze';
import {
  computeVisibilityMap,
  createTacticalState,
  findShortestPath,
  getEffectiveMoveCost,
  getEffectiveVision,
  getReachableTiles,
  hashState,
  isUnitVisibleToPlayer,
  loadDefaultConfig,
  replay,
  step,
  validateGameConfig,
  validateMovePath,
  type TacticalCommand,
  type TacticalGameConfig,
  type TacticalGameState,
  type TacticalMap,
  type TacticalUnit,
} from './index';

const CONFIG = loadDefaultConfig();

const MIXED_MAP: TacticalMap = {
  width: 8,
  height: 6,
  tiles: [
    ['hq', 'road', 'road', 'plain', 'mountain', 'forest', 'sea', 'sea'],
    ['airport', 'plain', 'plain', 'river', 'plain', 'plain', 'shoal', 'sea'],
    ['factory', 'plain', 'forest', 'bridge', 'plain', 'city', 'sea', 'reef'],
    ['plain', 'road', 'road', 'road', 'road', 'plain', 'sea', 'sea'],
    ['plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'shoal', 'sea'],
    ['port', 'sea', 'sea', 'sea', 'sea', 'sea', 'sea', 'hq'],
  ],
};

function makeUnit(
  overrides: Partial<TacticalUnit> & { readonly id: string; readonly type: string }
): TacticalUnit {
  const spec = CONFIG.units[overrides.type];
  return {
    owner: 'p1',
    hp: CONFIG.rules.hpMax,
    ammo: spec?.maxAmmo ?? 0,
    fuel: spec?.maxFuel ?? 50,
    position: { x: 1, y: 1 },
    hasActed: false,
    isLoaded: false,
    loadedUnitIds: [],
    isSubmerged: false,
    isStealthed: false,
    ...overrides,
  };
}

function startOrdersState(
  units: Readonly<Record<string, TacticalUnit | undefined>>,
  opts: {
    readonly fogOfWar?: boolean;
    readonly weather?: string;
    readonly config?: TacticalGameConfig;
    readonly map?: TacticalMap;
  } = {}
): TacticalGameState {
  const cfg = opts.config ?? CONFIG;
  const init = createTacticalState(
    {
      seed: 2026,
      fogOfWar: opts.fogOfWar ?? false,
      weather: opts.weather ?? 'clear',
      map: opts.map ?? MIXED_MAP,
      units,
      properties: {
        'p1-hq': {
          id: 'p1-hq',
          owner: 'p1',
          type: 'hq',
          position: { x: 0, y: 0 },
          capturePoints: 20,
        },
        'p2-hq': {
          id: 'p2-hq',
          owner: 'p2',
          type: 'hq',
          position: { x: 7, y: 5 },
          capturePoints: 20,
        },
      },
      startingFunds: { p1: 5000, p2: 5000 },
    },
    cfg
  );
  const res = step(deepFreeze(init), { type: 'BEGIN_TURN' }, cfg);
  if (!res.ok) throw new Error(res.reason);
  return res.nextState;
}

function assertUniqueOnMapCoords(state: TacticalGameState): void {
  const seen = new Set<string>();
  for (const u of Object.values(state.units)) {
    if (!u || u.isLoaded) continue;
    const key = `${u.position.x},${u.position.y}`;
    expect(seen.has(key)).toBe(false);
    seen.add(key);
    expect(u.position.x).toBeGreaterThanOrEqual(0);
    expect(u.position.x).toBeLessThan(state.map.width);
    expect(u.position.y).toBeGreaterThanOrEqual(0);
    expect(u.position.y).toBeLessThan(state.map.height);
  }
}

describe('Slice 2: Terrain costs, weather modifiers & canonical pathfinding', () => {
  it('evaluates data-driven terrain costs across foot, mech, tires, treads, air, sea, and weather', () => {
    expect(getEffectiveMoveCost(CONFIG, 'infantry_squad', 'mountain', 'clear')).toBe(2);
    expect(getEffectiveMoveCost(CONFIG, 'infantry_squad', 'road', 'clear')).toBe(1);
    expect(getEffectiveMoveCost(CONFIG, 'anti_armor_squad', 'mountain', 'clear')).toBe(1);
    expect(getEffectiveMoveCost(CONFIG, 'main_battle_tank', 'mountain', 'clear')).toBeNull();
    expect(getEffectiveMoveCost(CONFIG, 'scout_car', 'river', 'clear')).toBeNull();
    expect(getEffectiveMoveCost(CONFIG, 'attack_jet', 'mountain', 'clear')).toBe(1);
    expect(getEffectiveMoveCost(CONFIG, 'guided_destroyer', 'plain', 'clear')).toBeNull();
    expect(getEffectiveMoveCost(CONFIG, 'amphibious_lander', 'shoal', 'clear')).toBe(1);

    // Rain mud slows tires & treads on plain/forest
    expect(getEffectiveMoveCost(CONFIG, 'scout_car', 'plain', 'rain')).toBe(3);
    expect(getEffectiveMoveCost(CONFIG, 'main_battle_tank', 'plain', 'rain')).toBe(2);
    expect(getEffectiveMoveCost(CONFIG, 'main_battle_tank', 'forest', 'rain')).toBe(3);

    // Snow doubles non-road movement costs while roads stay 1
    expect(getEffectiveMoveCost(CONFIG, 'infantry_squad', 'plain', 'snow')).toBe(2);
    expect(getEffectiveMoveCost(CONFIG, 'infantry_squad', 'road', 'snow')).toBe(1);
    expect(getEffectiveMoveCost(CONFIG, 'air_superiority_fighter', 'plain', 'snow')).toBe(2);
    expect(getEffectiveMoveCost(CONFIG, 'unknown_unit', 'plain', 'clear')).toBeNull();
  });

  it('validates SET_WEATHER, doubles air upkeep burn in snow, and rejects unknown weather configs', () => {
    const jet = makeUnit({ id: 'jet-1', type: 'attack_jet', position: { x: 1, y: 1 }, fuel: 20 });
    const state = startOrdersState({ 'jet-1': jet });
    // Clear daily burn was 5 -> 15 fuel left
    expect(state.units['jet-1']?.fuel).toBe(15);

    const badWeather = step(
      deepFreeze(state),
      { type: 'SET_WEATHER', weather: 'blizzard' },
      CONFIG
    );
    expect(badWeather.ok).toBe(false);
    expect(badWeather.nextState).toBe(state);

    const toSnow = step(deepFreeze(state), { type: 'SET_WEATHER', weather: 'snow' }, CONFIG);
    expect(toSnow.ok).toBe(true);
    if (!toSnow.ok) return;
    expect(toSnow.nextState.weather).toBe('snow');

    // Cycle back to p1 TURN_START under snow -> 5 * 2 = 10 fuel burned (15 -> 5)
    const e1 = step(toSnow.nextState, { type: 'END_TURN' }, CONFIG);
    const b2 = step(e1.nextState, { type: 'BEGIN_TURN' }, CONFIG);
    const e2 = step(b2.nextState, { type: 'END_TURN' }, CONFIG);
    const b3 = step(e2.nextState, { type: 'BEGIN_TURN' }, CONFIG);
    expect(b3.ok).toBe(true);
    expect(b3.nextState.units['jet-1']?.fuel).toBe(5);

    // Config loader rejects bad weather inputs & unknown terrain references
    const badCfg = validateGameConfig({
      rules: CONFIG.rules,
      units: { units: Object.values(CONFIG.units) },
      terrain: { terrain: CONFIG.terrain },
      damageMatrix: { damageMatrix: CONFIG.damageMatrix },
      factions: { factions: CONFIG.factions },
      weather: { defaultWeather: 'missing', weather: { clear: { fuelBurnMultiplier: 0 } } },
    });
    expect(badCfg.ok).toBe(false);
  });

  it('caps reachability by fuel, blocks 0-fuel units, and supports perTile fuelCostMode', () => {
    const inf = makeUnit({
      id: 'inf-1',
      type: 'infantry_squad',
      position: { x: 1, y: 0 },
      fuel: 2,
    });
    const zeroFuel = makeUnit({
      id: 'tank-0',
      type: 'main_battle_tank',
      position: { x: 1, y: 3 },
      fuel: 0,
    });
    const state = startOrdersState({ 'inf-1': inf, 'tank-0': zeroFuel });

    const reachInf = getReachableTiles(state, CONFIG, 'inf-1');
    expect(reachInf.every((t) => t.fuelCost <= 2)).toBe(true);
    expect(getReachableTiles(state, CONFIG, 'tank-0')).toHaveLength(1);

    const failMove = step(
      deepFreeze(state),
      {
        type: 'MOVE_UNIT',
        unitId: 'tank-0',
        path: [
          { x: 1, y: 3 },
          { x: 2, y: 3 },
        ],
      },
      CONFIG
    );
    expect(failMove.ok).toBe(false);
    expect(failMove.nextState).toBe(state);

    // Custom perTile fuel mode: tank entering forest burns 1 fuel instead of 2
    const perTileRes = validateGameConfig({
      rules: { ...CONFIG.rules, fuelCostMode: 'perTile' },
      units: { units: Object.values(CONFIG.units) },
      terrain: { terrain: CONFIG.terrain },
      damageMatrix: { damageMatrix: CONFIG.damageMatrix },
      factions: { factions: CONFIG.factions },
    });
    expect(perTileRes.ok).toBe(true);
    if (!perTileRes.ok) return;
    const forestTank = makeUnit({
      id: 'tank-f',
      type: 'main_battle_tank',
      position: { x: 1, y: 2 },
      fuel: 10,
    });
    const ptState = startOrdersState({ 'tank-f': forestTank }, { config: perTileRes.config });
    const moved = step(
      ptState,
      {
        type: 'MOVE_UNIT',
        unitId: 'tank-f',
        path: [
          { x: 1, y: 2 },
          { x: 2, y: 2 },
        ],
      },
      perTileRes.config
    );
    expect(moved.ok).toBe(true);
    expect(moved.nextState.units['tank-f']?.fuel).toBe(9);
  });

  it('produces canonical deterministic shortest paths and lets air units fly over enemy land & sea units', () => {
    const tank = makeUnit({ id: 't1', type: 'main_battle_tank', position: { x: 1, y: 1 } });
    const allyInf = makeUnit({ id: 'a1', type: 'infantry_squad', position: { x: 2, y: 1 } });
    const enemyTank = makeUnit({
      id: 'e1',
      type: 'main_battle_tank',
      owner: 'p2',
      position: { x: 2, y: 3 },
    });
    const enemyShip = makeUnit({
      id: 'e2',
      type: 'guided_destroyer',
      owner: 'p2',
      position: { x: 6, y: 2 },
    });
    const enemyJet = makeUnit({
      id: 'e3',
      type: 'air_superiority_fighter',
      owner: 'p2',
      position: { x: 4, y: 1 },
    });
    const myJet = makeUnit({ id: 'j1', type: 'air_superiority_fighter', position: { x: 1, y: 3 } });

    const state = startOrdersState({
      t1: tank,
      a1: allyInf,
      e1: enemyTank,
      e2: enemyShip,
      e3: enemyJet,
      j1: myJet,
    });

    // Tank passes through friendly allyInf at (2,1) to reach (2,2) -> cannot end on (2,1)
    expect(findShortestPath(state, CONFIG, 't1', { x: 2, y: 1 })).toBeNull();
    const tankPath = findShortestPath(state, CONFIG, 't1', { x: 2, y: 2 });
    expect(tankPath).not.toBeNull();

    // Air unit flies directly over enemy ground unit at (2,3) to reach (3,3)
    const airOverLand = validateMovePath(state, CONFIG, 'j1', [
      { x: 1, y: 3 },
      { x: 2, y: 3 },
      { x: 3, y: 3 },
    ]);
    expect(airOverLand.ok).toBe(true);

    // Air unit cannot end on enemy ground unit tile (2,3)
    const airLandOnEnemy = validateMovePath(state, CONFIG, 'j1', [
      { x: 1, y: 3 },
      { x: 2, y: 3 },
    ]);
    expect(airLandOnEnemy.ok).toBe(false);

    // Air unit flies over enemy sea unit at (6,2) to reach (7,2)
    const airOverSea = validateMovePath(state, CONFIG, 'j1', [
      { x: 1, y: 3 },
      { x: 2, y: 3 },
      { x: 3, y: 3 },
      { x: 4, y: 3 },
      { x: 5, y: 3 },
      { x: 6, y: 3 },
      { x: 6, y: 2 },
      { x: 7, y: 2 },
    ]);
    expect(airOverSea.ok).toBe(true);

    // Enemy air unit at (4,1) DOES block friendly air unit passing through (4,1)
    const blockedByEnemyAir = validateMovePath(state, CONFIG, 'j1', [
      { x: 1, y: 3 },
      { x: 2, y: 3 },
      { x: 3, y: 3 },
      { x: 3, y: 2 },
      { x: 3, y: 1 },
      { x: 4, y: 1 },
      { x: 5, y: 1 },
    ]);
    expect(blockedByEnemyAir.ok).toBe(false);

    // Ground unit cannot pass through enemy ground unit at (2,3)
    const groundBlocked = validateMovePath(state, CONFIG, 't1', [
      { x: 1, y: 1 },
      { x: 1, y: 2 },
      { x: 1, y: 3 },
      { x: 2, y: 3 },
      { x: 3, y: 3 },
    ]);
    expect(groundBlocked.ok).toBe(false);
  });
});

describe('Slice 2: Fog of War visibility & hidden-unit ambush', () => {
  it('computes FoW visibility with mountain bonus, weather penalty, forest concealment, and stealth/sub adjacency', () => {
    const infOnMtn = makeUnit({ id: 'mtn-inf', type: 'infantry_squad', position: { x: 4, y: 0 } });
    const forestEnemy = makeUnit({
      id: 'e-for',
      type: 'main_battle_tank',
      owner: 'p2',
      position: { x: 5, y: 0 },
    });
    const farForestEnemy = makeUnit({
      id: 'e-far',
      type: 'main_battle_tank',
      owner: 'p2',
      position: { x: 2, y: 2 },
    });
    const subEnemy = makeUnit({
      id: 'e-sub',
      type: 'attack_submarine',
      owner: 'p2',
      position: { x: 6, y: 0 },
      isSubmerged: true,
    });
    const f35Enemy = makeUnit({
      id: 'e-f35',
      type: 'stealth_multirole',
      owner: 'p2',
      position: { x: 4, y: 2 },
      isStealthed: true,
    });

    const clearNoFoW = startOrdersState({
      'mtn-inf': infOnMtn,
      'e-for': forestEnemy,
      'e-far': farForestEnemy,
      'e-sub': subEnemy,
      'e-f35': f35Enemy,
    });
    // Even without FoW, submerged sub & stealthed F-35 are hidden when not adjacent!
    expect(isUnitVisibleToPlayer(clearNoFoW, CONFIG, 'e-sub', 'p1')).toBe(false);
    expect(isUnitVisibleToPlayer(clearNoFoW, CONFIG, 'e-f35', 'p1')).toBe(false);
    expect(isUnitVisibleToPlayer(clearNoFoW, CONFIG, 'e-far', 'p1')).toBe(true);
    expect(computeVisibilityMap(clearNoFoW, CONFIG, 'p1').every((r) => r.every(Boolean))).toBe(
      true
    );

    // With FoW + Rain: infantry vision 2 + mountain 3 - rain 1 = 4
    const fowRain = startOrdersState(
      {
        'mtn-inf': infOnMtn,
        'e-for': forestEnemy,
        'e-far': farForestEnemy,
        'e-sub': subEnemy,
        'e-f35': f35Enemy,
      },
      { fogOfWar: true, weather: 'rain' }
    );
    expect(getEffectiveVision(fowRain, CONFIG, infOnMtn)).toBe(4);
    // Adjacent forest enemy (5,0) IS visible; distant forest enemy (2,2) is NOT visible even within vision 4
    expect(isUnitVisibleToPlayer(fowRain, CONFIG, 'e-for', 'p1')).toBe(true);
    expect(isUnitVisibleToPlayer(fowRain, CONFIG, 'e-far', 'p1')).toBe(false);
    const visMap = computeVisibilityMap(fowRain, CONFIG, 'p1');
    expect(visMap[0]?.[0]).toBe(true); // owned HQ reveals its own tile
    expect(visMap[2]?.[2]).toBe(false); // unadjacent forest stays concealed
  });

  it('halts unit with UNIT_AMBUSHED and locks out undo when walking into hidden stealth/submerged/FoW enemy', () => {
    const jet = makeUnit({
      id: 'j1',
      type: 'air_superiority_fighter',
      position: { x: 1, y: 1 },
      fuel: 30,
    });
    const hiddenF35 = makeUnit({
      id: 'e-f35',
      type: 'stealth_multirole',
      owner: 'p2',
      position: { x: 3, y: 1 },
      isStealthed: true,
    });
    const state = startOrdersState({ j1: jet, 'e-f35': hiddenF35 });
    const fuelBefore = state.units.j1?.fuel ?? 0;

    const res = step(
      deepFreeze(state),
      {
        type: 'MOVE_UNIT',
        unitId: 'j1',
        path: [
          { x: 1, y: 1 },
          { x: 2, y: 1 },
          { x: 3, y: 1 },
          { x: 4, y: 1 },
        ],
      },
      CONFIG
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.nextState.units.j1?.position).toEqual({ x: 2, y: 1 });
    expect(res.nextState.units.j1?.fuel).toBe(fuelBefore - 1);
    expect(res.nextState.units.j1?.hasActed).toBe(true);
    expect(res.nextState.pendingAction).toBeNull();
    expect(res.events.some((e) => e.type === 'UNIT_AMBUSHED')).toBe(true);

    // Undo must be rejected after ambush
    const undo = step(res.nextState, { type: 'UNDO_MOVE' }, CONFIG);
    expect(undo.ok).toBe(false);
    expect(undo.nextState).toBe(res.nextState);
  });
});

describe('Slice 2: Pending action lifecycle, UNDO_MOVE, composable nested transports & utilities', () => {
  it('supports MOVE_UNIT -> pendingAction lock -> UNDO_MOVE -> MOVE_UNIT -> WAIT_UNIT', () => {
    const tank = makeUnit({
      id: 't1',
      type: 'main_battle_tank',
      position: { x: 1, y: 1 },
      fuel: 40,
    });
    const other = makeUnit({ id: 'inf-1', type: 'infantry_squad', position: { x: 0, y: 3 } });
    const state = startOrdersState({ t1: tank, 'inf-1': other });

    const moved = step(
      deepFreeze(state),
      {
        type: 'MOVE_UNIT',
        unitId: 't1',
        path: [
          { x: 1, y: 1 },
          { x: 2, y: 1 },
        ],
      },
      CONFIG
    );
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.nextState.pendingAction?.unitId).toBe('t1');
    expect(moved.nextState.units.t1?.fuel).toBe(39);

    // Pending lock rejects END_TURN and moving another unit
    expect(step(moved.nextState, { type: 'END_TURN' }, CONFIG).ok).toBe(false);
    expect(
      step(
        moved.nextState,
        {
          type: 'MOVE_UNIT',
          unitId: 'inf-1',
          path: [
            { x: 0, y: 3 },
            { x: 1, y: 3 },
          ],
        },
        CONFIG
      ).ok
    ).toBe(false);

    // Undo restores exact position & fuel
    const undone = step(deepFreeze(moved.nextState), { type: 'UNDO_MOVE' }, CONFIG);
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(undone.nextState.units.t1?.position).toEqual({ x: 1, y: 1 });
    expect(undone.nextState.units.t1?.fuel).toBe(40);
    expect(undone.nextState.pendingAction).toBeNull();

    // Move again & Wait
    const moved2 = step(
      undone.nextState,
      {
        type: 'MOVE_UNIT',
        unitId: 't1',
        path: [
          { x: 1, y: 1 },
          { x: 2, y: 1 },
        ],
      },
      CONFIG
    );
    const waited = step(moved2.nextState, { type: 'WAIT_UNIT', unitId: 't1' }, CONFIG);
    expect(waited.ok).toBe(true);
    expect(waited.nextState.units.t1?.hasActed).toBe(true);
    expect(waited.nextState.pendingAction).toBeNull();
  });

  it('executes full 3-level nested transport chain (Destroyer -> Osprey -> Bradley -> Infantry) with position sync & multi-slot unload', () => {
    const inf = makeUnit({ id: 'inf', type: 'infantry_squad', position: { x: 1, y: 4 } });
    const ifv = makeUnit({ id: 'ifv', type: 'ifv', position: { x: 2, y: 4 } });
    const osprey = makeUnit({ id: 'osprey', type: 'heavy_tiltrotor', position: { x: 3, y: 4 } });
    const inf2 = makeUnit({ id: 'inf2', type: 'infantry_squad', position: { x: 3, y: 3 } });
    const ddg = makeUnit({ id: 'ddg', type: 'guided_destroyer', position: { x: 5, y: 5 } });

    const s0 = startOrdersState({ inf, ifv, osprey, inf2, ddg });

    // 1. Infantry loads into Bradley
    const s1 = step(
      deepFreeze(s0),
      { type: 'LOAD_UNIT', cargoUnitId: 'inf', transportId: 'ifv' },
      CONFIG
    );
    expect(s1.ok).toBe(true);
    expect(s1.nextState.units.inf?.isLoaded).toBe(true);
    expect(s1.nextState.units.ifv?.loadedUnitIds).toEqual(['inf']);

    // 2. Bradley (carrying Infantry!) loads into MV-22 Osprey
    const s2 = step(
      deepFreeze(s1.nextState),
      { type: 'LOAD_UNIT', cargoUnitId: 'ifv', transportId: 'osprey' },
      CONFIG
    );
    expect(s2.ok).toBe(true);
    // And second squad loads into Osprey's 2nd slot
    const s2b = step(
      deepFreeze(s2.nextState),
      { type: 'LOAD_UNIT', cargoUnitId: 'inf2', transportId: 'osprey' },
      CONFIG
    );
    expect(s2b.ok).toBe(true);
    expect(s2b.nextState.units.osprey?.loadedUnitIds).toEqual(['ifv', 'inf2']);
    expect(s2b.nextState.units.inf?.position).toEqual({ x: 3, y: 4 });

    // 3. Osprey (carrying Bradley -> Infantry + inf2) loads onto Arleigh Burke Destroyer!
    const s3 = step(
      deepFreeze(s2b.nextState),
      { type: 'LOAD_UNIT', cargoUnitId: 'osprey', transportId: 'ddg' },
      CONFIG
    );
    expect(s3.ok).toBe(true);
    expect(s3.nextState.units.inf?.position).toEqual({ x: 5, y: 5 });

    // 4. Destroyer moves along sea from (5,5) -> (6,5): all 3 nested levels follow!
    const s4 = step(
      deepFreeze(s3.nextState),
      {
        type: 'MOVE_UNIT',
        unitId: 'ddg',
        path: [
          { x: 5, y: 5 },
          { x: 6, y: 5 },
        ],
      },
      CONFIG
    );
    expect(s4.ok).toBe(true);
    expect(s4.nextState.units.inf?.position).toEqual({ x: 6, y: 5 });

    // 5. Destroyer unloads Osprey onto shoal (6,4) -> Bradley & Infantry remain nested inside Osprey at (6,4)!
    const s5 = step(
      deepFreeze(s4.nextState),
      {
        type: 'UNLOAD_UNIT',
        transportId: 'ddg',
        cargoUnitId: 'osprey',
        destination: { x: 6, y: 4 },
      },
      CONFIG
    );
    expect(s5.ok).toBe(true);
    expect(s5.nextState.units.osprey?.isLoaded).toBe(false);
    expect(s5.nextState.units.osprey?.hasActed).toBe(true); // unloadedUnitCanAct: false
    expect(s5.nextState.units.ifv?.isLoaded).toBe(true);
    expect(s5.nextState.units.inf?.isLoaded).toBe(true);
    expect(s5.nextState.units.inf?.position).toEqual({ x: 6, y: 4 });

    // Cannot undo Destroyer's move after unloading!
    expect(step(s5.nextState, { type: 'UNDO_MOVE' }, CONFIG).ok).toBe(false);

    // Finalize Destroyer and cycle to next p1 turn so Osprey can multi-slot unload BOTH passengers!
    const s5w = step(s5.nextState, { type: 'WAIT_UNIT', unitId: 'ddg' }, CONFIG);
    const t2 = step(
      step(
        step(
          step(s5w.nextState, { type: 'END_TURN' }, CONFIG).nextState,
          { type: 'BEGIN_TURN' },
          CONFIG
        ).nextState,
        { type: 'END_TURN' },
        CONFIG
      ).nextState,
      { type: 'BEGIN_TURN' },
      CONFIG
    );
    // Osprey unloads Bradley (with Infantry still inside!) to (5,4) AND inf2 to (6,3) — Wait (6,3) is sea, let's move Osprey to (5,4) first!
    const s6 = step(
      t2.nextState,
      {
        type: 'MOVE_UNIT',
        unitId: 'osprey',
        path: [
          { x: 6, y: 4 },
          { x: 5, y: 4 },
        ],
      },
      CONFIG
    );
    const s7 = step(
      s6.nextState,
      {
        type: 'UNLOAD_UNIT',
        transportId: 'osprey',
        cargoUnitId: 'ifv',
        destination: { x: 4, y: 4 },
      },
      CONFIG
    );
    expect(s7.ok).toBe(true);
    expect(s7.nextState.units.ifv?.position).toEqual({ x: 4, y: 4 });
    expect(s7.nextState.units.inf?.position).toEqual({ x: 4, y: 4 });
    expect(s7.nextState.units.inf?.isLoaded).toBe(true);

    const s8 = step(
      s7.nextState,
      {
        type: 'UNLOAD_UNIT',
        transportId: 'osprey',
        cargoUnitId: 'inf2',
        destination: { x: 5, y: 3 },
      },
      CONFIG
    );
    expect(s8.ok).toBe(true);
    expect(s8.nextState.units.osprey?.loadedUnitIds).toEqual([]);
    assertUniqueOnMapCoords(s8.nextState);
  });

  it('enforces unloadTerrainAllowlist on strategic_airlifter (C-5M) vs tactical_airlifter (C-130J)', () => {
    const tank = makeUnit({
      id: 'abrams',
      type: 'main_battle_tank',
      position: { x: 1, y: 1 },
      isLoaded: true,
    });
    const c5m = makeUnit({
      id: 'c5m',
      type: 'strategic_airlifter',
      position: { x: 1, y: 1 },
      loadedUnitIds: ['abrams'],
    });
    const state = startOrdersState({ abrams: tank, c5m });

    // (2,1) is plain -> C-5M allowlist is ["airport", "road"] -> REJECTED!
    const badDrop = step(
      deepFreeze(state),
      {
        type: 'UNLOAD_UNIT',
        transportId: 'c5m',
        cargoUnitId: 'abrams',
        destination: { x: 2, y: 1 },
      },
      CONFIG
    );
    expect(badDrop.ok).toBe(false);

    // (0,1) is airport -> ALLOWED!
    const goodDrop = step(
      deepFreeze(state),
      {
        type: 'UNLOAD_UNIT',
        transportId: 'c5m',
        cargoUnitId: 'abrams',
        destination: { x: 0, y: 1 },
      },
      CONFIG
    );
    expect(goodDrop.ok).toBe(true);
  });

  it('handles JOIN_UNITS with proportional excess refund, cargo merging, and capacity enforcement', () => {
    const c1 = makeUnit({
      id: 'c1',
      type: 'infantry_squad',
      position: { x: 1, y: 1 },
      isLoaded: true,
    });
    const c2 = makeUnit({
      id: 'c2',
      type: 'infantry_squad',
      position: { x: 2, y: 1 },
      isLoaded: true,
    });
    const l1 = makeUnit({
      id: 'l1',
      type: 'amphibious_lander',
      position: { x: 6, y: 1 },
      hp: 60,
      fuel: 40,
      loadedUnitIds: ['c1'],
    });
    const l2 = makeUnit({
      id: 'l2',
      type: 'amphibious_lander',
      position: { x: 7, y: 1 },
      hp: 70,
      fuel: 50,
      loadedUnitIds: ['c2'],
    });
    // Excess HP = 60 + 70 - 100 = 30 -> refund = floor(12000 * 30 / 100) = 3600
    const state = startOrdersState({ c1, c2, l1, l2 });
    const fundsBefore = state.funds.p1;

    const joined = step(
      deepFreeze(state),
      { type: 'JOIN_UNITS', sourceUnitId: 'l1', targetUnitId: 'l2' },
      CONFIG
    );
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    expect(joined.nextState.units.l1).toBeUndefined();
    expect(joined.nextState.units.l2?.hp).toBe(100);
    expect(joined.nextState.units.l2?.loadedUnitIds).toEqual(['c2', 'c1']);
    expect(joined.nextState.units.c1?.position).toEqual({ x: 7, y: 1 });
    expect(joined.nextState.funds.p1).toBe(fundsBefore + 3600);
    expect(joined.events.some((e) => e.type === 'FUNDS_REFUNDED')).toBe(true);

    // Reject join when combined cargo exceeds capacity (two Bradley IFVs each carrying 1 squad -> 2 > 1)
    const sqA = makeUnit({
      id: 'sqA',
      type: 'infantry_squad',
      position: { x: 1, y: 1 },
      isLoaded: true,
    });
    const sqB = makeUnit({
      id: 'sqB',
      type: 'infantry_squad',
      position: { x: 2, y: 1 },
      isLoaded: true,
    });
    const bA = makeUnit({
      id: 'bA',
      type: 'ifv',
      position: { x: 1, y: 1 },
      hp: 50,
      loadedUnitIds: ['sqA'],
    });
    const bB = makeUnit({
      id: 'bB',
      type: 'ifv',
      position: { x: 2, y: 1 },
      hp: 50,
      loadedUnitIds: ['sqB'],
    });
    const capState = startOrdersState({ sqA, sqB, bA, bB });
    const badJoin = step(
      capState,
      { type: 'JOIN_UNITS', sourceUnitId: 'bA', targetUnitId: 'bB' },
      CONFIG
    );
    expect(badJoin.ok).toBe(false);
  });

  it('supports SUBMERGE/SURFACE, ENABLE/DISABLE_STEALTH, TURN_START auto-supply, and manual SUPPLY_ADJACENT', () => {
    const sub = makeUnit({ id: 'sub-1', type: 'attack_submarine', position: { x: 6, y: 1 } });
    const f35 = makeUnit({ id: 'f35-1', type: 'stealth_multirole', position: { x: 2, y: 1 } });
    const truck = makeUnit({ id: 'lmtv-1', type: 'supply_truck', position: { x: 1, y: 3 } });
    const dryTank = makeUnit({
      id: 'dry-tank',
      type: 'main_battle_tank',
      position: { x: 2, y: 3 },
      fuel: 5,
      ammo: 1,
    });
    const farTank = makeUnit({
      id: 'far-tank',
      type: 'main_battle_tank',
      position: { x: 4, y: 3 },
      fuel: 10,
      ammo: 2,
    });

    // BEGIN_TURN auto-supplies dry-tank (adjacent to lmtv-1) but NOT far-tank
    const s0 = startOrdersState({
      'sub-1': sub,
      'f35-1': f35,
      'lmtv-1': truck,
      'dry-tank': dryTank,
      'far-tank': farTank,
    });
    expect(s0.units['dry-tank']?.fuel).toBe(CONFIG.units.main_battle_tank?.maxFuel);
    expect(s0.units['dry-tank']?.ammo).toBe(CONFIG.units.main_battle_tank?.maxAmmo);
    expect(s0.units['far-tank']?.fuel).toBe(10);

    // Move truck next to far-tank and run manual SUPPLY_ADJACENT
    const truckMove = step(
      s0,
      {
        type: 'MOVE_UNIT',
        unitId: 'lmtv-1',
        path: [
          { x: 1, y: 3 },
          { x: 2, y: 3 },
          { x: 3, y: 3 },
        ],
      },
      CONFIG
    );
    expect(truckMove.ok).toBe(true);
    const supplied = step(
      truckMove.nextState,
      { type: 'SUPPLY_ADJACENT', unitId: 'lmtv-1' },
      CONFIG
    );
    expect(supplied.ok).toBe(true);
    expect(supplied.nextState.units['far-tank']?.fuel).toBe(CONFIG.units.main_battle_tank?.maxFuel);
    expect(supplied.nextState.units['lmtv-1']?.hasActed).toBe(true);

    // Submerge Virginia Sub & Enable Stealth on F-35
    const sSub = step(supplied.nextState, { type: 'SUBMERGE_UNIT', unitId: 'sub-1' }, CONFIG);
    expect(sSub.ok).toBe(true);
    expect(sSub.nextState.units['sub-1']?.isSubmerged).toBe(true);

    const sF35 = step(sSub.nextState, { type: 'ENABLE_STEALTH', unitId: 'f35-1' }, CONFIG);
    expect(sF35.ok).toBe(true);
    expect(sF35.nextState.units['f35-1']?.isStealthed).toBe(true);

    // Reject stealth/submerge invalid states & duplicate toggles
    expect(step(sF35.nextState, { type: 'ENABLE_STEALTH', unitId: 'far-tank' }, CONFIG).ok).toBe(
      false
    );
    expect(step(sF35.nextState, { type: 'SUBMERGE_UNIT', unitId: 'far-tank' }, CONFIG).ok).toBe(
      false
    );
    expect(step(sF35.nextState, { type: 'SUPPLY_ADJACENT', unitId: 'far-tank' }, CONFIG).ok).toBe(
      false
    );

    // Next p1 turn -> test duplicate stealth/submerge rejection, then surface & disable stealth
    const nextP1 = step(
      step(
        step(
          step(sF35.nextState, { type: 'END_TURN' }, CONFIG).nextState,
          { type: 'BEGIN_TURN' },
          CONFIG
        ).nextState,
        { type: 'END_TURN' },
        CONFIG
      ).nextState,
      { type: 'BEGIN_TURN' },
      CONFIG
    );
    expect(step(nextP1.nextState, { type: 'SUBMERGE_UNIT', unitId: 'sub-1' }, CONFIG).ok).toBe(
      false
    );
    expect(step(nextP1.nextState, { type: 'ENABLE_STEALTH', unitId: 'f35-1' }, CONFIG).ok).toBe(
      false
    );
    expect(step(nextP1.nextState, { type: 'SUPPLY_ADJACENT', unitId: 'lmtv-1' }, CONFIG).ok).toBe(
      false
    );

    const surfaced = step(nextP1.nextState, { type: 'SURFACE_UNIT', unitId: 'sub-1' }, CONFIG);
    expect(surfaced.ok).toBe(true);
    expect(surfaced.nextState.units['sub-1']?.isSubmerged).toBe(false);

    const unstealthed = step(
      surfaced.nextState,
      { type: 'DISABLE_STEALTH', unitId: 'f35-1' },
      CONFIG
    );
    expect(unstealthed.ok).toBe(true);
    expect(unstealthed.nextState.units['f35-1']?.isStealthed).toBe(false);
  });

  it('rejects all invalid path, transport, join, wait, and undo edge cases with strict referential identity', () => {
    const inf = makeUnit({ id: 'inf', type: 'infantry_squad', position: { x: 1, y: 1 }, hp: 60 });
    const inf2 = makeUnit({
      id: 'inf2',
      type: 'infantry_squad',
      position: { x: 3, y: 1 },
      hp: 100,
    });
    const ifv = makeUnit({ id: 'ifv', type: 'ifv', position: { x: 2, y: 1 } });
    const enemySub = makeUnit({
      id: 'e-sub',
      type: 'attack_submarine',
      owner: 'p2',
      position: { x: 6, y: 3 },
      isSubmerged: true,
    });
    const enemyInf = makeUnit({
      id: 'e-inf',
      type: 'infantry_squad',
      owner: 'p2',
      position: { x: 0, y: 4 },
    });
    const lander1 = makeUnit({
      id: 'ld1',
      type: 'amphibious_lander',
      position: { x: 6, y: 1 },
      hp: 60,
    });
    const lander2 = makeUnit({
      id: 'ld2',
      type: 'amphibious_lander',
      position: { x: 6, y: 5 },
      hp: 60,
    });
    const state = startOrdersState({
      inf,
      inf2,
      ifv,
      'e-sub': enemySub,
      'e-inf': enemyInf,
      ld1: lander1,
      ld2: lander2,
    });

    const invalidCmds: readonly TacticalCommand[] = [
      { type: 'UNDO_MOVE' },
      { type: 'MOVE_UNIT', unitId: 'missing', path: [{ x: 1, y: 1 }] },
      { type: 'MOVE_UNIT', unitId: 'e-inf', path: [{ x: 0, y: 4 }] },
      { type: 'MOVE_UNIT', unitId: 'inf', path: [] },
      { type: 'MOVE_UNIT', unitId: 'inf', path: [{ x: 0, y: 0 }] },
      {
        type: 'MOVE_UNIT',
        unitId: 'inf',
        path: [
          { x: 1, y: 1 },
          { x: 1, y: -1 },
        ],
      },
      {
        type: 'MOVE_UNIT',
        unitId: 'inf',
        path: [
          { x: 1, y: 1 },
          { x: 3, y: 1 },
        ],
      },
      {
        type: 'MOVE_UNIT',
        unitId: 'ifv',
        path: [
          { x: 2, y: 1 },
          { x: 3, y: 1 },
        ],
      }, // river impassable for treads
      {
        type: 'MOVE_UNIT',
        unitId: 'inf',
        path: [
          { x: 1, y: 1 },
          { x: 1, y: 2 },
          { x: 1, y: 3 },
          { x: 1, y: 4 },
          { x: 2, y: 4 },
        ],
      }, // exceeds move 3
      {
        type: 'MOVE_UNIT',
        unitId: 'inf',
        path: [
          { x: 1, y: 1 },
          { x: 2, y: 1 },
        ],
      }, // occupied friendly end
      { type: 'WAIT_UNIT', unitId: 'missing' },
      { type: 'WAIT_UNIT', unitId: 'e-inf' },
      { type: 'LOAD_UNIT', cargoUnitId: 'missing', transportId: 'ifv' },
      { type: 'LOAD_UNIT', cargoUnitId: 'e-inf', transportId: 'ifv' },
      {
        type: 'LOAD_UNIT',
        cargoUnitId: 'inf',
        transportId: 'ifv',
        path: [
          { x: 1, y: 1 },
          { x: 1, y: 2 },
        ],
      }, // explicit path doesn't end on transport
      {
        type: 'UNLOAD_UNIT',
        transportId: 'ifv',
        cargoUnitId: 'inf',
        destination: { x: 2, y: 2 },
      }, // inf not carried
      { type: 'JOIN_UNITS', sourceUnitId: 'inf', targetUnitId: 'inf' },
      { type: 'JOIN_UNITS', sourceUnitId: 'inf', targetUnitId: 'ifv' },
      { type: 'JOIN_UNITS', sourceUnitId: 'inf', targetUnitId: 'inf2' }, // target full HP
      { type: 'JOIN_UNITS', sourceUnitId: 'inf', targetUnitId: 'e-inf' },
      { type: 'SURFACE_UNIT', unitId: 'inf' },
      { type: 'DISABLE_STEALTH', unitId: 'inf' },
    ];

    for (const cmd of invalidCmds) {
      const res = step(state, cmd, CONFIG);
      expect(res.ok).toBe(false);
      expect(res.nextState).toBe(state);
    }

    // Ambush during JOIN_UNITS approach path (ld1 at (6,1) -> (6,2) -> hidden e-sub at (6,3) -> ld2 at (6,5))
    const ambushJoin = step(
      deepFreeze(state),
      {
        type: 'JOIN_UNITS',
        sourceUnitId: 'ld1',
        targetUnitId: 'ld2',
        path: [
          { x: 6, y: 1 },
          { x: 6, y: 2 },
          { x: 6, y: 3 },
          { x: 6, y: 4 },
          { x: 6, y: 5 },
        ],
      },
      CONFIG
    );
    expect(ambushJoin.ok).toBe(true);
    expect(ambushJoin.events.some((e) => e.type === 'UNIT_AMBUSHED')).toBe(true);
    expect(ambushJoin.nextState.units.ld1?.position).toEqual({ x: 6, y: 2 });

    // Join without refund (combined HP <= 100) + explicit path
    const dmgInfA = makeUnit({
      id: 'da',
      type: 'infantry_squad',
      position: { x: 1, y: 3 },
      hp: 40,
    });
    const dmgInfB = makeUnit({
      id: 'db',
      type: 'infantry_squad',
      position: { x: 2, y: 3 },
      hp: 50,
    });
    const noRefundState = startOrdersState({ da: dmgInfA, db: dmgInfB });
    const noRefundJoin = step(
      noRefundState,
      {
        type: 'JOIN_UNITS',
        sourceUnitId: 'da',
        targetUnitId: 'db',
        path: [
          { x: 1, y: 3 },
          { x: 2, y: 3 },
        ],
      },
      CONFIG
    );
    expect(noRefundJoin.ok).toBe(true);
    expect(noRefundJoin.nextState.units.db?.hp).toBe(90);
    expect(noRefundJoin.events.some((e) => e.type === 'FUNDS_REFUNDED')).toBe(false);

    // Custom config with unloadedUnitCanAct: true + weather cross-check errors
    const actAfterUnloadRes = validateGameConfig({
      rules: { ...CONFIG.rules, unloadedUnitCanAct: true, airPassesOverSurfaceEnemies: false },
      units: { units: Object.values(CONFIG.units) },
      terrain: { terrain: CONFIG.terrain },
      damageMatrix: { damageMatrix: CONFIG.damageMatrix },
      factions: { factions: CONFIG.factions },
    });
    expect(actAfterUnloadRes.ok).toBe(true);
    if (actAfterUnloadRes.ok) {
      const cfg2 = actAfterUnloadRes.config;
      const cargo = makeUnit({
        id: 'cg',
        type: 'infantry_squad',
        position: { x: 2, y: 1 },
        isLoaded: true,
      });
      const tr = makeUnit({
        id: 'tr',
        type: 'ifv',
        position: { x: 2, y: 1 },
        loadedUnitIds: ['cg'],
      });
      const sAct = startOrdersState({ cg: cargo, tr }, { config: cfg2 });
      const unloaded = step(
        sAct,
        { type: 'UNLOAD_UNIT', transportId: 'tr', cargoUnitId: 'cg', destination: { x: 1, y: 1 } },
        cfg2
      );
      expect(unloaded.ok).toBe(true);
      expect(unloaded.nextState.units.cg?.hasActed).toBe(false);
    }

    const badAllowlist = validateGameConfig({
      rules: CONFIG.rules,
      units: {
        units: Object.values(CONFIG.units).map((u) =>
          u?.id === 'strategic_airlifter' ? { ...u, unloadTerrainAllowlist: ['mars'] } : u
        ),
      },
      terrain: { terrain: CONFIG.terrain },
      damageMatrix: { damageMatrix: CONFIG.damageMatrix },
      factions: { factions: CONFIG.factions },
      weather: {
        defaultWeather: 'clear',
        weather: {
          clear: {
            label: 'Clear',
            visionModifier: 0,
            fuelBurnMultiplier: 1,
            moveCostMultipliers: {},
            terrainMoveOverrides: { mars: { foot: 1 } },
          },
        },
      },
    });
    expect(badAllowlist.ok).toBe(false);

    // Ambush during LOAD_UNIT approach path (ifv at (2,0) -> (2,1) -> hidden forest (2,2) -> (2,3) -> osprey at (2,4))
    const ifvNorth = makeUnit({ id: 'ifv-n', type: 'ifv', position: { x: 2, y: 0 } });
    const hiddenForest = makeUnit({
      id: 'e-for',
      type: 'infantry_squad',
      owner: 'p2',
      position: { x: 2, y: 2 },
    });
    const ospreySouth = makeUnit({
      id: 'osp-s',
      type: 'heavy_tiltrotor',
      position: { x: 2, y: 4 },
    });
    const fowAmbushState = startOrdersState(
      {
        'ifv-n': ifvNorth,
        'e-for': hiddenForest,
        'osp-s': ospreySouth,
      },
      { fogOfWar: true }
    );
    const ambushLoad = step(
      deepFreeze(fowAmbushState),
      {
        type: 'LOAD_UNIT',
        cargoUnitId: 'ifv-n',
        transportId: 'osp-s',
        path: [
          { x: 2, y: 0 },
          { x: 2, y: 1 },
          { x: 2, y: 2 },
          { x: 2, y: 3 },
          { x: 2, y: 4 },
        ],
      },
      CONFIG
    );
    expect(ambushLoad.ok).toBe(true);
    expect(ambushLoad.events.some((e) => e.type === 'UNIT_AMBUSHED')).toBe(true);
    expect(ambushLoad.nextState.units['ifv-n']?.position).toEqual({ x: 2, y: 1 });
    expect(ambushLoad.nextState.units['ifv-n']?.isLoaded).toBe(false);

    // Loaded cargo is never visible on-map; airPassesOverSurfaceEnemies: false blocks air over enemy ground
    const loadedCheck = step(
      state,
      { type: 'LOAD_UNIT', cargoUnitId: 'inf', transportId: 'ifv' },
      CONFIG
    );
    expect(isUnitVisibleToPlayer(loadedCheck.nextState, CONFIG, 'inf', 'p1')).toBe(false);
    expect(isUnitVisibleToPlayer(loadedCheck.nextState, CONFIG, 'missing', 'p1')).toBe(false);
    if (actAfterUnloadRes.ok) {
      const cfgNoFlyOver = actAfterUnloadRes.config;
      const jet = makeUnit({ id: 'j', type: 'attack_jet', position: { x: 1, y: 1 } });
      const eTank = makeUnit({
        id: 'et',
        type: 'main_battle_tank',
        owner: 'p2',
        position: { x: 2, y: 1 },
      });
      const sBlock = startOrdersState({ j: jet, et: eTank }, { config: cfgNoFlyOver });
      expect(
        validateMovePath(sBlock, cfgNoFlyOver, 'j', [
          { x: 1, y: 1 },
          { x: 2, y: 1 },
          { x: 3, y: 1 },
        ]).ok
      ).toBe(false);
    }

    // Unload rejections: non-adjacent, occupied tile, impassable terrain
    const loadedState = step(
      state,
      { type: 'LOAD_UNIT', cargoUnitId: 'inf', transportId: 'ifv' },
      CONFIG
    );
    expect(loadedState.ok).toBe(true);
    expect(
      step(
        loadedState.nextState,
        {
          type: 'UNLOAD_UNIT',
          transportId: 'ifv',
          cargoUnitId: 'inf',
          destination: { x: 4, y: 1 },
        },
        CONFIG
      ).ok
    ).toBe(false); // non-adjacent
    expect(
      step(
        loadedState.nextState,
        {
          type: 'UNLOAD_UNIT',
          transportId: 'ifv',
          cargoUnitId: 'inf',
          destination: { x: 3, y: 1 },
        },
        CONFIG
      ).ok
    ).toBe(false); // occupied by inf2
    const tankInLander = makeUnit({
      id: 't-ld',
      type: 'main_battle_tank',
      position: { x: 6, y: 3 },
      isLoaded: true,
    });
    const seaState = startOrdersState({
      't-ld': tankInLander,
      ld: makeUnit({
        id: 'ld',
        type: 'amphibious_lander',
        position: { x: 6, y: 3 },
        loadedUnitIds: ['t-ld'],
      }),
    });
    expect(
      step(
        seaState,
        {
          type: 'UNLOAD_UNIT',
          transportId: 'ld',
          cargoUnitId: 't-ld',
          destination: { x: 7, y: 3 },
        },
        CONFIG
      ).ok
    ).toBe(false); // tank cannot unload onto sea
  });
});

describe('Slice 2: Property-based movement invariants & deterministic golden replay', () => {
  it('preserves unique unit coordinates, valid bounds, and non-negative fuel across 1,000 randomized moves', () => {
    const compactMap: TacticalMap = {
      width: 5,
      height: 4,
      tiles: [
        ['hq', 'road', 'plain', 'forest', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'plain'],
        ['plain', 'forest', 'plain', 'road', 'plain'],
        ['plain', 'plain', 'plain', 'plain', 'hq'],
      ],
    };
    const initial = deepFreeze(
      startOrdersState(
        {
          u1: makeUnit({ id: 'u1', type: 'infantry_squad', position: { x: 0, y: 1 } }),
          u2: makeUnit({ id: 'u2', type: 'main_battle_tank', position: { x: 2, y: 2 } }),
          u3: makeUnit({ id: 'u3', type: 'utility_copter', position: { x: 3, y: 1 } }),
          e1: makeUnit({ id: 'e1', type: 'infantry_squad', owner: 'p2', position: { x: 4, y: 3 } }),
        },
        { map: compactMap }
      )
    );

    const unitIds = ['u1', 'u2', 'u3'] as const;
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            unitIdx: fc.integer({ min: 0, max: 2 }),
            tileIdx: fc.integer({ min: 0, max: 20 }),
            undo: fc.boolean(),
          }),
          { minLength: 25, maxLength: 25 }
        ),
        (actions) => {
          const finalState = actions.reduce<TacticalGameState>((cur, act) => {
            const readyIds = unitIds.filter((id) => {
              const u = cur.units[id];
              return u !== undefined && !u.hasActed;
            });
            const readyState =
              readyIds.length > 0
                ? cur
                : step(
                    step(
                      step(
                        step(cur, { type: 'END_TURN' }, CONFIG).nextState,
                        { type: 'BEGIN_TURN' },
                        CONFIG
                      ).nextState,
                      { type: 'END_TURN' },
                      CONFIG
                    ).nextState,
                    { type: 'BEGIN_TURN' },
                    CONFIG
                  ).nextState;
            const pool = readyIds.length > 0 ? readyIds : unitIds;
            const unitId = pool[act.unitIdx % pool.length] ?? 'u1';
            const unit = readyState.units[unitId];
            if (!unit || unit.hasActed) return readyState;
            const reachable = getReachableTiles(readyState, CONFIG, unitId);
            const target =
              reachable[act.tileIdx % Math.max(1, reachable.length)]?.coord ?? unit.position;
            const path = findShortestPath(readyState, CONFIG, unitId, target);
            if (!path) return readyState;
            const moved = step(readyState, { type: 'MOVE_UNIT', unitId, path }, CONFIG);
            if (!moved.ok) return readyState;
            assertUniqueOnMapCoords(moved.nextState);
            if (moved.nextState.pendingAction && act.undo) {
              const undone = step(moved.nextState, { type: 'UNDO_MOVE' }, CONFIG);
              assertUniqueOnMapCoords(undone.nextState);
              return undone.nextState;
            }
            if (moved.nextState.pendingAction) {
              const waited = step(moved.nextState, { type: 'WAIT_UNIT', unitId }, CONFIG);
              assertUniqueOnMapCoords(waited.nextState);
              return waited.nextState;
            }
            return moved.nextState;
          }, initial);

          assertUniqueOnMapCoords(finalState);
          for (const u of Object.values(finalState.units)) {
            if (u) expect(u.fuel).toBeGreaterThanOrEqual(0);
          }
        }
      ),
      { numRuns: 40 }
    );
  });

  it('replays a full Slice 2 command log with bit-for-bit identical SHA-256 hashes', () => {
    const init = createTacticalState(
      {
        seed: 7777,
        fogOfWar: true,
        weather: 'clear',
        map: MIXED_MAP,
        units: {
          inf: makeUnit({ id: 'inf', type: 'infantry_squad', position: { x: 1, y: 3 } }),
          ifv: makeUnit({ id: 'ifv', type: 'ifv', position: { x: 2, y: 3 } }),
          f35: makeUnit({ id: 'f35', type: 'stealth_multirole', position: { x: 2, y: 1 } }),
          lmtv: makeUnit({ id: 'lmtv', type: 'supply_truck', position: { x: 0, y: 3 } }),
        },
        startingFunds: { p1: 3000, p2: 3000 },
      },
      CONFIG
    );

    const log: readonly TacticalCommand[] = [
      { type: 'BEGIN_TURN' },
      { type: 'SET_WEATHER', weather: 'rain' },
      { type: 'LOAD_UNIT', cargoUnitId: 'inf', transportId: 'ifv' },
      {
        type: 'MOVE_UNIT',
        unitId: 'ifv',
        path: [
          { x: 2, y: 3 },
          { x: 3, y: 3 },
          { x: 4, y: 3 },
        ],
      },
      { type: 'UNLOAD_UNIT', transportId: 'ifv', cargoUnitId: 'inf', destination: { x: 4, y: 4 } },
      { type: 'WAIT_UNIT', unitId: 'ifv' },
      { type: 'ENABLE_STEALTH', unitId: 'f35' },
      {
        type: 'MOVE_UNIT',
        unitId: 'lmtv',
        path: [
          { x: 0, y: 3 },
          { x: 1, y: 3 },
        ],
      },
      { type: 'UNDO_MOVE' },
      { type: 'WAIT_UNIT', unitId: 'lmtv' },
      { type: 'END_TURN' },
      { type: 'BEGIN_TURN' },
      { type: 'END_TURN' },
      { type: 'BEGIN_TURN' },
    ];

    const r1 = replay(deepFreeze(init), log, CONFIG);
    const r2 = replay(deepFreeze(init), log, CONFIG);
    expect(r1.isValid).toBe(true);
    expect(r1.mismatches).toEqual([]);
    expect(r1.trace).toHaveLength(log.length);
    expect(r1.finalHash).toBe(r2.finalHash);
    expect(r1.finalHash).toBe(hashState(r1.finalState));
  });
});
