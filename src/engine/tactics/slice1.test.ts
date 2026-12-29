import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { deepFreeze } from '@/test/deepFreeze';
import {
  canLoadCargo,
  canonicalJson,
  computePropertyIncome,
  createTacticalState,
  hashState,
  loadDefaultConfig,
  replay,
  sha256Hex,
  step,
  validateGameConfig,
  type PlayerId,
  type TacticalCommand,
  type TacticalGameConfig,
  type TacticalGameState,
  type TacticalMap,
  type TacticalProperty,
  type TacticalUnit,
  type TurnPhase,
} from './index';

const CONFIG = loadDefaultConfig();

const SIMPLE_MAP: TacticalMap = {
  width: 6,
  height: 4,
  tiles: [
    ['hq', 'factory', 'airport', 'port', 'plain', 'sea'],
    ['city', 'plain', 'plain', 'sea', 'sea', 'sea'],
    ['plain', 'plain', 'plain', 'plain', 'city', 'factory'],
    ['plain', 'plain', 'plain', 'plain', 'plain', 'hq'],
  ],
};

function baseProperties(): Readonly<Record<string, TacticalProperty>> {
  return {
    'p1-hq': { id: 'p1-hq', owner: 'p1', type: 'hq', position: { x: 0, y: 0 }, capturePoints: 20 },
    'p1-fac': {
      id: 'p1-fac',
      owner: 'p1',
      type: 'factory',
      position: { x: 1, y: 0 },
      capturePoints: 20,
    },
    'p1-air': {
      id: 'p1-air',
      owner: 'p1',
      type: 'airport',
      position: { x: 2, y: 0 },
      capturePoints: 20,
    },
    'p1-port': {
      id: 'p1-port',
      owner: 'p1',
      type: 'port',
      position: { x: 3, y: 0 },
      capturePoints: 20,
    },
    'p2-city': {
      id: 'p2-city',
      owner: 'p2',
      type: 'city',
      position: { x: 4, y: 2 },
      capturePoints: 20,
    },
    'p2-hq': { id: 'p2-hq', owner: 'p2', type: 'hq', position: { x: 5, y: 3 }, capturePoints: 20 },
  };
}

function makeUnit(
  overrides: Partial<TacticalUnit> & { readonly id: string; readonly type: string }
): TacticalUnit {
  const spec = CONFIG.units[overrides.type];
  return {
    owner: 'p1',
    hp: CONFIG.rules.hpMax,
    ammo: spec?.maxAmmo ?? 0,
    fuel: spec?.maxFuel ?? 50,
    position: { x: 0, y: 1 },
    hasActed: false,
    isLoaded: false,
    loadedUnitIds: [],
    isSubmerged: false,
    isStealthed: false,
    ...overrides,
  };
}

describe('Slice 1: SHA-256, config validation, and data-driven extensibility', () => {
  it('computes NIST-compliant synchronous SHA-256 and key-order-independent canonical JSON', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    expect(sha256Hex('é€🚀')).toHaveLength(64);
    expect(canonicalJson({ b: 2, a: 1, c: undefined })).toBe(canonicalJson({ a: 1, b: 2 }));
  });

  it('loads and deeply freezes all 24 generic units, 15 terrains, and supports custom JSON packs without recompile', () => {
    expect(CONFIG.unitIds).toHaveLength(24);
    expect(CONFIG.terrainIds).toHaveLength(15);
    expect(CONFIG.factions).toHaveLength(4);
    expect(CONFIG.configHash).toHaveLength(64);
    expect(Object.isFrozen(CONFIG.rules)).toBe(true);
    expect(Object.isFrozen(CONFIG.units)).toBe(true);

    // Add a custom non-US unit strictly via JSON config with zero code changes
    const customUnit = {
      ...(CONFIG.units.main_battle_tank ?? {}),
      id: 'hover_tank',
      cost: 19000,
    };
    const customRes = validateGameConfig({
      rules: CONFIG.rules,
      units: { units: [...Object.values(CONFIG.units), customUnit] },
      terrain: { terrain: CONFIG.terrain },
      damageMatrix: { damageMatrix: CONFIG.damageMatrix },
      factions: { factions: CONFIG.factions },
    });
    expect(customRes.ok).toBe(true);
    if (customRes.ok) {
      expect(customRes.config.unitIds).toContain('hover_tank');
      expect(customRes.config.configHash).not.toBe(CONFIG.configHash);
    }

    // Rejects broken config cleanly
    const bad = validateGameConfig({
      rules: { hpMax: -1 },
      units: { units: [] },
      terrain: { terrain: {} },
      damageMatrix: { damageMatrix: { unknown_unit: { fake: -5 } } },
      factions: { factions: [] },
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.length).toBeGreaterThanOrEqual(4);
  });

  it('supports deeply composable nested transports (Ship -> Tiltrotor -> IFV -> Infantry)', () => {
    const destroyer = makeUnit({
      id: 'ship-1',
      type: 'guided_destroyer',
      position: { x: 4, y: 1 },
    });
    const tiltrotor = makeUnit({
      id: 'rotor-1',
      type: 'heavy_tiltrotor',
      loadedUnitIds: ['ifv-1'],
      position: { x: 4, y: 1 },
    });
    const ifv = makeUnit({
      id: 'ifv-1',
      type: 'ifv',
      isLoaded: true,
      loadedUnitIds: ['inf-1'],
      position: { x: 4, y: 1 },
    });
    const infantry = makeUnit({
      id: 'inf-1',
      type: 'infantry_squad',
      isLoaded: true,
      position: { x: 4, y: 1 },
    });
    const enemy = makeUnit({ id: 'en-1', owner: 'p2', type: 'infantry_squad' });

    const state = createTacticalState(
      {
        seed: 7,
        map: SIMPLE_MAP,
        units: {
          [destroyer.id]: destroyer,
          [tiltrotor.id]: tiltrotor,
          [ifv.id]: ifv,
          [infantry.id]: infantry,
          [enemy.id]: enemy,
        },
      },
      CONFIG
    );

    // Depth = 0 (ship) + 1 + 2 (tiltrotor -> ifv -> infantry) = 3 <= maxCarryNestingDepth (3)
    expect(canLoadCargo(state, 'ship-1', 'rotor-1', CONFIG).ok).toBe(true);
    // Rejects wrong class, self-load, opposing owner, already loaded, and depth overflow
    expect(canLoadCargo(state, 'ship-1', 'ship-1', CONFIG).ok).toBe(false);
    expect(canLoadCargo(state, 'ifv-1', 'en-1', CONFIG).ok).toBe(false);
    expect(canLoadCargo(state, 'ship-1', 'inf-1', CONFIG).ok).toBe(false);

    const shallowConfigRes = validateGameConfig({
      rules: { ...CONFIG.rules, maxCarryNestingDepth: 2 },
      units: { units: Object.values(CONFIG.units) },
      terrain: { terrain: CONFIG.terrain },
      damageMatrix: { damageMatrix: CONFIG.damageMatrix },
      factions: { factions: CONFIG.factions },
    });
    expect(shallowConfigRes.ok).toBe(true);
    if (shallowConfigRes.ok) {
      expect(canLoadCargo(state, 'ship-1', 'rotor-1', shallowConfigRes.config).ok).toBe(false);
    }
  });
});

describe('Slice 1: Turn rotation, economy, repairs, upkeep, production, and surrender', () => {
  it('rotates 2–4 players, credits exact property income, and skips surrendered players', () => {
    const s0 = createTacticalState(
      {
        seed: 42,
        playerOrder: ['p1', 'p2', 'p3'],
        map: SIMPLE_MAP,
        properties: baseProperties(),
      },
      CONFIG
    );
    expect(computePropertyIncome(s0, 'p1', CONFIG)).toBe(4000);
    expect(computePropertyIncome(s0, 'p2', CONFIG)).toBe(2000);

    const r1 = step(deepFreeze(s0), { type: 'BEGIN_TURN' }, CONFIG);
    expect(r1.ok).toBe(true);
    expect(r1.nextState.phase).toBe('ORDERS');
    expect(r1.nextState.funds.p1).toBe(4000);

    // P2 surrenders during P1's turn -> next END_TURN skips P2 straight to P3
    const rSurrender = step(
      deepFreeze(r1.nextState),
      { type: 'SURRENDER', playerId: 'p2' },
      CONFIG
    );
    expect(rSurrender.ok).toBe(true);
    expect(rSurrender.nextState.eliminatedPlayers).toEqual(['p2']);

    const rEnd1 = step(deepFreeze(rSurrender.nextState), { type: 'END_TURN' }, CONFIG);
    expect(rEnd1.ok).toBe(true);
    expect(rEnd1.nextState.activePlayerId).toBe('p3');
    expect(rEnd1.nextState.turn).toBe(1);

    const rBegin3 = step(deepFreeze(rEnd1.nextState), { type: 'BEGIN_TURN' }, CONFIG);
    const rEnd3 = step(deepFreeze(rBegin3.nextState), { type: 'END_TURN' }, CONFIG);
    expect(rEnd3.nextState.activePlayerId).toBe('p1');
    expect(rEnd3.nextState.turn).toBe(2);

    // Active player P1 surrenders -> P3 wins immediately
    const rBegin1b = step(deepFreeze(rEnd3.nextState), { type: 'BEGIN_TURN' }, CONFIG);
    const rWin = step(
      deepFreeze(rBegin1b.nextState),
      { type: 'SURRENDER', playerId: 'p1' },
      CONFIG
    );
    expect(rWin.ok).toBe(true);
    expect(rWin.nextState.phase).toBe('GAME_OVER');
    expect(rWin.nextState.winState).toEqual({ isGameOver: true, winner: 'p3' });
  });

  it('applies proportional repair cost capped at funds >= 0 and destroys 0-fuel air/submerged units + cargo', () => {
    const damagedTank = makeUnit({
      id: 'tank-1',
      type: 'main_battle_tank', // cost 16000 -> 1600 per 10 HP visual step
      hp: 60,
      position: { x: 0, y: 0 }, // on p1-hq
    });
    const lowFuelCopter = makeUnit({
      id: 'copter-1',
      type: 'utility_copter', // dailyFuelBurn = 2
      fuel: 2,
      position: { x: 2, y: 1 },
      loadedUnitIds: ['cargo-inf'],
    });
    const cargoInf = makeUnit({
      id: 'cargo-inf',
      type: 'infantry_squad',
      isLoaded: true,
      position: { x: 2, y: 1 },
    });
    const submergedSub = makeUnit({
      id: 'sub-1',
      type: 'attack_submarine', // stealthFuelBurn = 5
      fuel: 5,
      isSubmerged: true,
      position: { x: 5, y: 1 },
    });
    const zeroFuelTruck = makeUnit({
      id: 'truck-1',
      type: 'supply_truck',
      fuel: 0,
      position: { x: 1, y: 1 },
    });

    const s0 = createTacticalState(
      {
        seed: 99,
        map: SIMPLE_MAP,
        properties: {
          'p1-hq': {
            id: 'p1-hq',
            owner: 'p1',
            type: 'hq',
            position: { x: 0, y: 0 },
            capturePoints: 20,
          },
        },
        units: {
          [damagedTank.id]: damagedTank,
          [lowFuelCopter.id]: lowFuelCopter,
          [cargoInf.id]: cargoInf,
          [submergedSub.id]: submergedSub,
          [zeroFuelTruck.id]: zeroFuelTruck,
        },
        startingFunds: { p1: 1000 }, // +1000 HQ income = 2000 -> affords only 1 step (+10 HP = 1600G, leaving 400G)
      },
      CONFIG
    );

    const res = step(deepFreeze(s0), { type: 'BEGIN_TURN' }, CONFIG);
    expect(res.ok).toBe(true);
    expect(res.nextState.units['tank-1']?.hp).toBe(70);
    expect(res.nextState.funds.p1).toBe(400);
    expect(res.nextState.units['copter-1']).toBeUndefined();
    expect(res.nextState.units['cargo-inf']).toBeUndefined();
    expect(res.nextState.units['sub-1']).toBeUndefined();
    expect(res.nextState.units['truck-1']).toBeDefined();
  });

  it('produces units at matching owned facilities with hasActed=true and enforces funds/domain/occupancy', () => {
    const s0 = createTacticalState(
      {
        seed: 12,
        map: SIMPLE_MAP,
        properties: baseProperties(),
        startingFunds: { p1: 2000 },
      },
      CONFIG
    );
    const orders = step(s0, { type: 'BEGIN_TURN' }, CONFIG).nextState; // funds = 6000

    // Reject air unit at ground factory
    const wrongDomain = step(
      orders,
      { type: 'PRODUCE_UNIT', factoryId: 'p1-fac', unitType: 'utility_copter' },
      CONFIG
    );
    expect(wrongDomain.ok).toBe(false);
    expect(wrongDomain.nextState).toBe(orders);

    // Produce infantry_squad at factory (cost 1000 -> 5000 left)
    const prod = step(
      orders,
      { type: 'PRODUCE_UNIT', factoryId: 'p1-fac', unitType: 'infantry_squad' },
      CONFIG
    );
    expect(prod.ok).toBe(true);
    expect(prod.nextState.funds.p1).toBe(5000);
    const spawned = Object.values(prod.nextState.units).find((u) => u?.type === 'infantry_squad');
    expect(spawned?.hasActed).toBe(true);

    // Reject second production on occupied factory
    const occupied = step(
      prod.nextState,
      { type: 'PRODUCE_UNIT', factoryId: 'p1-fac', unitType: 'infantry_squad' },
      CONFIG
    );
    expect(occupied.ok).toBe(false);
    expect(occupied.nextState).toBe(prod.nextState);

    // Reject unaffordable unit at airport (attack_jet costs 22000 > 5000)
    const broke = step(
      prod.nextState,
      { type: 'PRODUCE_UNIT', factoryId: 'p1-air', unitType: 'attack_jet' },
      CONFIG
    );
    expect(broke.ok).toBe(false);
    expect(broke.nextState).toBe(prod.nextState);
  });

  it('satisfies Cartesian Transition Matrix (States x Commands) with never-throw referential identity on reject', () => {
    const sTurnStart = createTacticalState(
      { seed: 5, map: SIMPLE_MAP, properties: baseProperties(), startingFunds: { p1: 5000 } },
      CONFIG
    );
    const sOrders = step(sTurnStart, { type: 'BEGIN_TURN' }, CONFIG).nextState;
    const sResolving: TacticalGameState = { ...sOrders, phase: 'RESOLVING' };
    const sGameOver: TacticalGameState = {
      ...sOrders,
      phase: 'GAME_OVER',
      winState: { isGameOver: true, winner: 'p1' },
    };

    const statesByPhase: Readonly<Record<TurnPhase, TacticalGameState>> = {
      TURN_START: sTurnStart,
      ORDERS: sOrders,
      RESOLVING: sResolving,
      GAME_OVER: sGameOver,
    };

    const sampleCommands: readonly TacticalCommand[] = [
      { type: 'BEGIN_TURN' },
      { type: 'END_TURN' },
      { type: 'PRODUCE_UNIT', factoryId: 'p1-fac', unitType: 'infantry_squad' },
      { type: 'SURRENDER', playerId: 'p2' },
      { type: 'WAIT_UNIT', unitId: 'u1' },
    ];

    const expectedAllowed: Readonly<Record<TurnPhase, readonly string[]>> = {
      TURN_START: ['BEGIN_TURN'],
      ORDERS: ['END_TURN', 'PRODUCE_UNIT', 'SURRENDER'],
      RESOLVING: [],
      GAME_OVER: [],
    };

    for (const [phase, st] of Object.entries(statesByPhase)) {
      const allowed = expectedAllowed[phase as TurnPhase];
      for (const cmd of sampleCommands) {
        const res = step(deepFreeze(st), cmd, CONFIG);
        expect(res.ok).toBe(allowed.includes(cmd.type));
        if (!res.ok) {
          expect(res.nextState).toBe(st);
          expect(res.events).toEqual([]);
          expect(res.traceEntry).toBeNull();
        }
      }
    }
  });

  it('maintains non-negative funds invariant across 500 randomized turn cycles (fast-check)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10_000 }),
        fc.array(fc.boolean(), { minLength: 10, maxLength: 50 }),
        (seed, buyFlags) => {
          const init = createTacticalState(
            {
              seed,
              map: SIMPLE_MAP,
              properties: baseProperties(),
              startingFunds: { p1: 0, p2: 0 },
            },
            CONFIG
          );
          const finalState = buyFlags.reduce<TacticalGameState>((acc, tryBuy) => {
            const began = step(acc, { type: 'BEGIN_TURN' }, CONFIG).nextState;
            const afterBuy = tryBuy
              ? step(
                  began,
                  { type: 'PRODUCE_UNIT', factoryId: 'p1-fac', unitType: 'infantry_squad' },
                  CONFIG
                ).nextState
              : began;
            return step(afterBuy, { type: 'END_TURN' }, CONFIG).nextState;
          }, init);

          const players: readonly PlayerId[] = ['p1', 'p2', 'p3', 'p4'];
          for (const p of players) {
            expect(Number.isFinite(finalState.funds[p])).toBe(true);
            expect(finalState.funds[p]).toBeGreaterThanOrEqual(0);
          }
        }
      ),
      { numRuns: 20 }
    );
  });

  it('produces identical SHA-256 golden replay hashes across 50 full turns and rejects configHash drift', () => {
    const init = createTacticalState(
      { seed: 2026, map: SIMPLE_MAP, properties: baseProperties() },
      CONFIG
    );
    // 50 full turns (2 players x 2 commands = 200 commands)
    const commands: readonly TacticalCommand[] = Array.from({ length: 100 }, () => [
      { type: 'BEGIN_TURN' as const },
      { type: 'END_TURN' as const },
    ]).flat();

    const r1 = replay(deepFreeze(init), commands, CONFIG);
    const r2 = replay(deepFreeze(init), commands, CONFIG);

    expect(r1.isValid).toBe(true);
    expect(r1.trace).toHaveLength(200);
    expect(r1.finalState.turn).toBe(51);
    expect(r1.finalHash).toBe(r2.finalHash);
    expect(r1.finalHash).toBe(hashState(r1.finalState));

    // Config drift detection + rejected command inside replay
    const driftedConfig: TacticalGameConfig = { ...CONFIG, configHash: '0'.repeat(64) };
    const driftedReplay = replay(init, commands, driftedConfig);
    expect(driftedReplay.isValid).toBe(false);
    expect(driftedReplay.mismatches[0]).toContain('configHash mismatch');

    expect(step(init, { type: 'BEGIN_TURN' }, driftedConfig).ok).toBe(false);
    const badReplay = replay(init, [{ type: 'END_TURN' }], CONFIG);
    expect(badReplay.isValid).toBe(false);
    expect(badReplay.mismatches[0]).toContain('rejected');

    // Additional config validation & surrender/stealthed/production edge branches
    const dupUnit = validateGameConfig({
      rules: CONFIG.rules,
      units: { units: [CONFIG.units.infantry_squad, CONFIG.units.infantry_squad] },
      terrain: { terrain: { plain: { defenseStars: -1, moveCosts: {} } } },
      damageMatrix: {
        damageMatrix: {
          infantry_squad: { fake_def: 10, infantry_squad: -5 },
        },
      },
      factions: {
        factions: [
          { id: 'a', playerSlot: 'p1', ramp: { '1': '#fff' } },
          { id: 'b', playerSlot: 'p9', ramp: {} },
        ],
      },
    });
    expect(dupUnit.ok).toBe(false);

    const missingMoveType = validateGameConfig({
      rules: CONFIG.rules,
      units: { units: [{ ...(CONFIG.units.infantry_squad ?? {}), moveType: 'hover' }] },
      terrain: { terrain: CONFIG.terrain },
      damageMatrix: { damageMatrix: {} },
      factions: { factions: CONFIG.factions },
    });
    expect(missingMoveType.ok).toBe(false);

    // Full-HP resupply without repair + stealthed 0-fuel jet crash + active surrender in 3P game
    const stealthedJet = makeUnit({
      id: 'jet-1',
      type: 'stealth_multirole',
      fuel: 8,
      isStealthed: true,
      position: { x: 4, y: 1 },
    });
    const fullHpTank = makeUnit({
      id: 'tank-full',
      type: 'main_battle_tank',
      hp: 100,
      fuel: 10,
      ammo: 1,
      position: { x: 0, y: 0 },
    });
    const s3p = createTacticalState(
      {
        seed: 77,
        playerOrder: ['p1', 'p2', 'p3'],
        map: SIMPLE_MAP,
        properties: baseProperties(),
        units: { [stealthedJet.id]: stealthedJet, [fullHpTank.id]: fullHpTank },
      },
      CONFIG
    );
    const began3p = step(s3p, { type: 'BEGIN_TURN' }, CONFIG);
    expect(began3p.nextState.units['jet-1']).toBeUndefined();
    expect(began3p.nextState.units['tank-full']?.fuel).toBe(CONFIG.units.main_battle_tank?.maxFuel);
    expect(began3p.nextState.units['tank-full']?.ammo).toBe(CONFIG.units.main_battle_tank?.maxAmmo);

    // Active player p1 surrenders in 3P game -> advances to p2 in TURN_START
    const p1Surr = step(began3p.nextState, { type: 'SURRENDER', playerId: 'p1' }, CONFIG);
    expect(p1Surr.ok).toBe(true);
    expect(p1Surr.nextState.activePlayerId).toBe('p2');
    expect(p1Surr.nextState.phase).toBe('TURN_START');
    // Surrendering again fails
    const p2Orders = step(p1Surr.nextState, { type: 'BEGIN_TURN' }, CONFIG).nextState;
    expect(step(p2Orders, { type: 'SURRENDER', playerId: 'p1' }, CONFIG).ok).toBe(false);
    // Missing/unowned factory rejection
    expect(
      step(
        p2Orders,
        { type: 'PRODUCE_UNIT', factoryId: 'nope', unitType: 'infantry_squad' },
        CONFIG
      ).ok
    ).toBe(false);
    expect(
      step(
        p2Orders,
        { type: 'PRODUCE_UNIT', factoryId: 'p1-fac', unitType: 'infantry_squad' },
        CONFIG
      ).ok
    ).toBe(false);
  });
});
