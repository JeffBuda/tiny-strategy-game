import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { BattleMapId, GridCoord } from '@/engine/battle.types';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import type { GameAction, GameState } from '@/engine/gameStateMachine.types';
import { getTacticalConfig } from '@/engine/tacticsCatalog';
import { computeBattleStateHash, exportBattleReplayJson } from '@/engine/tacticsSession';
import {
  asTacticalState,
  findUnitReachableTiles,
  getOnMapUnits,
} from '@/engine/tacticsSessionHelpers';
import { deserializeReplay, replay } from '@/engine/tactics/index';
import { deepFreeze } from '@/test/deepFreeze';

const reduce = createGameReducer();
const CONFIG = getTacticalConfig();

interface SessionActionChoice {
  readonly kind: number;
  readonly pickA: number;
  readonly pickB: number;
  readonly garbage: boolean;
}

function pick<T>(items: readonly T[], index: number): T | undefined {
  if (items.length === 0) return undefined;
  return items[Math.abs(index) % items.length];
}

function buildRandomBattleAction(state: GameState, choice: SessionActionChoice): GameAction {
  const tac = state.battle.tactical;
  const w = tac.map.width;
  const h = tac.map.height;
  const onMap = getOnMapUnits(tac);
  const propIds = Object.keys(tac.properties);

  const randomCoord: GridCoord = choice.garbage
    ? { x: (choice.pickA % (w + 6)) - 3, y: (choice.pickB % (h + 6)) - 3 }
    : { x: choice.pickA % w, y: choice.pickB % h };

  const selectedUnit = state.battle.selectedUnitId
    ? tac.units[state.battle.selectedUnitId]
    : undefined;

  const op = Math.abs(choice.kind) % 24;
  switch (op) {
    case 0: {
      // Select a tile (unit, property, or random coord)
      const targetUnit = !choice.garbage ? pick(onMap, choice.pickA) : undefined;
      return {
        type: 'BATTLE_SELECT_TILE',
        payload: targetUnit ? targetUnit.position : randomCoord,
      };
    }
    case 1:
      return { type: 'BATTLE_FOCUS_NEXT_UNIT' };
    case 2:
      return { type: 'BATTLE_FOCUS_PREV_UNIT' };
    case 3: {
      const path: GridCoord[] = choice.garbage
        ? [randomCoord, { x: randomCoord.x + 5, y: randomCoord.y - 4 }]
        : selectedUnit
          ? [selectedUnit.position, randomCoord]
          : [randomCoord];
      return { type: 'BATTLE_SET_PATH', payload: { path } };
    }
    case 4: {
      if (!choice.garbage && selectedUnit) {
        const reachable = findUnitReachableTiles(tac, selectedUnit.id, CONFIG);
        const dest = pick(reachable, choice.pickA) ?? randomCoord;
        return { type: 'BATTLE_MOVE_UNIT', payload: { to: dest } };
      }
      return {
        type: 'BATTLE_MOVE_UNIT',
        payload: { to: randomCoord, path: choice.garbage ? [randomCoord] : undefined },
      };
    }
    case 5: {
      const enemy = pick(
        onMap.filter((u) => u.owner !== tac.activePlayerId),
        choice.pickA
      );
      return {
        type: 'BATTLE_ATTACK',
        payload: choice.garbage
          ? { targetId: 'nonexistent-target' }
          : enemy
            ? { targetId: enemy.id }
            : undefined,
      };
    }
    case 6:
      return { type: 'BATTLE_WAIT' };
    case 7:
      return { type: 'BATTLE_CAPTURE' };
    case 8:
      return { type: 'BATTLE_TOGGLE_SUBMERGE' };
    case 9:
      return { type: 'BATTLE_TOGGLE_STEALTH' };
    case 10:
      return { type: 'BATTLE_SUPPLY' };
    case 11: {
      const cargoId =
        !choice.garbage && selectedUnit && selectedUnit.loadedUnitIds.length > 0
          ? (pick(selectedUnit.loadedUnitIds, choice.pickA) ?? 'ghost_cargo')
          : 'ghost_cargo';
      return { type: 'BATTLE_START_UNLOAD', payload: { cargoUnitId: cargoId } };
    }
    case 12: {
      const cargoId =
        !choice.garbage && selectedUnit && selectedUnit.loadedUnitIds.length > 0
          ? (pick(selectedUnit.loadedUnitIds, choice.pickA) ?? 'ghost_cargo')
          : 'ghost_cargo';
      return {
        type: 'BATTLE_UNLOAD_UNIT',
        payload: { cargoUnitId: cargoId, destination: randomCoord },
      };
    }
    case 13:
      return { type: 'BATTLE_START_SILO' };
    case 14:
      return {
        type: 'BATTLE_CONFIRM_SILO',
        payload: choice.pickB % 2 === 0 ? { targetCoord: randomCoord } : undefined,
      };
    case 15: {
      const factoryId = choice.garbage
        ? 'ghost_factory'
        : (pick(propIds, choice.pickA) ?? 'ghost_factory');
      const unitType = choice.garbage
        ? 'ghost_unit'
        : (pick(CONFIG.unitIds, choice.pickB) ?? 'infantry_squad');
      return { type: 'BATTLE_PRODUCE_UNIT', payload: { factoryId, unitType } };
    }
    case 16:
      return { type: 'BATTLE_CLOSE_PRODUCTION' };
    case 17:
      return { type: 'BATTLE_CANCEL' };
    case 18:
      return { type: 'BATTLE_END_TURN' };
    case 19:
      return { type: 'BATTLE_STEP_AI' };
    case 20:
      return { type: 'BATTLE_SKIP_AI_TURN' };
    case 21:
      return {
        type: 'BATTLE_SET_AI_SPEED',
        payload: { speed: choice.pickA % 2 === 0 ? 'fast' : 'normal' },
      };
    case 22:
      return {
        type: 'BATTLE_SET_WEATHER',
        payload: {
          weather: choice.garbage
            ? 'invalid_weather'
            : (pick(CONFIG.weatherIds, choice.pickA) ?? 'clear'),
        },
      };
    default:
      return {
        type: choice.pickA % 2 === 0 ? 'BATTLE_DISMISS_PRIVACY' : 'BATTLE_SET_THEME',
        ...(choice.pickA % 2 === 0
          ? {}
          : {
              payload: {
                themeId: choice.pickB % 2 === 0 ? 'us-forces' : 'generic-functional',
              },
            }),
      } as GameAction;
  }
}

function assertUiStateRecoverable(state: GameState): void {
  if (state.battle.tactical.winState.isGameOver) return;
  const activeController = state.battle.controllers[state.battle.tactical.activePlayerId];
  if (activeController.kind === 'ai') return;

  let probe = state;
  if (probe.battle.privacyCurtainActive) {
    probe = reduce(probe, { type: 'BATTLE_DISMISS_PRIVACY' });
  }
  if (probe.battle.productionPropertyId !== null) {
    probe = reduce(probe, { type: 'BATTLE_CLOSE_PRODUCTION' });
    expect(probe.battle.productionPropertyId).toBeNull();
  }
  if (probe.battle.targetMode !== null) {
    probe = reduce(probe, { type: 'BATTLE_CANCEL' });
    expect(probe.battle.targetMode).toBeNull();
  }
  if (probe.battle.tactical.pendingAction !== null) {
    probe = reduce(probe, { type: 'BATTLE_CANCEL' });
    if (probe.battle.tactical.pendingAction !== null) {
      // Non-undoable ambush pendingAction must still resolve cleanly via BATTLE_WAIT
      probe = reduce(probe, { type: 'BATTLE_WAIT' });
    }
    expect(probe.battle.tactical.pendingAction).toBeNull();
    expect(probe.battle.targetMode).toBeNull();
  }
}

function assertReplayMatchesSession(state: GameState): void {
  const replayJson = exportBattleReplayJson(state.battle);
  const parsed = deserializeReplay(replayJson, CONFIG);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;
  const replayed = replay(parsed.initialState, parsed.commands, CONFIG);
  expect(replayed.isValid).toBe(true);
  expect(replayed.mismatches).toEqual([]);
  expect(replayed.finalHash).toBe(computeBattleStateHash(state.battle));
  expect(replayed.finalHash).toBe(
    computeBattleStateHash({ ...state.battle, tactical: asTacticalState(state.battle.tactical) })
  );
}

describe('Session-layer UI-action fuzzer (createGameReducer)', () => {
  it('never throws, never traps pendingAction/targetMode, and always exports hash-matching replays', () => {
    const maps: readonly BattleMapId[] = ['island-strait', 'crossroads', 'four-way-basin'];

    const isCoverage = process.env.COVERAGE_RUN === '1';
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000 }),
        fc.constantFrom(...maps),
        fc.boolean(),
        fc.boolean(),
        fc.array(
          fc.record<SessionActionChoice>({
            kind: fc.integer({ min: 0, max: 23 }),
            pickA: fc.integer({ min: 0, max: 997 }),
            pickB: fc.integer({ min: 0, max: 997 }),
            garbage: fc.boolean(),
          }),
          { minLength: 22, maxLength: 32 }
        ),
        (seed, mapId, fogOfWar, aiP2, choices) => {
          let state = createInitialGameState(`sess-fuzz-${seed}`);
          state = reduce(deepFreeze(state), {
            type: 'BATTLE_NEW_MATCH',
            payload: {
              options: {
                mapId,
                fogOfWar,
                luckEnabled: false,
                skipPrivacyCurtain: true,
                controllers: {
                  p1: { kind: 'human' },
                  p2: aiP2
                    ? { kind: 'ai', strategy: 'balanced', difficulty: 'tactical' }
                    : { kind: 'human' },
                  p3: { kind: 'ai', strategy: 'blitz', difficulty: 'recruit' },
                  p4: { kind: 'ai', strategy: 'fortress', difficulty: 'recruit' },
                },
              },
            },
          });

          for (const choice of choices) {
            const action = buildRandomBattleAction(state, choice);
            state = reduce(deepFreeze(state), action);
            assertUiStateRecoverable(state);
          }

          assertReplayMatchesSession(state);
        }
      ),
      { numRuns: isCoverage ? 12 : 24, seed: 20261231 }
    );
    expect(maps).toHaveLength(3);
  });

  it('survives arbitrary debug, surrender, highlight, and reset UI actions without throwing or trapping state', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50_000 }),
        fc.array(
          fc.record({
            op: fc.integer({ min: 0, max: 9 }),
            a: fc.integer({ min: -5, max: 150 }),
            b: fc.integer({ min: -5, max: 20 }),
          }),
          { minLength: 20, maxLength: 35 }
        ),
        (seed, steps) => {
          let state = createInitialGameState(`debug-fuzz-${seed}`);
          for (const s of steps) {
            const unitIds = Object.keys(state.battle.tactical.units);
            const targetId = pick([...unitIds, 'ghost_unit'], s.a) ?? 'ghost_unit';
            const unitType = pick([...CONFIG.unitIds, 'ghost_type'], s.b) ?? 'ghost_type';
            let action: GameAction;
            switch (s.op) {
              case 0:
                action = {
                  type: 'BATTLE_DEBUG_SET_HP',
                  payload: { unitId: targetId, hp: s.a },
                };
                break;
              case 1:
                action = {
                  type: 'BATTLE_DEBUG_SPAWN',
                  payload: { unitType, playerId: 'p1', x: s.a % 15, y: s.b % 12 },
                };
                break;
              case 2:
                action = {
                  type: 'BATTLE_DEBUG_SET_FUNDS',
                  payload: { playerId: 'p1', amount: s.a * 100 },
                };
                break;
              case 3:
                action = {
                  type: 'BATTLE_DEBUG_SET_FOW',
                  payload: { enabled: s.a % 2 === 0 },
                };
                break;
              case 4:
                action = {
                  type: 'BATTLE_SET_HIGHLIGHTS',
                  payload: { unitIds: [targetId] },
                };
                break;
              case 5:
                action = { type: 'BATTLE_SURRENDER' };
                break;
              case 6:
                action = { type: 'BATTLE_RESET' };
                break;
              case 7:
                action = { type: 'BATTLE_SELECT_TILE', payload: { x: s.a % 12, y: s.b % 9 } };
                break;
              case 8:
                action = { type: 'BATTLE_CANCEL' };
                break;
              default:
                action = { type: 'BATTLE_END_TURN' };
            }
            state = reduce(deepFreeze(state), action);
            assertUiStateRecoverable(state);
          }
          expect(state.battle.tactical.map.width).toBeGreaterThan(0);
        }
      ),
      { numRuns: 20, seed: 20261232 }
    );
  });
});
