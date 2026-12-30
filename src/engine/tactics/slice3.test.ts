import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { deepFreeze } from '@/test/deepFreeze';
import {
  createTacticalState,
  hashState,
  loadDefaultConfig,
  nextRngFloat,
  nextRngInt,
  previewCombat,
  replay,
  step,
  validateGameConfig,
  type TacticalCommand,
  type TacticalGameConfig,
  type TacticalGameState,
  type TacticalMap,
  type TacticalProperty,
  type TacticalUnit,
} from './index';

const CONFIG = loadDefaultConfig();

const COMBAT_MAP: TacticalMap = {
  width: 8,
  height: 6,
  tiles: [
    ['plain', 'plain', 'forest', 'mountain', 'silo', 'plain', 'sea', 'sea'],
    ['plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'sea', 'sea'],
    ['plain', 'forest', 'plain', 'plain', 'plain', 'plain', 'sea', 'sea'],
    ['plain', 'plain', 'plain', 'mountain', 'plain', 'plain', 'sea', 'sea'],
    ['plain', 'plain', 'plain', 'plain', 'plain', 'plain', 'sea', 'sea'],
    ['hq', 'plain', 'plain', 'plain', 'plain', 'plain', 'sea', 'hq'],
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

function startCombatState(
  units: Readonly<Record<string, TacticalUnit | undefined>>,
  opts: {
    readonly luckEnabled?: boolean;
    readonly fogOfWar?: boolean;
    readonly weather?: string;
    readonly seed?: number;
    readonly config?: TacticalGameConfig;
    readonly properties?: Readonly<Record<string, TacticalProperty | undefined>>;
  } = {}
): TacticalGameState {
  const cfg = opts.config ?? CONFIG;
  const init = createTacticalState(
    {
      seed: opts.seed ?? 4242,
      luckEnabled: opts.luckEnabled ?? true,
      fogOfWar: opts.fogOfWar ?? false,
      weather: opts.weather ?? 'clear',
      map: COMBAT_MAP,
      units,
      properties: opts.properties ?? {
        'silo-1': {
          id: 'silo-1',
          owner: null,
          type: 'silo',
          position: { x: 4, y: 0 },
          capturePoints: 20,
          siloSpent: false,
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

describe('Slice 3: Deterministic PRNG, damage formula, weapons & previewCombat', () => {
  it('generates repeatable deterministic PRNG rolls within bounds without mutation', () => {
    const start = deepFreeze({ seed: 1337, callCount: 0 });
    const f1 = nextRngFloat(start);
    const f2 = nextRngFloat(start);
    expect(f1.value).toBe(f2.value);
    expect(f1.value).toBeGreaterThanOrEqual(0);
    expect(f1.value).toBeLessThan(1);
    expect(f1.nextRngState.callCount).toBe(1);

    const i1 = nextRngInt(f1.nextRngState, 0, 9);
    const i2 = nextRngInt(f1.nextRngState, 0, 9);
    expect(i1.value).toBe(i2.value);
    expect(i1.value).toBeGreaterThanOrEqual(0);
    expect(i1.value).toBeLessThanOrEqual(9);
  });

  it('calculates exact chess-mode damage with visual HP scaling, terrain defense stars, and air terrain immunity', () => {
    const tank = makeUnit({ id: 't1', type: 'main_battle_tank', position: { x: 1, y: 0 } });
    const infPlain = makeUnit({
      id: 'e-plain',
      type: 'infantry_squad',
      owner: 'p2',
      position: { x: 0, y: 0 },
    });
    const infForest = makeUnit({
      id: 'e-for',
      type: 'infantry_squad',
      owner: 'p2',
      position: { x: 2, y: 0 },
    });
    const fighter = makeUnit({
      id: 'f1',
      type: 'air_superiority_fighter',
      position: { x: 2, y: 3 },
    });
    const enemyJetOnMtn = makeUnit({
      id: 'e-jet',
      type: 'attack_jet',
      owner: 'p2',
      position: { x: 3, y: 3 }, // mountain tile!
    });

    const state = startCombatState(
      { t1: tank, 'e-plain': infPlain, 'e-for': infForest, f1: fighter, 'e-jet': enemyJetOnMtn },
      { luckEnabled: false }
    );

    // Tank (75 base vs infantry) on 1★ plain: floor(75 * 1.0 * 0.9) = 67
    const prevPlain = previewCombat(state, CONFIG, 't1', 'e-plain');
    expect(prevPlain.canAttack).toBe(true);
    expect(prevPlain.defenderTerrainStars).toBe(1);
    expect(prevPlain.minAttackerDamage).toBe(67);
    expect(prevPlain.expectedAttackerDamage).toBe(67);
    expect(prevPlain.maxAttackerDamage).toBe(67);
    expect(prevPlain.willCounter).toBe(true);

    // Tank on 2★ forest: floor(75 * 1.0 * 0.8) = 60
    const prevForest = previewCombat(state, CONFIG, 't1', 'e-for');
    expect(prevForest.defenderTerrainStars).toBe(2);
    expect(prevForest.expectedAttackerDamage).toBe(60);

    // Air unit over 4★ Mountain gets 0 terrain stars! Fighter (100 base vs attack_jet) -> 100 damage!
    const prevAir = previewCombat(state, CONFIG, 'f1', 'e-jet');
    expect(prevAir.canAttack).toBe(true);
    expect(prevAir.defenderTerrainStars).toBe(0);
    expect(prevAir.expectedAttackerDamage).toBe(100);
    expect(prevAir.willCounter).toBe(false); // defender dies at 0 HP -> no counter

    // Chess mode execution leaves rngState.callCount at 0
    const res = step(
      deepFreeze(state),
      { type: 'ATTACK_UNIT', attackerId: 't1', defenderId: 'e-plain' },
      CONFIG
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.nextState.rngState.callCount).toBe(0);
    expect(res.nextState.units['e-plain']?.hp).toBe(33);
    expect(res.nextState.units.t1?.hasActed).toBe(true);
    // Defender counterattacked without losing its own next-turn action flag
    expect(res.nextState.units['e-plain']?.hasActed).toBe(false);
  });

  it('switches cleanly from finite-ammo primary to infinite-ammo secondary weapon when dry', () => {
    const tankWet = makeUnit({
      id: 'tw',
      type: 'main_battle_tank',
      position: { x: 1, y: 1 },
      ammo: 1,
    });
    const tankDry = makeUnit({
      id: 'td',
      type: 'main_battle_tank',
      position: { x: 3, y: 1 },
      ammo: 0,
    });
    const eTank1 = makeUnit({
      id: 'et1',
      type: 'main_battle_tank',
      owner: 'p2',
      position: { x: 2, y: 1 },
    });
    const eTank2 = makeUnit({
      id: 'et2',
      type: 'main_battle_tank',
      owner: 'p2',
      position: { x: 4, y: 1 },
    });
    const dryArt = makeUnit({
      id: 'art0',
      type: 'sp_artillery',
      position: { x: 0, y: 1 },
      ammo: 0,
    });

    const state = startCombatState(
      { tw: tankWet, td: tankDry, et1: eTank1, et2: eTank2, art0: dryArt },
      { luckEnabled: false }
    );

    // Tank with 1 ammo uses primary (55 base) and decrements ammo to 0
    expect(previewCombat(state, CONFIG, 'tw', 'et1').attackerWeapon).toBe('primary');
    const shot1 = step(state, { type: 'ATTACK_UNIT', attackerId: 'tw', defenderId: 'et1' }, CONFIG);
    expect(shot1.ok).toBe(true);
    expect(shot1.nextState.units.tw?.ammo).toBe(0);

    // Tank with 0 ammo falls back to secondary coax MG (6 base vs tank) with 0 ammo spent
    const prevDry = previewCombat(shot1.nextState, CONFIG, 'td', 'et2');
    expect(prevDry.canAttack).toBe(true);
    expect(prevDry.attackerWeapon).toBe('secondary');
    expect(prevDry.expectedAttackerDamage).toBe(Math.floor(6 * 0.9));

    // Artillery with 0 ammo and no secondary cannot attack
    const prevArt = previewCombat(state, CONFIG, 'art0', 'et1');
    expect(prevArt.canAttack).toBe(false);
  });

  it('supports exact HP scaling, flat terrain stars, active CO multipliers, and custom weather combat modifiers', () => {
    const customRes = validateGameConfig({
      rules: {
        ...CONFIG.rules,
        combat: {
          ...CONFIG.rules.combat,
          hpScalingMode: 'exact',
          terrainDefenseScalesWithHp: false,
        },
      },
      units: { units: Object.values(CONFIG.units) },
      terrain: { terrain: CONFIG.terrain },
      damageMatrix: {
        damageMatrix: CONFIG.damageMatrix,
        secondaryDamageMatrix: CONFIG.secondaryDamageMatrix,
      },
      factions: { factions: CONFIG.factions },
      weather: {
        defaultWeather: 'storm',
        weather: {
          storm: {
            label: 'Storm',
            visionModifier: -1,
            fuelBurnMultiplier: 1,
            attackMultiplier: 1.2,
            defenseMultiplier: 1.0,
            indirectRangeModifier: -1,
            moveCostMultipliers: {},
            terrainMoveOverrides: {},
          },
        },
      },
    });
    expect(customRes.ok).toBe(true);
    if (!customRes.ok) return;
    const cfg = customRes.config;

    const art = makeUnit({ id: 'art', type: 'sp_artillery', position: { x: 0, y: 1 } }); // range [2,3] -> [2,2] in storm!
    const eFar = makeUnit({
      id: 'ef',
      type: 'infantry_squad',
      owner: 'p2',
      position: { x: 3, y: 1 },
    }); // dist 3 -> out of range!
    const eMid = makeUnit({
      id: 'em',
      type: 'infantry_squad',
      owner: 'p2',
      position: { x: 2, y: 1 },
      hp: 50,
    }); // dist 2 -> in range!
    const baseState = startCombatState(
      { art, ef: eFar, em: eMid },
      { luckEnabled: false, weather: 'storm', config: cfg }
    );
    const boostedState: TacticalGameState = {
      ...baseState,
      activeCoTier: { ...baseState.activeCoTier, p1: 'super', p2: 'power' },
    };

    expect(previewCombat(boostedState, cfg, 'art', 'ef').canAttack).toBe(false);
    const prevMid = previewCombat(boostedState, cfg, 'art', 'em');
    expect(prevMid.canAttack).toBe(true);
    expect(prevMid.willCounter).toBe(false);
    // Super CO (1.3) * Storm (1.2) = 1.56 attack; Power CO (1.1) + flat 1★ plain (10) = 120 -> defFactor 0.8
    expect(prevMid.expectedAttackerDamage).toBe(Math.floor(90 * 1.3 * 1.2 * 0.8));

    // Reject invalid secondaryDamageMatrix & malformed damageMatrix in configLoader
    const badSec = validateGameConfig({
      rules: CONFIG.rules,
      units: { units: Object.values(CONFIG.units) },
      terrain: { terrain: CONFIG.terrain },
      damageMatrix: {
        damageMatrix: CONFIG.damageMatrix,
        secondaryDamageMatrix: {
          ghost_unit: { infantry_squad: 10 },
          main_battle_tank: 'bad-row',
        },
      },
      factions: { factions: CONFIG.factions },
    });
    expect(badSec.ok).toBe(false);

    const badSecNonObj = validateGameConfig({
      rules: CONFIG.rules,
      units: { units: Object.values(CONFIG.units) },
      terrain: { terrain: CONFIG.terrain },
      damageMatrix: {
        damageMatrix: CONFIG.damageMatrix,
        secondaryDamageMatrix: 'not-an-object',
      },
      factions: { factions: CONFIG.factions },
    });
    expect(badSecNonObj.ok).toBe(false);

    const missingMatrix = validateGameConfig({
      rules: CONFIG.rules,
      units: { units: Object.values(CONFIG.units) },
      terrain: { terrain: CONFIG.terrain },
      damageMatrix: null,
      factions: { factions: CONFIG.factions },
    });
    expect(missingMatrix.ok).toBe(false);
  });
});

describe('Slice 3: Counterattacks, indirect move-or-fire, stealth/sub targeting, nested destruction & silos', () => {
  it('enforces indirect no-counterattack and canMoveAndFire while allowing direct move-then-attack', () => {
    const art = makeUnit({ id: 'art', type: 'sp_artillery', position: { x: 0, y: 1 } });
    const tank = makeUnit({ id: 'tank', type: 'main_battle_tank', position: { x: 1, y: 4 } });
    const enemy = makeUnit({
      id: 'e1',
      type: 'main_battle_tank',
      owner: 'p2',
      position: { x: 2, y: 1 },
    });
    const enemySouth = makeUnit({
      id: 'e2',
      type: 'infantry_squad',
      owner: 'p2',
      position: { x: 3, y: 4 },
    });
    const state = startCombatState(
      { art, tank, e1: enemy, e2: enemySouth },
      { luckEnabled: false }
    );

    // Artillery moves 1 tile -> cannot fire after moving (canMoveAndFire: false)
    const artMoved = step(
      state,
      {
        type: 'MOVE_UNIT',
        unitId: 'art',
        path: [
          { x: 0, y: 1 },
          { x: 0, y: 2 },
        ],
      },
      CONFIG
    );
    expect(artMoved.ok).toBe(true);
    const artBlocked = step(
      artMoved.nextState,
      { type: 'ATTACK_UNIT', attackerId: 'art', defenderId: 'e1' },
      CONFIG
    );
    expect(artBlocked.ok).toBe(false);
    expect(artBlocked.nextState).toBe(artMoved.nextState);

    // Undo artillery move -> fire stationary -> NO counterattack!
    const artUndo = step(artMoved.nextState, { type: 'UNDO_MOVE' }, CONFIG);
    const artShot = step(
      artUndo.nextState,
      { type: 'ATTACK_UNIT', attackerId: 'art', defenderId: 'e1' },
      CONFIG
    );
    expect(artShot.ok).toBe(true);
    expect(artShot.nextState.units.art?.hp).toBe(100);
    expect(artShot.nextState.units.e1?.hp).toBeLessThan(100);

    // Direct tank moves adjacent to enemySouth and attacks immediately via pendingAction!
    const tankMoved = step(
      artShot.nextState,
      {
        type: 'MOVE_UNIT',
        unitId: 'tank',
        path: [
          { x: 1, y: 4 },
          { x: 2, y: 4 },
        ],
      },
      CONFIG
    );
    const tankShot = step(
      tankMoved.nextState,
      { type: 'ATTACK_UNIT', attackerId: 'tank', defenderId: 'e2' },
      CONFIG
    );
    expect(tankShot.ok).toBe(true);
    expect(tankShot.nextState.pendingAction).toBeNull();
    expect(tankShot.nextState.units.tank?.hasActed).toBe(true);
  });

  it('enforces config-driven canTargetSubmerged & canTargetStealthed rules', () => {
    const ddg = makeUnit({ id: 'ddg', type: 'guided_destroyer', position: { x: 6, y: 1 } });
    const copter = makeUnit({ id: 'cop', type: 'attack_copter', position: { x: 6, y: 0 } });
    const f15 = makeUnit({ id: 'f15', type: 'air_superiority_fighter', position: { x: 2, y: 1 } });
    const inf = makeUnit({ id: 'inf', type: 'infantry_squad', position: { x: 3, y: 2 } });
    const eSub = makeUnit({
      id: 'esub',
      type: 'attack_submarine',
      owner: 'p2',
      position: { x: 7, y: 1 },
      isSubmerged: true,
    });
    const eF35 = makeUnit({
      id: 'ef35',
      type: 'stealth_multirole',
      owner: 'p2',
      position: { x: 3, y: 1 },
      isStealthed: true,
    });
    const farSub = makeUnit({
      id: 'efar',
      type: 'attack_submarine',
      owner: 'p2',
      position: { x: 7, y: 4 },
      isSubmerged: true,
    });

    const state = startCombatState(
      { ddg, cop: copter, f15, inf, esub: eSub, ef35: eF35, efar: farSub },
      { luckEnabled: false }
    );

    // Adjacent submerged sub: Destroyer CAN target, Copter CANNOT
    expect(previewCombat(state, CONFIG, 'ddg', 'esub').canAttack).toBe(true);
    expect(previewCombat(state, CONFIG, 'cop', 'esub').canAttack).toBe(false);

    // Adjacent stealthed F-35: F-15EX CAN target, Infantry CANNOT
    expect(previewCombat(state, CONFIG, 'f15', 'ef35').canAttack).toBe(true);
    expect(previewCombat(state, CONFIG, 'inf', 'ef35').canAttack).toBe(false);

    // Unspotted submerged sub (dist > 1) cannot be targeted
    expect(previewCombat(state, CONFIG, 'ddg', 'efar').canAttack).toBe(false);
  });

  it('recursively destroys nested cargo on carrier kill, kills attacker on lethal counter, and charges funds-based CO energy', () => {
    const f15 = makeUnit({ id: 'f15', type: 'air_superiority_fighter', position: { x: 2, y: 2 } });
    const eOsprey = makeUnit({
      id: 'e-osp',
      type: 'heavy_tiltrotor',
      owner: 'p2',
      position: { x: 3, y: 2 },
      hp: 80,
      loadedUnitIds: ['e-ifv'],
    });
    const eIfv = makeUnit({
      id: 'e-ifv',
      type: 'ifv',
      owner: 'p2',
      position: { x: 3, y: 2 },
      isLoaded: true,
      loadedUnitIds: ['e-inf'],
    });
    const eInf = makeUnit({
      id: 'e-inf',
      type: 'infantry_squad',
      owner: 'p2',
      position: { x: 3, y: 2 },
      isLoaded: true,
    });
    const weakInf = makeUnit({
      id: 'winf',
      type: 'infantry_squad',
      position: { x: 1, y: 4 },
      hp: 10,
    });
    const strongTank = makeUnit({
      id: 'stank',
      type: 'heavy_tank',
      owner: 'p2',
      position: { x: 2, y: 4 },
    });

    const state = startCombatState(
      {
        f15,
        'e-osp': eOsprey,
        'e-ifv': eIfv,
        'e-inf': eInf,
        winf: weakInf,
        stank: strongTank,
      },
      { luckEnabled: false }
    );

    // F-15 destroys Osprey -> Osprey + Bradley + Infantry ALL destroyed!
    const kill = step(
      deepFreeze(state),
      { type: 'ATTACK_UNIT', attackerId: 'f15', defenderId: 'e-osp' },
      CONFIG
    );
    expect(kill.ok).toBe(true);
    if (!kill.ok) return;
    expect(kill.nextState.units['e-osp']).toBeUndefined();
    expect(kill.nextState.units['e-ifv']).toBeUndefined();
    expect(kill.nextState.units['e-inf']).toBeUndefined();
    expect(kill.events.filter((e) => e.type === 'UNIT_DESTROYED')).toHaveLength(3);
    // Funds-based CO energy: 80 HP of 9000G Osprey = 7200G / 900 = 8 defender energy, 4 attacker energy
    expect(kill.nextState.coEnergy.p2).toBe(8);
    expect(kill.nextState.coEnergy.p1).toBe(4);
    expect(kill.events.some((e) => e.type === 'CO_ENERGY_UPDATED')).toBe(true);

    // 10 HP Infantry attacks full Heavy Tank -> survives initial strike? Tank counter kills Infantry!
    const suicide = step(
      kill.nextState,
      { type: 'ATTACK_UNIT', attackerId: 'winf', defenderId: 'stank' },
      CONFIG
    );
    expect(suicide.ok).toBe(true);
    expect(suicide.nextState.units.winf).toBeUndefined();
    expect(
      suicide.events.some((e) => e.type === 'UNIT_DESTROYED' && e.payload.unitId === 'winf')
    ).toBe(true);
  });

  it('executes FIRE_SILO after moving onto a silo, hits all domains non-lethally down to 10 HP, and prevents refiring', () => {
    const inf = makeUnit({ id: 'inf', type: 'infantry_squad', position: { x: 4, y: 1 } });
    const tank = makeUnit({ id: 'tank', type: 'main_battle_tank', position: { x: 5, y: 0 } });
    const friendlyInBlast = makeUnit({
      id: 'ally',
      type: 'main_battle_tank',
      position: { x: 5, y: 3 },
      hp: 25,
    });
    const enemyInBlast = makeUnit({
      id: 'e1',
      type: 'attack_jet',
      owner: 'p2',
      position: { x: 6, y: 3 },
      hp: 100,
    });
    const criticalEnemy = makeUnit({
      id: 'e2',
      type: 'infantry_squad',
      owner: 'p2',
      position: { x: 5, y: 4 },
      hp: 5,
    });
    const outsideBlast = makeUnit({
      id: 'e3',
      type: 'main_battle_tank',
      owner: 'p2',
      position: { x: 0, y: 5 },
      hp: 100,
    });

    const state = startCombatState({
      inf,
      tank,
      ally: friendlyInBlast,
      e1: enemyInBlast,
      e2: criticalEnemy,
      e3: outsideBlast,
    });

    // Reject non-capturer or firing off-silo or out-of-bounds
    expect(
      step(state, { type: 'FIRE_SILO', unitId: 'inf', targetCoord: { x: 5, y: 3 } }, CONFIG).ok
    ).toBe(false);
    expect(
      step(state, { type: 'FIRE_SILO', unitId: 'tank', targetCoord: { x: 5, y: 3 } }, CONFIG).ok
    ).toBe(false);

    // Move infantry onto silo (4,0) and fire at (5,3)
    const moved = step(
      deepFreeze(state),
      {
        type: 'MOVE_UNIT',
        unitId: 'inf',
        path: [
          { x: 4, y: 1 },
          { x: 4, y: 0 },
        ],
      },
      CONFIG
    );
    expect(moved.ok).toBe(true);
    expect(
      step(
        moved.nextState,
        { type: 'FIRE_SILO', unitId: 'inf', targetCoord: { x: 99, y: 0 } },
        CONFIG
      ).ok
    ).toBe(false);

    const fired = step(
      deepFreeze(moved.nextState),
      { type: 'FIRE_SILO', unitId: 'inf', targetCoord: { x: 5, y: 3 } },
      CONFIG
    );
    expect(fired.ok).toBe(true);
    if (!fired.ok) return;
    expect(fired.nextState.properties['silo-1']?.siloSpent).toBe(true);
    expect(fired.nextState.units.inf?.hasActed).toBe(true);
    expect(fired.nextState.units.ally?.hp).toBe(10); // 25 - 30 clamped to 10 (non-lethal)
    expect(fired.nextState.units.e1?.hp).toBe(70); // air unit in blast hit for 30
    expect(fired.nextState.units.e2?.hp).toBe(5); // 5 HP unit not healed up to 10!
    expect(fired.nextState.units.e3?.hp).toBe(100); // outside radius 2 untouched
    expect(fired.events.some((e) => e.type === 'SILO_FIRED')).toBe(true);

    // Next turn: refiring spent silo is rejected
    const nextP1 = step(
      step(
        step(
          step(fired.nextState, { type: 'END_TURN' }, CONFIG).nextState,
          { type: 'BEGIN_TURN' },
          CONFIG
        ).nextState,
        { type: 'END_TURN' },
        CONFIG
      ).nextState,
      { type: 'BEGIN_TURN' },
      CONFIG
    );
    expect(
      step(
        nextP1.nextState,
        { type: 'FIRE_SILO', unitId: 'inf', targetCoord: { x: 5, y: 3 } },
        CONFIG
      ).ok
    ).toBe(false);
  });

  it('rejects invalid ATTACK_UNIT & FIRE_SILO guard conditions with strict referential identity', () => {
    const truck = makeUnit({ id: 'tr', type: 'supply_truck', position: { x: 1, y: 1 } });
    const tank = makeUnit({ id: 't1', type: 'main_battle_tank', position: { x: 2, y: 1 } });
    const loadedInf = makeUnit({
      id: 'l-inf',
      type: 'infantry_squad',
      position: { x: 1, y: 1 },
      isLoaded: true,
    });
    const enemy = makeUnit({
      id: 'e1',
      type: 'infantry_squad',
      owner: 'p2',
      position: { x: 3, y: 1 },
    });
    const enemyTank = makeUnit({
      id: 'et',
      type: 'main_battle_tank',
      owner: 'p2',
      position: { x: 2, y: 3 },
    });
    const baseState = startCombatState(
      {
        tr: { ...truck, loadedUnitIds: ['l-inf'] },
        t1: tank,
        'l-inf': loadedInf,
        e1: enemy,
        et: enemyTank,
      },
      { luckEnabled: false }
    );
    const state: TacticalGameState = {
      ...baseState,
      activeCoTier: { ...baseState.activeCoTier, p1: 'power', p2: 'super' },
    };

    const invalidCmds: readonly TacticalCommand[] = [
      { type: 'ATTACK_UNIT', attackerId: 'missing', defenderId: 'e1' },
      { type: 'ATTACK_UNIT', attackerId: 't1', defenderId: 'missing' },
      { type: 'ATTACK_UNIT', attackerId: 'l-inf', defenderId: 'e1' },
      { type: 'ATTACK_UNIT', attackerId: 't1', defenderId: 'tr' },
      { type: 'ATTACK_UNIT', attackerId: 'e1', defenderId: 't1' },
      { type: 'ATTACK_UNIT', attackerId: 'tr', defenderId: 'e1' },
      { type: 'ATTACK_UNIT', attackerId: 't1', defenderId: 'et' },
      { type: 'FIRE_SILO', unitId: 'missing', targetCoord: { x: 1, y: 1 } },
      { type: 'FIRE_SILO', unitId: 'e1', targetCoord: { x: 1, y: 1 } },
      { type: 'FIRE_SILO', unitId: 'l-inf', targetCoord: { x: 1, y: 1 } },
    ];
    for (const cmd of invalidCmds) {
      const res = step(state, cmd, CONFIG);
      expect(res.ok).toBe(false);
      expect(res.nextState).toBe(state);
    }

    const shot = step(state, { type: 'ATTACK_UNIT', attackerId: 't1', defenderId: 'e1' }, CONFIG);
    expect(shot.ok).toBe(true);
    const secondShot = step(
      shot.nextState,
      { type: 'ATTACK_UNIT', attackerId: 't1', defenderId: 'e1' },
      CONFIG
    );
    expect(secondShot.ok).toBe(false);
    expect(secondShot.nextState).toBe(shot.nextState);
  });
});

describe('Slice 3: Preview immutability (1,000x), property bounds & deterministic combat replay', () => {
  it('previewCombat executed 1,000 times on frozen state yields identical output with zero PRNG drift', () => {
    const state = deepFreeze(
      startCombatState({
        t1: makeUnit({ id: 't1', type: 'main_battle_tank', position: { x: 1, y: 1 } }),
        e1: makeUnit({ id: 'e1', type: 'ifv', owner: 'p2', position: { x: 2, y: 1 } }),
      })
    );
    const baseline = previewCombat(state, CONFIG, 't1', 'e1');
    expect(baseline.canAttack).toBe(true);
    for (let i = 0; i < 1000; i += 1) {
      expect(previewCombat(state, CONFIG, 't1', 'e1')).toEqual(baseline);
    }
    expect(state.rngState.callCount).toBe(0);
  });

  it('guarantees actual strike damage stays within [preview.min, preview.max] and invariants hold across randomized combats', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100000 }),
        fc.integer({ min: 10, max: 100 }),
        fc.integer({ min: 10, max: 100 }),
        (seed, atkHp, defHp) => {
          const s = startCombatState(
            {
              a: makeUnit({
                id: 'a',
                type: 'main_battle_tank',
                position: { x: 1, y: 1 },
                hp: atkHp,
              }),
              d: makeUnit({
                id: 'd',
                type: 'ifv',
                owner: 'p2',
                position: { x: 2, y: 1 },
                hp: defHp,
              }),
            },
            { seed, luckEnabled: true }
          );
          const prev = previewCombat(s, CONFIG, 'a', 'd');
          expect(prev.canAttack).toBe(true);
          expect(prev.minAttackerDamage).toBeLessThanOrEqual(prev.expectedAttackerDamage);
          expect(prev.expectedAttackerDamage).toBeLessThanOrEqual(prev.maxAttackerDamage);

          const res = step(s, { type: 'ATTACK_UNIT', attackerId: 'a', defenderId: 'd' }, CONFIG);
          expect(res.ok).toBe(true);
          if (!res.ok) return;
          const strikeEvt = res.events.find(
            (e) => e.type === 'UNIT_DAMAGED' && e.payload.isCounter === false
          );
          const actualDmg = Number(strikeEvt?.payload.damage ?? 0);
          expect(actualDmg).toBeGreaterThanOrEqual(Math.min(defHp, prev.minAttackerDamage));
          expect(actualDmg).toBeLessThanOrEqual(Math.min(defHp, prev.maxAttackerDamage));
          expect(res.nextState.coEnergy.p1).toBeGreaterThanOrEqual(0);
          expect(res.nextState.coEnergy.p2).toBeGreaterThanOrEqual(0);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('replays a deterministic combat + silo sequence with bit-for-bit identical HP, RNG cursor, and SHA-256 hash', () => {
    const init = createTacticalState(
      {
        seed: 987654,
        luckEnabled: true,
        map: COMBAT_MAP,
        units: {
          t1: makeUnit({ id: 't1', type: 'main_battle_tank', position: { x: 1, y: 1 } }),
          art: makeUnit({ id: 'art', type: 'sp_artillery', position: { x: 0, y: 2 } }),
          inf: makeUnit({ id: 'inf', type: 'infantry_squad', position: { x: 4, y: 0 } }),
          e1: makeUnit({ id: 'e1', type: 'heavy_tank', owner: 'p2', position: { x: 2, y: 1 } }),
          e2: makeUnit({ id: 'e2', type: 'ifv', owner: 'p2', position: { x: 2, y: 2 } }),
        },
        properties: {
          'silo-1': {
            id: 'silo-1',
            owner: null,
            type: 'silo',
            position: { x: 4, y: 0 },
            capturePoints: 20,
            siloSpent: false,
          },
        },
      },
      CONFIG
    );

    const log: readonly TacticalCommand[] = [
      { type: 'BEGIN_TURN' },
      { type: 'ATTACK_UNIT', attackerId: 'art', defenderId: 'e2' },
      { type: 'ATTACK_UNIT', attackerId: 't1', defenderId: 'e1' },
      { type: 'FIRE_SILO', unitId: 'inf', targetCoord: { x: 2, y: 1 } },
      { type: 'END_TURN' },
      { type: 'BEGIN_TURN' },
    ];

    const r1 = replay(deepFreeze(init), log, CONFIG);
    const r2 = replay(deepFreeze(init), log, CONFIG);
    expect(r1.isValid).toBe(true);
    expect(r1.mismatches).toEqual([]);
    expect(r1.finalHash).toBe(r2.finalHash);
    expect(r1.finalHash).toBe(hashState(r1.finalState));
    expect(r1.finalState.rngState.callCount).toBe(3); // 1 art strike + 1 tank strike + 1 heavy_tank counter
    expect(r1.finalState.units.e1?.hp).toBe(r2.finalState.units.e1?.hp);
  });
});
