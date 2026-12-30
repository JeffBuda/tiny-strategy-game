import { describe, expect, it } from 'vitest';
import { deepFreeze } from '@/test/deepFreeze';
import {
  computePlayerScore,
  createTacticalState,
  deserializeGameState,
  deserializeReplay,
  hashState,
  loadDefaultConfig,
  serializeGameState,
  serializeReplay,
  step,
  validateGameConfig,
  type PlayerId,
  type TacticalCommand,
  type TacticalGameConfig,
  type TacticalGameState,
  type TacticalMap,
  type TacticalProperty,
  type TacticalUnit,
} from './index';

const CONFIG = loadDefaultConfig();

const CAPTURE_MAP: TacticalMap = {
  width: 6,
  height: 5,
  tiles: [
    ['hq', 'factory', 'city', 'plain', 'city', 'hq'],
    ['plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
    ['city', 'plain', 'silo', 'plain', 'plain', 'factory'],
    ['plain', 'plain', 'plain', 'plain', 'plain', 'plain'],
    ['hq', 'city', 'plain', 'plain', 'plain', 'plain'],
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

function defaultProps(): Readonly<Record<string, TacticalProperty>> {
  return {
    'p1-hq': { id: 'p1-hq', owner: 'p1', type: 'hq', position: { x: 0, y: 0 }, capturePoints: 20 },
    'p1-fac': {
      id: 'p1-fac',
      owner: 'p1',
      type: 'factory',
      position: { x: 1, y: 0 },
      capturePoints: 20,
    },
    'n-city': {
      id: 'n-city',
      owner: null,
      type: 'city',
      position: { x: 2, y: 0 },
      capturePoints: 20,
    },
    'p2-city': {
      id: 'p2-city',
      owner: 'p2',
      type: 'city',
      position: { x: 4, y: 0 },
      capturePoints: 20,
    },
    'p2-hq': { id: 'p2-hq', owner: 'p2', type: 'hq', position: { x: 5, y: 0 }, capturePoints: 20 },
    'p2-fac': {
      id: 'p2-fac',
      owner: 'p2',
      type: 'factory',
      position: { x: 5, y: 2 },
      capturePoints: 20,
    },
    'silo-1': {
      id: 'silo-1',
      owner: null,
      type: 'silo',
      position: { x: 2, y: 2 },
      capturePoints: 20,
      siloSpent: false,
    },
  };
}

function startOrders(
  units: Readonly<Record<string, TacticalUnit | undefined>>,
  opts: {
    readonly playerOrder?: readonly PlayerId[];
    readonly properties?: Readonly<Record<string, TacticalProperty | undefined>>;
    readonly propertyWinTarget?: number | null;
    readonly maxTurns?: number | null;
    readonly config?: TacticalGameConfig;
    readonly startingFunds?: Partial<Readonly<Record<PlayerId, number>>>;
    readonly luckEnabled?: boolean;
  } = {}
): TacticalGameState {
  const cfg = opts.config ?? CONFIG;
  const init = createTacticalState(
    {
      seed: 4444,
      playerOrder: opts.playerOrder ?? ['p1', 'p2'],
      luckEnabled: opts.luckEnabled ?? false,
      propertyWinTarget: opts.propertyWinTarget ?? null,
      maxTurns: opts.maxTurns ?? null,
      map: CAPTURE_MAP,
      units,
      properties: opts.properties ?? defaultProps(),
      startingFunds: opts.startingFunds ?? { p1: 2000, p2: 2000, p3: 2000 },
    },
    cfg
  );
  const res = step(deepFreeze(init), { type: 'BEGIN_TURN' }, cfg);
  if (!res.ok) throw new Error(res.reason);
  return res.nextState;
}

function passToNextActiveTurn(
  state: TacticalGameState,
  config: TacticalGameConfig = CONFIG
): TacticalGameState {
  const e1 = step(state, { type: 'END_TURN' }, config);
  const b2 = step(e1.nextState, { type: 'BEGIN_TURN' }, config);
  const e2 = step(b2.nextState, { type: 'END_TURN' }, config);
  const b3 = step(e2.nextState, { type: 'BEGIN_TURN' }, config);
  return b3.nextState;
}

describe('Slice 4: Property capture lifecycle, interruption & lossless undo', () => {
  it('captures a neutral city in exactly 2 turns (10 + 10) with post-move capture and updates economy', () => {
    const mech = makeUnit({ id: 'm1', type: 'anti_armor_squad', position: { x: 2, y: 1 } });
    const p2Guard = makeUnit({
      id: 'e1',
      type: 'infantry_squad',
      owner: 'p2',
      position: { x: 5, y: 1 },
    });
    const s0 = startOrders({ m1: mech, e1: p2Guard });

    // Move onto neutral city (2,0) and capture -> 20 -> 10
    const m = step(
      deepFreeze(s0),
      {
        type: 'MOVE_UNIT',
        unitId: 'm1',
        path: [
          { x: 2, y: 1 },
          { x: 2, y: 0 },
        ],
      },
      CONFIG
    );
    expect(m.ok).toBe(true);
    const c1 = step(
      deepFreeze(m.nextState),
      { type: 'CAPTURE_PROPERTY', unitId: 'm1', propertyId: 'n-city' },
      CONFIG
    );
    expect(c1.ok).toBe(true);
    expect(c1.nextState.properties['n-city']?.capturePoints).toBe(10);
    expect(c1.nextState.properties['n-city']?.owner).toBeNull();
    expect(c1.events.some((e) => e.type === 'CAPTURE_ADVANCED')).toBe(true);

    // Next p1 turn -> capture again -> 10 -> 0 -> flips owner to p1 and resets to 20!
    const t2 = passToNextActiveTurn(c1.nextState);
    const fundsBeforeT3 = t2.funds.p1;
    const c2 = step(
      deepFreeze(t2),
      { type: 'CAPTURE_PROPERTY', unitId: 'm1', propertyId: 'n-city' },
      CONFIG
    );
    expect(c2.ok).toBe(true);
    expect(c2.nextState.properties['n-city']?.owner).toBe('p1');
    expect(c2.nextState.properties['n-city']?.capturePoints).toBe(20);
    expect(c2.events.some((e) => e.type === 'PROPERTY_CAPTURED')).toBe(true);

    // Turn 3 p1 income now includes the captured city (+3000 total: HQ + factory + city)
    const t3 = passToNextActiveTurn(c2.nextState);
    expect(t3.funds.p1).toBe(fundsBeforeT3 + 3000);
  });

  it('resets capture on move-off, restores it cleanly on UNDO_MOVE, resets on death, and preserves on damage/join', () => {
    const inf = makeUnit({ id: 'inf', type: 'infantry_squad', position: { x: 2, y: 0 }, hp: 60 });
    const infJoiner = makeUnit({
      id: 'inf2',
      type: 'infantry_squad',
      position: { x: 2, y: 1 },
      hp: 50,
    });
    const enemyTank = makeUnit({
      id: 'et',
      type: 'main_battle_tank',
      owner: 'p2',
      position: { x: 3, y: 0 },
    });
    const s0 = startOrders({ inf, inf2: infJoiner, et: enemyTank });

    // Capture partially: 60 HP -> ceil(60/10)=6 -> capturePoints = 14
    const c1 = step(s0, { type: 'CAPTURE_PROPERTY', unitId: 'inf', propertyId: 'n-city' }, CONFIG);
    expect(c1.nextState.properties['n-city']?.capturePoints).toBe(14);

    // Incoming JOIN_UNITS onto capturing unit preserves capturePoints (14)!
    const joined = step(
      c1.nextState,
      { type: 'JOIN_UNITS', sourceUnitId: 'inf2', targetUnitId: 'inf' },
      CONFIG
    );
    expect(joined.ok).toBe(true);
    expect(joined.nextState.properties['n-city']?.capturePoints).toBe(14);

    // Next p1 turn -> move off city -> resets to 20 -> UNDO_MOVE restores exact 14!
    const t2 = passToNextActiveTurn(joined.nextState);
    const movedOff = step(
      t2,
      {
        type: 'MOVE_UNIT',
        unitId: 'inf',
        path: [
          { x: 2, y: 0 },
          { x: 2, y: 1 },
        ],
      },
      CONFIG
    );
    expect(movedOff.ok).toBe(true);
    expect(movedOff.nextState.properties['n-city']?.capturePoints).toBe(20);

    const undone = step(movedOff.nextState, { type: 'UNDO_MOVE' }, CONFIG);
    expect(undone.ok).toBe(true);
    expect(undone.nextState.properties['n-city']?.capturePoints).toBe(14);

    // Enemy attacks capturing infantry:
    // Give inf 10 HP so enemy tank kills it -> capturePoints MUST reset to 20!
    const doomedState: TacticalGameState = {
      ...undone.nextState,
      units: {
        ...undone.nextState.units,
        inf: { ...(undone.nextState.units.inf ?? inf), hp: 10 },
      },
    };
    const eTurn = step(
      step(doomedState, { type: 'END_TURN' }, CONFIG).nextState,
      { type: 'BEGIN_TURN' },
      CONFIG
    );
    const killed = step(
      eTurn.nextState,
      { type: 'ATTACK_UNIT', attackerId: 'et', defenderId: 'inf' },
      CONFIG
    );
    expect(killed.ok).toBe(true);
    expect(killed.nextState.units.inf).toBeUndefined();
    expect(killed.nextState.properties['n-city']?.capturePoints).toBe(20);
  });

  it('rejects invalid CAPTURE_PROPERTY guard cases with strict referential identity', () => {
    const tank = makeUnit({ id: 't1', type: 'main_battle_tank', position: { x: 2, y: 0 } });
    const inf = makeUnit({ id: 'i1', type: 'infantry_squad', position: { x: 2, y: 2 } }); // on non-capturable silo
    const infHome = makeUnit({ id: 'i2', type: 'infantry_squad', position: { x: 0, y: 0 } }); // own HQ
    const enemy = makeUnit({
      id: 'e1',
      type: 'infantry_squad',
      owner: 'p2',
      position: { x: 5, y: 0 },
    });
    const state = startOrders({ t1: tank, i1: inf, i2: infHome, e1: enemy });

    const invalid: readonly TacticalCommand[] = [
      { type: 'CAPTURE_PROPERTY', unitId: 'missing', propertyId: 'n-city' },
      { type: 'CAPTURE_PROPERTY', unitId: 'e1', propertyId: 'p2-hq' },
      { type: 'CAPTURE_PROPERTY', unitId: 't1', propertyId: 'n-city' }, // tank cannot capture
      { type: 'CAPTURE_PROPERTY', unitId: 'i1', propertyId: 'missing' },
      { type: 'CAPTURE_PROPERTY', unitId: 'i1', propertyId: 'n-city' }, // not standing on n-city
      { type: 'CAPTURE_PROPERTY', unitId: 'i1', propertyId: 'silo-1' }, // silo not capturable
      { type: 'CAPTURE_PROPERTY', unitId: 'i2', propertyId: 'p1-hq' }, // already owned
    ];
    for (const cmd of invalid) {
      const res = step(state, cmd, CONFIG);
      expect(res.ok).toBe(false);
      expect(res.nextState).toBe(state);
    }
  });
});

describe('Slice 4: HQ conquest, elimination rules, propertyWinTarget, maxTurns & GAME_OVER lock', () => {
  it('declares immediate GAME_OVER on 2-player HQ capture and rejects all further commands', () => {
    const inf = makeUnit({ id: 'i1', type: 'infantry_squad', position: { x: 5, y: 0 } });
    const e1 = makeUnit({
      id: 'e1',
      type: 'main_battle_tank',
      owner: 'p2',
      position: { x: 4, y: 1 },
    });
    const props = {
      ...defaultProps(),
      'p2-hq': {
        id: 'p2-hq',
        owner: 'p2' as const,
        type: 'hq',
        position: { x: 5, y: 0 },
        capturePoints: 10,
      },
    };
    const state = startOrders({ i1: inf, e1 }, { properties: props });

    const win = step(
      deepFreeze(state),
      { type: 'CAPTURE_PROPERTY', unitId: 'i1', propertyId: 'p2-hq' },
      CONFIG
    );
    expect(win.ok).toBe(true);
    expect(win.nextState.phase).toBe('GAME_OVER');
    expect(win.nextState.winState).toEqual({ isGameOver: true, winner: 'p1' });
    expect(win.nextState.units.e1).toBeUndefined();
    expect(win.nextState.map.tiles[0]?.[5]).toBe('city');
    expect(win.events.some((e) => e.type === 'HQ_CAPTURED')).toBe(true);
    expect(win.events.some((e) => e.type === 'VICTORY_DECLARED')).toBe(true);

    // Matrix check: EVERY command is rejected in GAME_OVER with strict referential identity
    const lockedCmds: readonly TacticalCommand[] = [
      { type: 'BEGIN_TURN' },
      { type: 'END_TURN' },
      { type: 'WAIT_UNIT', unitId: 'i1' },
      { type: 'CAPTURE_PROPERTY', unitId: 'i1', propertyId: 'n-city' },
      { type: 'SURRENDER', playerId: 'p1' },
    ];
    for (const cmd of lockedCmds) {
      const res = step(win.nextState, cmd, CONFIG);
      expect(res.ok).toBe(false);
      expect(res.nextState).toBe(win.nextState);
    }
  });

  it('supports 3-player HQ conquest with both capturer & neutral transfer configs plus surrender neutralization', () => {
    const props3: Readonly<Record<string, TacticalProperty>> = {
      ...defaultProps(),
      'p2-hq': {
        id: 'p2-hq',
        owner: 'p2',
        type: 'hq',
        position: { x: 5, y: 0 },
        capturePoints: 10,
      },
      'p3-hq': {
        id: 'p3-hq',
        owner: 'p3',
        type: 'hq',
        position: { x: 0, y: 4 },
        capturePoints: 20,
      },
      'p3-city': {
        id: 'p3-city',
        owner: 'p3',
        type: 'city',
        position: { x: 1, y: 4 },
        capturePoints: 20,
      },
    };
    const units3 = {
      i1: makeUnit({ id: 'i1', type: 'infantry_squad', owner: 'p1', position: { x: 5, y: 0 } }),
      e2: makeUnit({ id: 'e2', type: 'infantry_squad', owner: 'p2', position: { x: 4, y: 1 } }),
      e3: makeUnit({ id: 'e3', type: 'infantry_squad', owner: 'p3', position: { x: 0, y: 3 } }),
    };

    // Default config: hqCapturePropertyTransfer = 'capturer' -> p1 inherits p2-city & p2-fac
    const sCap = startOrders(units3, { playerOrder: ['p1', 'p2', 'p3'], properties: props3 });
    const afterHq = step(
      sCap,
      { type: 'CAPTURE_PROPERTY', unitId: 'i1', propertyId: 'p2-hq' },
      CONFIG
    );
    expect(afterHq.ok).toBe(true);
    expect(afterHq.nextState.winState.isGameOver).toBe(false);
    expect(afterHq.nextState.eliminatedPlayers).toEqual(['p2']);
    expect(afterHq.nextState.properties['p2-city']?.owner).toBe('p1');
    expect(afterHq.nextState.properties['p2-fac']?.owner).toBe('p1');
    expect(afterHq.nextState.properties['p2-hq']?.type).toBe('city');

    // Surrender by p3 neutralizes p3's properties and declares p1 winner
    const sur = step(afterHq.nextState, { type: 'SURRENDER', playerId: 'p3' }, CONFIG);
    expect(sur.ok).toBe(true);
    expect(sur.nextState.properties['p3-city']?.owner).toBeNull();
    expect(sur.nextState.winState).toEqual({ isGameOver: true, winner: 'p1' });

    // Custom config: hqCapturePropertyTransfer = 'neutral'
    const neutralCfgRes = validateGameConfig({
      rules: { ...CONFIG.rules, hqCapturePropertyTransfer: 'neutral' },
      units: { units: Object.values(CONFIG.units) },
      terrain: { terrain: CONFIG.terrain },
      damageMatrix: {
        damageMatrix: CONFIG.damageMatrix,
        secondaryDamageMatrix: CONFIG.secondaryDamageMatrix,
      },
      factions: { factions: CONFIG.factions },
    });
    expect(neutralCfgRes.ok).toBe(true);
    if (!neutralCfgRes.ok) return;
    const sNeu = startOrders(units3, {
      playerOrder: ['p1', 'p2', 'p3'],
      properties: props3,
      config: neutralCfgRes.config,
    });
    const afterNeu = step(
      sNeu,
      { type: 'CAPTURE_PROPERTY', unitId: 'i1', propertyId: 'p2-hq' },
      neutralCfgRes.config
    );
    expect(afterNeu.ok).toBe(true);
    expect(afterNeu.nextState.properties['p2-city']?.owner).toBeNull();
    expect(afterNeu.nextState.properties['p2-hq']?.owner).toBe('p1');
  });

  it('supports zero_units vs zero_units_and_production elimination, propertyWinTarget, and maxTurns victory', () => {
    // 1. zero_units elimination via combat
    const f15 = makeUnit({ id: 'f15', type: 'air_superiority_fighter', position: { x: 2, y: 1 } });
    const lastEnemy = makeUnit({
      id: 'ej',
      type: 'attack_jet',
      owner: 'p2',
      position: { x: 3, y: 1 },
    });
    const s0 = startOrders({ f15, ej: lastEnemy });
    const kill = step(s0, { type: 'ATTACK_UNIT', attackerId: 'f15', defenderId: 'ej' }, CONFIG);
    expect(kill.ok).toBe(true);
    expect(kill.nextState.winState).toEqual({ isGameOver: true, winner: 'p1' });

    // 2. zero_units_and_production: p2 survives when owning empty factory + enough funds (2000 >= 1000)
    const prodRuleRes = validateGameConfig({
      rules: { ...CONFIG.rules, eliminationRule: 'zero_units_and_production' },
      units: { units: Object.values(CONFIG.units) },
      terrain: { terrain: CONFIG.terrain },
      damageMatrix: {
        damageMatrix: CONFIG.damageMatrix,
        secondaryDamageMatrix: CONFIG.secondaryDamageMatrix,
      },
      factions: { factions: CONFIG.factions },
    });
    expect(prodRuleRes.ok).toBe(true);
    if (!prodRuleRes.ok) return;
    const sProd = startOrders({ f15, ej: lastEnemy }, { config: prodRuleRes.config });
    const killWithFac = step(
      sProd,
      { type: 'ATTACK_UNIT', attackerId: 'f15', defenderId: 'ej' },
      prodRuleRes.config
    );
    expect(killWithFac.ok).toBe(true);
    expect(killWithFac.nextState.winState.isGameOver).toBe(false);

    // 3. propertyWinTarget = 3 -> capturing n-city (3rd property for p1) immediately wins!
    const infCap = makeUnit({ id: 'ic', type: 'infantry_squad', position: { x: 2, y: 0 } });
    const propsTarget = {
      ...defaultProps(),
      'n-city': {
        id: 'n-city',
        owner: null,
        type: 'city',
        position: { x: 2, y: 0 },
        capturePoints: 10,
      },
    };
    const sTarget = startOrders(
      { ic: infCap, ej: lastEnemy },
      { properties: propsTarget, propertyWinTarget: 3 }
    );
    const capWin = step(
      sTarget,
      { type: 'CAPTURE_PROPERTY', unitId: 'ic', propertyId: 'n-city' },
      CONFIG
    );
    expect(capWin.ok).toBe(true);
    expect(capWin.nextState.winState).toEqual({ isGameOver: true, winner: 'p1' });

    // 4. maxTurns = 1 -> wrapping from turn 1 -> turn 2 declares highest-score winner!
    const sLimit = startOrders(
      {
        a1: makeUnit({ id: 'a1', type: 'heavy_tank', owner: 'p1', position: { x: 1, y: 1 } }),
        b1: makeUnit({ id: 'b1', type: 'infantry_squad', owner: 'p2', position: { x: 4, y: 1 } }),
      },
      { maxTurns: 1 }
    );
    expect(computePlayerScore(sLimit, 'p1', CONFIG)).toBeGreaterThan(
      computePlayerScore(sLimit, 'p2', CONFIG)
    );
    const e1 = step(sLimit, { type: 'END_TURN' }, CONFIG);
    const b2 = step(e1.nextState, { type: 'BEGIN_TURN' }, CONFIG);
    const e2 = step(b2.nextState, { type: 'END_TURN' }, CONFIG);
    expect(e2.ok).toBe(true);
    expect(e2.nextState.phase).toBe('GAME_OVER');
    expect(e2.nextState.winState).toEqual({ isGameOver: true, winner: 'p1' });
  });
});

describe('Slice 4: Lossless state serialization & portable match replay bundles', () => {
  it('round-trips a 25-action match state with identical SHA-256 hash and detects tampering/drift', () => {
    const init = createTacticalState(
      {
        seed: 5555,
        luckEnabled: true,
        map: CAPTURE_MAP,
        units: {
          i1: makeUnit({ id: 'i1', type: 'infantry_squad', position: { x: 2, y: 1 } }),
          t1: makeUnit({ id: 't1', type: 'main_battle_tank', position: { x: 1, y: 1 } }),
          e1: makeUnit({ id: 'e1', type: 'ifv', owner: 'p2', position: { x: 3, y: 1 } }),
        },
        properties: defaultProps(),
        startingFunds: { p1: 5000, p2: 5000 },
      },
      CONFIG
    );

    const commands: readonly TacticalCommand[] = [
      { type: 'BEGIN_TURN' },
      { type: 'SET_WEATHER', weather: 'rain' },
      {
        type: 'MOVE_UNIT',
        unitId: 'i1',
        path: [
          { x: 2, y: 1 },
          { x: 2, y: 0 },
        ],
      },
      { type: 'CAPTURE_PROPERTY', unitId: 'i1', propertyId: 'n-city' },
      {
        type: 'MOVE_UNIT',
        unitId: 't1',
        path: [
          { x: 1, y: 1 },
          { x: 2, y: 1 },
        ],
      },
      { type: 'ATTACK_UNIT', attackerId: 't1', defenderId: 'e1' },
      { type: 'PRODUCE_UNIT', factoryId: 'p1-fac', unitType: 'infantry_squad' },
      { type: 'END_TURN' },
      { type: 'BEGIN_TURN' },
      { type: 'WAIT_UNIT', unitId: 'e1' },
      { type: 'END_TURN' },
      { type: 'BEGIN_TURN' },
      { type: 'CAPTURE_PROPERTY', unitId: 'i1', propertyId: 'n-city' },
      { type: 'WAIT_UNIT', unitId: 't1' },
      { type: 'END_TURN' },
      { type: 'BEGIN_TURN' },
      { type: 'END_TURN' },
      { type: 'BEGIN_TURN' },
      { type: 'SET_WEATHER', weather: 'clear' },
      {
        type: 'MOVE_UNIT',
        unitId: 'i1',
        path: [
          { x: 2, y: 0 },
          { x: 3, y: 0 },
        ],
      },
      { type: 'UNDO_MOVE' },
      { type: 'WAIT_UNIT', unitId: 'i1' },
      { type: 'END_TURN' },
      { type: 'BEGIN_TURN' },
      { type: 'END_TURN' },
    ];

    const finalState = commands.reduce<TacticalGameState>((cur, cmd) => {
      const res = step(deepFreeze(cur), cmd, CONFIG);
      expect(res.ok).toBe(true);
      return res.nextState;
    }, init);

    // 1. Lossless state serialization round-trip
    const json = serializeGameState(finalState);
    const restored = deserializeGameState(json, CONFIG);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(hashState(restored.state)).toBe(hashState(finalState));
    expect(restored.state).toEqual(finalState);

    // 2. Portable replay bundle round-trip
    const replayJson = serializeReplay(init, commands, CONFIG);
    const restoredReplay = deserializeReplay(replayJson, CONFIG);
    expect(restoredReplay.ok).toBe(true);
    if (!restoredReplay.ok) return;
    expect(restoredReplay.replayResult.finalHash).toBe(hashState(finalState));
    expect(restoredReplay.commands).toHaveLength(commands.length);

    // 3. Tamper, schema, configHash & invariant rejections (never throw!)
    expect(deserializeGameState('{bad json', CONFIG).ok).toBe(false);
    expect(deserializeGameState('[]', CONFIG).ok).toBe(false);
    expect(
      deserializeGameState(json.replace('"schemaVersion":1', '"schemaVersion":99'), CONFIG).ok
    ).toBe(false);
    expect(deserializeGameState(json.replace(CONFIG.configHash, '0'.repeat(64)), CONFIG).ok).toBe(
      false
    );
    expect(deserializeGameState(json.replace('"turn":4', '"turn":5'), CONFIG).ok).toBe(false);
    expect(deserializeReplay('{bad json', CONFIG).ok).toBe(false);
    expect(deserializeReplay('123', CONFIG).ok).toBe(false);
    expect(deserializeReplay(replayJson.replace('"SET_WEATHER"', '"UNKNOWN_CMD"'), CONFIG).ok).toBe(
      false
    );
    expect(
      deserializeReplay(replayJson.replace('"schemaVersion":1', '"schemaVersion":2'), CONFIG).ok
    ).toBe(false);
    expect(
      deserializeReplay(replayJson.replace(CONFIG.configHash, '0'.repeat(64)), CONFIG).ok
    ).toBe(false);
    expect(
      deserializeReplay(replayJson.replace(hashState(finalState), 'a'.repeat(64)), CONFIG).ok
    ).toBe(false);
    expect(deserializeReplay(replayJson.replace(hashState(init), 'b'.repeat(64)), CONFIG).ok).toBe(
      false
    );
  });

  it('serializes pendingAction + loaded cargo + all replay command types and rejects malformed state invariants', () => {
    const seaMap: TacticalMap = {
      width: 6,
      height: 4,
      tiles: [
        ['hq', 'plain', 'city', 'plain', 'silo', 'sea'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'sea'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'sea'],
        ['plain', 'plain', 'plain', 'plain', 'plain', 'hq'],
      ],
    };
    const props: Readonly<Record<string, TacticalProperty>> = {
      'n-city': {
        id: 'n-city',
        owner: null,
        type: 'city',
        position: { x: 2, y: 0 },
        capturePoints: 10,
      },
      'silo-1': {
        id: 'silo-1',
        owner: null,
        type: 'silo',
        position: { x: 4, y: 0 },
        capturePoints: 20,
        siloSpent: false,
      },
    };
    const init = createTacticalState(
      {
        seed: 7070,
        luckEnabled: false,
        map: seaMap,
        units: {
          i1: makeUnit({ id: 'i1', type: 'infantry_squad', position: { x: 2, y: 0 }, hp: 50 }),
          i2: makeUnit({ id: 'i2', type: 'infantry_squad', position: { x: 2, y: 1 }, hp: 50 }),
          ifv: makeUnit({ id: 'ifv', type: 'ifv', position: { x: 1, y: 1 } }),
          lmtv: makeUnit({ id: 'lmtv', type: 'supply_truck', position: { x: 0, y: 1 } }),
          dry: makeUnit({
            id: 'dry',
            type: 'main_battle_tank',
            position: { x: 0, y: 2 },
            fuel: 10,
          }),
          sub: makeUnit({ id: 'sub', type: 'attack_submarine', position: { x: 5, y: 1 } }),
          f35: makeUnit({ id: 'f35', type: 'stealth_multirole', position: { x: 3, y: 1 } }),
          si: makeUnit({ id: 'si', type: 'infantry_squad', position: { x: 4, y: 0 } }),
          e1: makeUnit({ id: 'e1', type: 'infantry_squad', owner: 'p2', position: { x: 5, y: 3 } }),
        },
        properties: props,
      },
      CONFIG
    );

    const sBeg = step(init, { type: 'BEGIN_TURN' }, CONFIG).nextState;
    const sLoad = step(
      sBeg,
      { type: 'LOAD_UNIT', cargoUnitId: 'i2', transportId: 'ifv' },
      CONFIG
    ).nextState;
    const sPend = step(
      sLoad,
      {
        type: 'MOVE_UNIT',
        unitId: 'i1',
        path: [
          { x: 2, y: 0 },
          { x: 3, y: 0 },
        ],
      },
      CONFIG
    ).nextState;
    const pendJson = serializeGameState(sPend);
    const pendRestored = deserializeGameState(pendJson, CONFIG);
    expect(pendRestored.ok).toBe(true);
    if (pendRestored.ok) {
      expect(pendRestored.state.pendingAction?.interruptedCapture?.priorCapturePoints).toBe(10);
      expect(hashState(pendRestored.state)).toBe(hashState(sPend));
    }

    const fullLog: readonly TacticalCommand[] = [
      { type: 'BEGIN_TURN' },
      {
        type: 'LOAD_UNIT',
        cargoUnitId: 'i2',
        transportId: 'ifv',
        path: [
          { x: 2, y: 1 },
          { x: 1, y: 1 },
        ],
      },
      { type: 'UNLOAD_UNIT', transportId: 'ifv', cargoUnitId: 'i2', destination: { x: 1, y: 2 } },
      { type: 'WAIT_UNIT', unitId: 'ifv' },
      { type: 'SUBMERGE_UNIT', unitId: 'sub' },
      { type: 'ENABLE_STEALTH', unitId: 'f35' },
      { type: 'FIRE_SILO', unitId: 'si', targetCoord: { x: 5, y: 3 } },
      { type: 'END_TURN' },
      { type: 'BEGIN_TURN' },
      { type: 'END_TURN' },
      { type: 'BEGIN_TURN' },
      { type: 'SURFACE_UNIT', unitId: 'sub' },
      { type: 'DISABLE_STEALTH', unitId: 'f35' },
      { type: 'JOIN_UNITS', sourceUnitId: 'i2', targetUnitId: 'i1' },
      {
        type: 'MOVE_UNIT',
        unitId: 'dry',
        path: [
          { x: 0, y: 2 },
          { x: 1, y: 2 },
        ],
      },
      { type: 'WAIT_UNIT', unitId: 'dry' },
      {
        type: 'MOVE_UNIT',
        unitId: 'lmtv',
        path: [
          { x: 0, y: 1 },
          { x: 0, y: 2 },
        ],
      },
      { type: 'SUPPLY_ADJACENT', unitId: 'lmtv' },
      { type: 'SURRENDER', playerId: 'p2' },
    ];
    const bundle = serializeReplay(init, fullLog, CONFIG);
    const verified = deserializeReplay(bundle, CONFIG);
    expect(verified.ok).toBe(true);
    if (verified.ok) expect(verified.replayResult.finalState.winState.winner).toBe('p1');

    const forge = (mutatedState: Record<string, unknown>): string =>
      JSON.stringify({
        schemaVersion: 1,
        configHash: CONFIG.configHash,
        stateHash: 'f'.repeat(64),
        state: mutatedState,
      });

    const baseObj: Record<string, unknown> = { ...sBeg };
    expect(deserializeGameState(forge({ ...baseObj, map: null }), CONFIG).ok).toBe(false);
    expect(
      deserializeGameState(
        forge({ ...baseObj, map: { width: 2, height: 1, tiles: [['mars', 'plain']] } }),
        CONFIG
      ).ok
    ).toBe(false);
    expect(deserializeGameState(forge({ ...baseObj, units: 'bad' }), CONFIG).ok).toBe(false);
    expect(
      deserializeGameState(
        forge({
          ...baseObj,
          units: {
            u1: makeUnit({ id: 'u1', type: 'infantry_squad', position: { x: 1, y: 1 } }),
            u2: makeUnit({ id: 'u2', type: 'infantry_squad', position: { x: 1, y: 1 } }),
          },
        }),
        CONFIG
      ).ok
    ).toBe(false);
    expect(
      deserializeGameState(
        forge({
          ...baseObj,
          units: { u1: makeUnit({ id: 'u1', type: 'ghost_unit', position: { x: 1, y: 1 } }) },
        }),
        CONFIG
      ).ok
    ).toBe(false);
    expect(
      deserializeGameState(
        forge({
          ...baseObj,
          units: {
            u1: makeUnit({
              id: 'u1',
              type: 'ifv',
              position: { x: 1, y: 1 },
              loadedUnitIds: ['missing-cargo'],
            }),
          },
        }),
        CONFIG
      ).ok
    ).toBe(false);
    expect(
      deserializeGameState(
        forge({
          ...baseObj,
          properties: {
            bad: {
              id: 'bad',
              owner: null,
              type: 'city',
              position: { x: 1, y: 1 },
              capturePoints: 0,
            },
          },
        }),
        CONFIG
      ).ok
    ).toBe(false);
    expect(
      deserializeGameState(forge({ ...baseObj, funds: { p1: -10, p2: 0, p3: 0, p4: 0 } }), CONFIG)
        .ok
    ).toBe(false);
    expect(
      deserializeGameState(
        forge({ ...baseObj, activeCoTier: { p1: 'ultra', p2: 'none', p3: 'none', p4: 'none' } }),
        CONFIG
      ).ok
    ).toBe(false);
    expect(
      deserializeGameState(
        forge({ ...baseObj, turn: 0, phase: 'BAD', weather: 'blizzard', playerOrder: ['p1'] }),
        CONFIG
      ).ok
    ).toBe(false);
    expect(
      deserializeGameState(
        JSON.stringify({
          schemaVersion: 1,
          configHash: CONFIG.configHash,
          stateHash: 'short',
          state: baseObj,
        }),
        CONFIG
      ).ok
    ).toBe(false);
    expect(
      deserializeReplay(
        JSON.stringify({
          schemaVersion: 1,
          configHash: CONFIG.configHash,
          initialStateHash: 'a'.repeat(64),
          finalStateHash: 'a'.repeat(64),
          initialState: baseObj,
          commands: 'not-array',
        }),
        CONFIG
      ).ok
    ).toBe(false);
  });
});
