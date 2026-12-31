import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { deepFreeze } from '@/test/deepFreeze';
import {
  canLoadCargo,
  CARDINAL_DELTAS,
  createTacticalState,
  deserializeGameState,
  findShortestPath,
  getEffectiveMoveCost,
  getReachableTiles,
  hashState,
  loadDefaultConfig,
  manhattanDistance,
  previewCombat,
  replay,
  serializeGameState,
  step,
  type Coordinates,
  type PlayerId,
  type TacticalCommand,
  type TacticalGameConfig,
  type TacticalGameState,
  type TacticalMap,
  type TacticalProperty,
  type TacticalUnit,
} from './index';

const CONFIG = loadDefaultConfig();

const ALL_19_COMMAND_TYPES = [
  'BEGIN_TURN',
  'END_TURN',
  'PRODUCE_UNIT',
  'MOVE_UNIT',
  'UNDO_MOVE',
  'WAIT_UNIT',
  'ATTACK_UNIT',
  'CAPTURE_PROPERTY',
  'SUPPLY_ADJACENT',
  'LOAD_UNIT',
  'UNLOAD_UNIT',
  'JOIN_UNITS',
  'SUBMERGE_UNIT',
  'SURFACE_UNIT',
  'ENABLE_STEALTH',
  'DISABLE_STEALTH',
  'SET_WEATHER',
  'FIRE_SILO',
  'SURRENDER',
] as const satisfies readonly TacticalCommand['type'][];

function makeUnit(
  id: string,
  owner: PlayerId,
  type: string,
  position: Coordinates,
  overrides: Partial<TacticalUnit> = {}
): TacticalUnit {
  const spec = CONFIG.units[type];
  if (!spec) throw new Error(`Unknown unit type in fuzz fixture: ${type}`);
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

function makeProp(
  id: string,
  type: string,
  owner: PlayerId | null,
  position: Coordinates
): TacticalProperty {
  return {
    id,
    type,
    owner,
    position,
    capturePoints: CONFIG.rules.capturePointsMax,
    ...(type === 'silo' ? { siloSpent: false } : {}),
  };
}

function buildRichFuzzInitialState(
  seed: number,
  fogOfWar: boolean,
  luckEnabled: boolean
): TacticalGameState {
  const map: TacticalMap = {
    width: 8,
    height: 6,
    tiles: [
      ['hq', 'factory', 'road', 'city', 'shoal', 'sea', 'port', 'hq'],
      ['airport', 'road', 'plain', 'silo', 'shoal', 'sea', 'reef', 'factory'],
      ['port', 'shoal', 'forest', 'road', 'bridge', 'bridge', 'road', 'airport'],
      ['sea', 'shoal', 'plain', 'plain', 'mountain', 'plain', 'city', 'plain'],
      ['sea', 'sea', 'shoal', 'plain', 'plain', 'forest', 'plain', 'plain'],
      ['sea', 'reef', 'sea', 'shoal', 'plain', 'city', 'plain', 'plain'],
    ],
  };

  const properties: Record<string, TacticalProperty> = {
    p1_hq: makeProp('p1_hq', 'hq', 'p1', { x: 0, y: 0 }),
    p1_fac: makeProp('p1_fac', 'factory', 'p1', { x: 1, y: 0 }),
    p1_air: makeProp('p1_air', 'airport', 'p1', { x: 0, y: 1 }),
    p1_port: makeProp('p1_port', 'port', 'p1', { x: 0, y: 2 }),
    n_city_1: makeProp('n_city_1', 'city', null, { x: 3, y: 0 }),
    n_silo: makeProp('n_silo', 'silo', null, { x: 3, y: 1 }),
    n_city_2: makeProp('n_city_2', 'city', null, { x: 6, y: 3 }),
    n_city_3: makeProp('n_city_3', 'city', null, { x: 5, y: 5 }),
    p2_port: makeProp('p2_port', 'port', 'p2', { x: 6, y: 0 }),
    p2_hq: makeProp('p2_hq', 'hq', 'p2', { x: 7, y: 0 }),
    p2_fac: makeProp('p2_fac', 'factory', 'p2', { x: 7, y: 1 }),
    p2_air: makeProp('p2_air', 'airport', 'p2', { x: 7, y: 2 }),
  };

  const units: Record<string, TacticalUnit> = {
    p1_inf_a: makeUnit('p1_inf_a', 'p1', 'infantry_squad', { x: 3, y: 0 }, { hp: 60 }),
    p1_inf_b: makeUnit('p1_inf_b', 'p1', 'infantry_squad', { x: 3, y: 1 }, { hp: 60 }),
    p1_inf_c: makeUnit('p1_inf_c', 'p1', 'infantry_squad', { x: 2, y: 1 }, { hp: 60 }),
    p1_ifv: makeUnit('p1_ifv', 'p1', 'ifv', { x: 2, y: 2 }),
    p1_truck: makeUnit('p1_truck', 'p1', 'supply_truck', { x: 1, y: 0 }),
    p1_tank: makeUnit('p1_tank', 'p1', 'main_battle_tank', { x: 4, y: 2 }, { fuel: 25, ammo: 3 }),
    p1_stealth: makeUnit('p1_stealth', 'p1', 'stealth_multirole', { x: 2, y: 3 }),
    p1_sub: makeUnit('p1_sub', 'p1', 'attack_submarine', { x: 1, y: 4 }),
    p1_lander: makeUnit('p1_lander', 'p1', 'amphibious_lander', { x: 1, y: 2 }),
    p2_inf_a: makeUnit('p2_inf_a', 'p2', 'infantry_squad', { x: 5, y: 3 }, { hp: 50 }),
    p2_inf_b: makeUnit('p2_inf_b', 'p2', 'infantry_squad', { x: 6, y: 4 }, { hp: 50 }),
    p2_tank: makeUnit('p2_tank', 'p2', 'main_battle_tank', { x: 5, y: 2 }),
    p2_ddg: makeUnit('p2_ddg', 'p2', 'guided_destroyer', { x: 5, y: 1 }),
    p2_stealth: makeUnit('p2_stealth', 'p2', 'stealth_multirole', { x: 6, y: 2 }),
    p2_sub: makeUnit('p2_sub', 'p2', 'attack_submarine', { x: 5, y: 0 }),
    p2_truck: makeUnit('p2_truck', 'p2', 'supply_truck', { x: 6, y: 3 }, { fuel: 40 }),
  };

  return createTacticalState(
    {
      seed,
      playerOrder: ['p1', 'p2'],
      fogOfWar,
      luckEnabled,
      map,
      properties,
      units,
      startingFunds: { p1: 12000, p2: 12000 },
    },
    CONFIG
  );
}

function assertTacticalInvariants(state: TacticalGameState, config: TacticalGameConfig): void {
  const occupiedCoords = new Set<string>();
  const parentCount = new Map<string, number>();

  for (const playerId of ['p1', 'p2', 'p3', 'p4'] as const) {
    const funds = state.funds[playerId];
    expect(Number.isFinite(funds)).toBe(true);
    expect(funds).toBeGreaterThanOrEqual(0);
  }

  for (const unit of Object.values(state.units)) {
    if (!unit) continue;
    const spec = config.units[unit.type];
    expect(spec).toBeDefined();
    if (!spec) continue;

    expect(unit.hp).toBeGreaterThan(0);
    expect(unit.hp).toBeLessThanOrEqual(config.rules.hpMax);
    expect(unit.fuel).toBeGreaterThanOrEqual(0);
    expect(unit.fuel).toBeLessThanOrEqual(spec.maxFuel);
    if (spec.maxAmmo < 0) {
      expect(unit.ammo).toBe(spec.maxAmmo);
    } else {
      expect(unit.ammo).toBeGreaterThanOrEqual(0);
      expect(unit.ammo).toBeLessThanOrEqual(spec.maxAmmo);
    }

    expect(unit.position.x).toBeGreaterThanOrEqual(0);
    expect(unit.position.y).toBeGreaterThanOrEqual(0);
    expect(unit.position.x).toBeLessThan(state.map.width);
    expect(unit.position.y).toBeLessThan(state.map.height);

    if (!unit.isLoaded) {
      const key = `${unit.position.x},${unit.position.y}`;
      expect(occupiedCoords.has(key)).toBe(false);
      occupiedCoords.add(key);
    }

    const seenChildren = new Set<string>();
    for (const childId of unit.loadedUnitIds) {
      expect(seenChildren.has(childId)).toBe(false);
      seenChildren.add(childId);

      const child = state.units[childId];
      expect(child).toBeDefined();
      if (!child) continue;
      expect(child.isLoaded).toBe(true);
      expect(child.owner).toBe(unit.owner);
      expect(child.position).toEqual(unit.position);
      parentCount.set(childId, (parentCount.get(childId) ?? 0) + 1);
    }
  }

  // Every loaded unit has exactly one live parent, and containment has no cycles or excessive nesting.
  for (const unit of Object.values(state.units)) {
    if (!unit) continue;
    if (unit.isLoaded) {
      expect(parentCount.get(unit.id)).toBe(1);
    } else {
      expect(parentCount.get(unit.id) ?? 0).toBe(0);
    }

    const measureDepth = (uid: string, visited: ReadonlySet<string>): number => {
      expect(visited.has(uid)).toBe(false);
      const node = state.units[uid];
      if (!node || node.loadedUnitIds.length === 0) return 0;
      const nextVisited = new Set([...visited, uid]);
      return (
        1 + Math.max(...node.loadedUnitIds.map((childId) => measureDepth(childId, nextVisited)))
      );
    };
    const depth = measureDepth(unit.id, new Set());
    expect(depth).toBeLessThanOrEqual(config.rules.maxCarryNestingDepth);
  }

  // Round-trip serialization must preserve exact canonical state hash.
  const serialized = serializeGameState(state);
  const restored = deserializeGameState(serialized, config);
  expect(restored.ok).toBe(true);
  if (restored.ok) {
    expect(hashState(restored.state)).toBe(hashState(state));
  }
}

interface FuzzChoice {
  readonly cmdKind: number;
  readonly pickA: number;
  readonly pickB: number;
  readonly pickC: number;
  readonly adversarial: boolean;
}

function pick<T>(items: readonly T[], index: number): T | undefined {
  if (items.length === 0) return undefined;
  return items[Math.abs(index) % items.length];
}

function buildAdversarialCommand(state: TacticalGameState, choice: FuzzChoice): TacticalCommand {
  const kind = ALL_19_COMMAND_TYPES[Math.abs(choice.cmdKind) % ALL_19_COMMAND_TYPES.length];
  const badCoord: Coordinates = { x: (choice.pickA % 14) - 3, y: (choice.pickB % 12) - 3 };
  const allUnitIds = [...Object.keys(state.units), 'ghost_unit'];
  const allPropIds = [...Object.keys(state.properties), 'ghost_prop'];
  const u1 = pick(allUnitIds, choice.pickA) ?? 'ghost_unit';
  const u2 = pick(allUnitIds, choice.pickB) ?? 'ghost_unit';
  const p1 = pick(allPropIds, choice.pickA) ?? 'ghost_prop';

  switch (kind) {
    case 'BEGIN_TURN':
      return { type: 'BEGIN_TURN' };
    case 'END_TURN':
      return { type: 'END_TURN' };
    case 'UNDO_MOVE':
      return { type: 'UNDO_MOVE' };
    case 'WAIT_UNIT':
      return { type: 'WAIT_UNIT', unitId: u1 };
    case 'PRODUCE_UNIT':
      return {
        type: 'PRODUCE_UNIT',
        factoryId: p1,
        unitType: pick([...CONFIG.unitIds, 'unknown_unit'], choice.pickB) ?? 'unknown_unit',
      };
    case 'MOVE_UNIT':
      return {
        type: 'MOVE_UNIT',
        unitId: u1,
        path: [badCoord, { x: badCoord.x + 1, y: badCoord.y }],
      };
    case 'ATTACK_UNIT':
      return { type: 'ATTACK_UNIT', attackerId: u1, defenderId: u2 };
    case 'CAPTURE_PROPERTY':
      return { type: 'CAPTURE_PROPERTY', unitId: u1, propertyId: p1 };
    case 'SUPPLY_ADJACENT':
      return { type: 'SUPPLY_ADJACENT', unitId: u1 };
    case 'LOAD_UNIT':
      return { type: 'LOAD_UNIT', cargoUnitId: u1, transportId: u2, path: [badCoord] };
    case 'UNLOAD_UNIT':
      return { type: 'UNLOAD_UNIT', transportId: u1, cargoUnitId: u2, destination: badCoord };
    case 'JOIN_UNITS':
      return { type: 'JOIN_UNITS', sourceUnitId: u1, targetUnitId: u2, path: [badCoord] };
    case 'SUBMERGE_UNIT':
      return { type: 'SUBMERGE_UNIT', unitId: u1 };
    case 'SURFACE_UNIT':
      return { type: 'SURFACE_UNIT', unitId: u1 };
    case 'ENABLE_STEALTH':
      return { type: 'ENABLE_STEALTH', unitId: u1 };
    case 'DISABLE_STEALTH':
      return { type: 'DISABLE_STEALTH', unitId: u1 };
    case 'SET_WEATHER':
      return {
        type: 'SET_WEATHER',
        weather: pick([...CONFIG.weatherIds, 'hurricane'], choice.pickB) ?? 'hurricane',
      };
    case 'FIRE_SILO':
      return { type: 'FIRE_SILO', unitId: u1, targetCoord: badCoord };
    case 'SURRENDER':
      return { type: 'SURRENDER', playerId: state.activePlayerId };
  }
}

function listSmartValidCommands(
  state: TacticalGameState,
  config: TacticalGameConfig,
  includeSurrender: boolean
): readonly TacticalCommand[] {
  if (state.winState.isGameOver) return [];
  if (state.phase === 'TURN_START') return [{ type: 'BEGIN_TURN' }];

  const cmds: TacticalCommand[] = [];
  const active = state.activePlayerId;
  const onMap = Object.values(state.units).filter(
    (u): u is TacticalUnit => u !== undefined && !u.isLoaded
  );
  const occupied = new Set(onMap.map((u) => `${u.position.x},${u.position.y}`));

  if (state.pendingAction) {
    const unit = state.units[state.pendingAction.unitId];
    if (state.pendingAction.canUndo) cmds.push({ type: 'UNDO_MOVE' });
    if (unit) {
      cmds.push({ type: 'WAIT_UNIT', unitId: unit.id });
      appendPostPositionCommands(state, config, unit, onMap, occupied, cmds);
    }
    return cmds;
  }

  const readyOwn = onMap.filter((u) => u.owner === active && !u.hasActed);
  for (const unit of readyOwn) {
    cmds.push({ type: 'WAIT_UNIT', unitId: unit.id });
    appendPostPositionCommands(state, config, unit, onMap, occupied, cmds);
  }

  // Compute movement/load/join only for a sampled subset of ready units to keep fuzzing fast
  if (readyOwn.length > 0) {
    for (const unit of readyOwn) {
      const reachable = getReachableTiles(state, config, unit.id).filter(
        (t) => t.coord.x !== unit.position.x || t.coord.y !== unit.position.y
      );
      const sampled = reachable.at(Math.floor(reachable.length / 2)) ?? reachable.at(0);
      if (sampled) {
        const path = findShortestPath(state, config, unit.id, sampled.coord);
        if (path && path.length >= 2) {
          cmds.push({ type: 'MOVE_UNIT', unitId: unit.id, path });
        }
      }

      for (const ally of onMap) {
        if (ally.id === unit.id || ally.owner !== active) continue;
        const spec = config.units[unit.type];
        if (!spec || manhattanDistance(unit.position, ally.position) > spec.move) continue;
        if (canLoadCargo(state, ally.id, unit.id, config).ok) {
          const path = findShortestPath(state, config, unit.id, ally.position, true);
          if (path) {
            cmds.push({ type: 'LOAD_UNIT', cargoUnitId: unit.id, transportId: ally.id, path });
          }
        }
        if (ally.type === unit.type && ally.hp < config.rules.hpMax) {
          const path = findShortestPath(state, config, unit.id, ally.position, true);
          if (path) {
            cmds.push({ type: 'JOIN_UNITS', sourceUnitId: unit.id, targetUnitId: ally.id, path });
          }
        }
      }
    }
  }

  // Factory / Airport / Port production
  for (const prop of Object.values(state.properties)) {
    if (prop?.owner !== active) continue;
    if (occupied.has(`${prop.position.x},${prop.position.y}`)) continue;
    const terrainSpec = config.terrain[prop.type];
    if (!terrainSpec || terrainSpec.produces.length === 0) continue;
    for (const unitType of config.unitIds) {
      const spec = config.units[unitType];
      if (!spec || !terrainSpec.produces.includes(spec.domain)) continue;
      if (state.funds[active] >= spec.cost) {
        cmds.push({ type: 'PRODUCE_UNIT', factoryId: prop.id, unitType });
      }
    }
  }

  // Weather changes
  for (const weather of config.weatherIds) {
    if (weather !== state.weather) cmds.push({ type: 'SET_WEATHER', weather });
  }

  cmds.push({ type: 'END_TURN' });
  if (includeSurrender) cmds.push({ type: 'SURRENDER', playerId: active });

  return cmds;
}

function appendPostPositionCommands(
  state: TacticalGameState,
  config: TacticalGameConfig,
  unit: TacticalUnit,
  onMap: readonly TacticalUnit[],
  occupied: ReadonlySet<string>,
  cmds: TacticalCommand[]
): void {
  const spec = config.units[unit.type];
  if (!spec) return;

  for (const enemy of onMap) {
    if (enemy.owner === unit.owner) continue;
    if (previewCombat(state, config, unit.id, enemy.id).canAttack) {
      cmds.push({ type: 'ATTACK_UNIT', attackerId: unit.id, defenderId: enemy.id });
    }
  }

  const propHere = Object.values(state.properties).find(
    (p): p is TacticalProperty =>
      p?.position.x === unit.position.x && p.position.y === unit.position.y
  );
  if (propHere && spec.canCapture) {
    const terrainSpec = config.terrain[propHere.type];
    if (terrainSpec?.capturable && propHere.owner !== unit.owner) {
      cmds.push({ type: 'CAPTURE_PROPERTY', unitId: unit.id, propertyId: propHere.id });
    }
    if (terrainSpec?.isSilo && !propHere.siloSpent) {
      const targetEnemy = onMap.find((u) => u.owner !== unit.owner);
      cmds.push({
        type: 'FIRE_SILO',
        unitId: unit.id,
        targetCoord: targetEnemy?.position ?? { x: 5, y: 2 },
      });
    }
  }

  if (spec.canSupply) {
    const hasNeedyAlly = onMap.some((ally) => {
      if (ally.id === unit.id || ally.owner !== unit.owner) return false;
      if (manhattanDistance(unit.position, ally.position) !== 1) return false;
      const allySpec = config.units[ally.type];
      return (
        allySpec !== undefined &&
        spec.resupplyDomains.includes(allySpec.domain) &&
        (ally.fuel < allySpec.maxFuel || ally.ammo < allySpec.maxAmmo)
      );
    });
    if (hasNeedyAlly) cmds.push({ type: 'SUPPLY_ADJACENT', unitId: unit.id });
  }

  if (spec.canSubmerge) {
    cmds.push({
      type: unit.isSubmerged ? 'SURFACE_UNIT' : 'SUBMERGE_UNIT',
      unitId: unit.id,
    });
  }

  if (spec.canStealth) {
    cmds.push({
      type: unit.isStealthed ? 'DISABLE_STEALTH' : 'ENABLE_STEALTH',
      unitId: unit.id,
    });
  }

  for (const cargoId of unit.loadedUnitIds) {
    const cargo = state.units[cargoId];
    if (!cargo) continue;
    for (const delta of CARDINAL_DELTAS) {
      const dest: Coordinates = {
        x: unit.position.x + delta.x,
        y: unit.position.y + delta.y,
      };
      if (dest.x < 0 || dest.y < 0 || dest.x >= state.map.width || dest.y >= state.map.height) {
        continue;
      }
      if (occupied.has(`${dest.x},${dest.y}`)) continue;
      const terrainId = state.map.tiles[dest.y]?.[dest.x];
      if (!terrainId) continue;
      if (spec.unloadTerrainAllowlist && !spec.unloadTerrainAllowlist.includes(terrainId)) continue;
      if (getEffectiveMoveCost(config, cargo.type, terrainId, state.weather) === null) continue;
      cmds.push({
        type: 'UNLOAD_UNIT',
        transportId: unit.id,
        cargoUnitId: cargoId,
        destination: dest,
      });
    }
  }
}

describe('Engine full 19-command-grammar stateful fuzzer (fast-check)', () => {
  it('preserves all invariants, serialization round-trip, and replay determinism across all 19 TacticalCommand types', () => {
    const attemptedTypes = new Set<TacticalCommand['type']>();
    const acceptedTypes = new Set<TacticalCommand['type']>();

    const isCoverage = process.env.COVERAGE_RUN === '1';
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000 }),
        fc.boolean(),
        fc.boolean(),
        fc.array(
          fc.record<FuzzChoice>({
            cmdKind: fc.integer({ min: 0, max: 18 }),
            pickA: fc.integer({ min: 0, max: 997 }),
            pickB: fc.integer({ min: 0, max: 997 }),
            pickC: fc.integer({ min: 0, max: 997 }),
            adversarial: fc.boolean(),
          }),
          { minLength: 24, maxLength: 32 }
        ),
        (seed, fogOfWar, luckEnabled, choices) => {
          const initial = deepFreeze(buildRichFuzzInitialState(seed, fogOfWar, luckEnabled));
          assertTacticalInvariants(initial, CONFIG);

          let cur = initial;
          const acceptedCommands: TacticalCommand[] = [];

          for (const [i, choice] of choices.entries()) {
            // Every ~1/4 steps inject a malformed/adversarial command to verify rejection safety
            let cmd: TacticalCommand;
            if (choice.adversarial && i % 4 === 3) {
              cmd = buildAdversarialCommand(cur, choice);
            } else {
              const includeSurrender = i === choices.length - 1 && choice.pickC % 3 === 0;
              const smart = listSmartValidCommands(cur, CONFIG, includeSurrender);
              if (smart.length === 0) {
                cmd = buildAdversarialCommand(cur, choice);
              } else {
                // Group by command type first so rarer commands (silo/load/unload/join/stealth/submerge) get fair weight
                const byType = new Map<TacticalCommand['type'], TacticalCommand[]>();
                for (const candidate of smart) {
                  const list = byType.get(candidate.type);
                  if (list) list.push(candidate);
                  else byType.set(candidate.type, [candidate]);
                }
                const types = Array.from(byType.keys());
                const chosenType = pick(types, choice.cmdKind);
                const bucket = chosenType ? byType.get(chosenType) : undefined;
                cmd = pick(bucket ?? smart, choice.pickA) ?? smart[0];
              }
            }

            attemptedTypes.add(cmd.type);
            const preHash = hashState(cur);
            const res = step(deepFreeze(cur), cmd, CONFIG);

            if (res.ok) {
              acceptedTypes.add(cmd.type);
              acceptedCommands.push(cmd);
              cur = res.nextState;
              assertTacticalInvariants(cur, CONFIG);
            } else {
              // Rejected command must leave state strictly unchanged
              expect(hashState(res.nextState)).toBe(preHash);
              expect(res.events).toEqual([]);
              expect(res.traceEntry).toBeNull();
            }
          }

          // Full replay from initial state must deterministically match final state hash
          const replayed = replay(initial, acceptedCommands, CONFIG);
          expect(replayed.isValid).toBe(true);
          expect(replayed.mismatches).toEqual([]);
          expect(replayed.finalHash).toBe(hashState(cur));
        }
      ),
      { numRuns: isCoverage ? 10 : 14, seed: 20261230, endOnFailure: true }
    );

    // Every single one of the 19 command types must have been attempted and accepted
    expect(ALL_19_COMMAND_TYPES.filter((t) => !attemptedTypes.has(t))).toEqual([]);
    expect(ALL_19_COMMAND_TYPES.filter((t) => !acceptedTypes.has(t))).toEqual([]);
  }, 60_000);

  it('backtracks cleanly before an occupied tile when an air unit flying over a surface enemy is ambushed in Fog of War', () => {
    const map: TacticalMap = {
      width: 5,
      height: 1,
      tiles: [['plain', 'plain', 'plain', 'plain', 'plain']],
    };
    const initial = createTacticalState(
      {
        seed: 7,
        fogOfWar: true,
        map,
        units: {
          p1_jet: makeUnit('p1_jet', 'p1', 'attack_jet', { x: 0, y: 0 }),
          p2_tank: makeUnit('p2_tank', 'p2', 'main_battle_tank', { x: 2, y: 0 }),
          p2_stealth: makeUnit(
            'p2_stealth',
            'p2',
            'stealth_multirole',
            { x: 3, y: 0 },
            { isStealthed: true }
          ),
        },
      },
      CONFIG
    );
    const began = step(initial, { type: 'BEGIN_TURN' }, CONFIG);
    expect(began.ok).toBe(true);

    // Fly over free tile (1,0) and surface enemy tank (2,0) into hidden stealthed jet at (3,0)
    const moved = step(
      began.nextState,
      {
        type: 'MOVE_UNIT',
        unitId: 'p1_jet',
        path: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 2, y: 0 },
          { x: 3, y: 0 },
        ],
      },
      CONFIG
    );
    expect(moved.ok).toBe(true);
    expect(moved.events.some((e) => e.type === 'UNIT_AMBUSHED')).toBe(true);
    // Must stop at (1,0), never stacking on top of p2_tank at (2,0)!
    expect(moved.nextState.units.p1_jet?.position).toEqual({ x: 1, y: 0 });
    expect(moved.nextState.units.p2_tank?.position).toEqual({ x: 2, y: 0 });
    assertTacticalInvariants(moved.nextState, CONFIG);
  });
});
