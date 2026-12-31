import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SAVE_SCHEMA_VERSION } from '@/engine/constants';
import { createGameReducer, createInitialGameState } from '@/engine/gameStateMachine';
import { createStarterCustomMap } from '@/engine/mapEditor/index';
import { getTacticalConfig } from '@/engine/tacticsCatalog';
import { canonicalJson, sha256Hex, type SerializedStateEnvelope } from '@/engine/tactics/index';
import {
  loadSavedRun,
  parseSaveJson,
  serializeSave,
  validateAndMigrateState,
} from '@/lib/persistence';

const reduce = createGameReducer();
const CONFIG = getTacticalConfig();

function assertRecoverableRun(rawJson: string): void {
  const parsed = parseSaveJson(rawJson);
  if (parsed === null) return;

  expect(parsed.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
  expect(Number.isFinite(parsed.lastTimestampMs)).toBe(true);
  expect(parsed.state.battle.tactical.map.width).toBeGreaterThan(0);
  expect(parsed.state.battle.tactical.map.height).toBeGreaterThan(0);
  expect(parsed.state.battle.tactical.configHash).toBe(CONFIG.configHash);

  // Restored state must immediately accept reducer actions without throwing
  const afterFocus = reduce(parsed.state, { type: 'BATTLE_FOCUS_NEXT_UNIT' });
  const afterEnd = reduce(afterFocus, { type: 'BATTLE_END_TURN' });
  expect(afterEnd.battle.tactical.turn).toBeGreaterThanOrEqual(1);
}

describe('Persistence, save migration, and corrupted storage recovery fuzz tests', () => {
  it('never throws on arbitrary random strings or truncated prefixes of valid saves', () => {
    const baseState = createInitialGameState('fuzz-save-seed');
    const validSaveJson = serializeSave(baseState, 1_700_000_000_000);

    // Every truncated prefix of a real serialized save must fail cleanly (null, never throw)
    const stepSize = Math.max(1, Math.floor(validSaveJson.length / 80));
    for (let cut = 0; cut < validSaveJson.length; cut += stepSize) {
      expect(parseSaveJson(validSaveJson.slice(0, cut))).toBeNull();
    }
    expect(parseSaveJson(validSaveJson)).not.toBeNull();

    // Fuzz arbitrary random strings & JSON fragments
    fc.assert(
      fc.property(fc.string({ minLength: 0, maxLength: 300 }), (raw) => {
        assertRecoverableRun(raw);
      }),
      { numRuns: 200, seed: 20261240 }
    );
  });

  it('recovers gracefully from missing fields, old schema versions, and malformed JSON structures', () => {
    fc.assert(
      fc.property(
        fc.record({
          schemaVersion: fc.oneof(
            fc.constant(undefined),
            fc.constant(0),
            fc.constant(1),
            fc.constant(SAVE_SCHEMA_VERSION - 1),
            fc.constant(SAVE_SCHEMA_VERSION),
            fc.constant(999),
            fc.constant('2')
          ),
          seed: fc.oneof(fc.constant(undefined), fc.constant(''), fc.constant('   '), fc.string()),
          rngState: fc.oneof(
            fc.constant(undefined),
            fc.integer(),
            fc.constant(NaN),
            fc.constant('7')
          ),
          gamePhase: fc.oneof(
            fc.constant(undefined),
            fc.constant('BATTLE'),
            fc.constant('HELLO'),
            fc.constant('PLAYGROUND'),
            fc.constant('MINIGAME'),
            fc.constant('UNKNOWN_PHASE')
          ),
          counter: fc.oneof(fc.constant(undefined), fc.integer(), fc.constant(Infinity)),
          elapsedSeconds: fc.oneof(fc.constant(undefined), fc.double(), fc.constant(-50)),
          tacticalEnvelope: fc.oneof(
            fc.constant(undefined),
            fc.constant(''),
            fc.constant('{broken'),
            fc.string({ maxLength: 80 })
          ),
          battle: fc.oneof(
            fc.constant(undefined),
            fc.constant(null),
            fc.record({
              mapId: fc.oneof(fc.constant('island-strait'), fc.constant('nonexistent-map')),
              themeId: fc.oneof(fc.constant('us-forces'), fc.constant('nonexistent-theme')),
              skipPrivacyCurtain: fc.oneof(fc.boolean(), fc.constant('yes')),
              customMap: fc.oneof(fc.constant(null), fc.constant({ bad: true })),
            })
          ),
          tutorial: fc.oneof(
            fc.constant(undefined),
            fc.record({
              completedMissionIds: fc.array(
                fc.oneof(fc.constant('mission-01-boots-and-steel'), fc.constant('mission-99-fake')),
                { maxLength: 4 }
              ),
              activeMissionId: fc.oneof(
                fc.constant(null),
                fc.constant('mission-01-boots-and-steel'),
                fc.constant('mission-99-fake')
              ),
              welcomeDismissed: fc.oneof(fc.boolean(), fc.constant('nope')),
            })
          ),
        }),
        (mutatedState) => {
          const json = JSON.stringify({ state: mutatedState, lastTimestampMs: 123456 });
          assertRecoverableRun(json);
        }
      ),
      { numRuns: 150, seed: 20261241 }
    );
    expect(SAVE_SCHEMA_VERSION).toBeGreaterThanOrEqual(1);
  });

  it('recovers cleanly when tacticalEnvelope has stale configHash, unknown unit/terrain IDs, or bad checksum', () => {
    const state = createInitialGameState('envelope-tamper-seed');
    const saved = JSON.parse(serializeSave(state, 5000)) as {
      state: Record<string, unknown>;
      lastTimestampMs: number;
    };
    const envelope = JSON.parse(String(saved.state.tacticalEnvelope)) as SerializedStateEnvelope;

    const resign = (mutatedState: unknown): string => {
      const nextPayload = {
        schemaVersion: envelope.schemaVersion,
        configHash:
          typeof mutatedState === 'object' &&
          mutatedState !== null &&
          'configHash' in mutatedState &&
          typeof mutatedState.configHash === 'string'
            ? mutatedState.configHash
            : envelope.configHash,
        state: mutatedState,
      };
      return JSON.stringify({
        ...nextPayload,
        checksum: sha256Hex(canonicalJson(nextPayload)),
      });
    };

    // 1. Stale configHash (even with valid recomputed checksum) -> falls back to clean battle
    const staleConfigHashEnvelope = resign({
      ...envelope.state,
      configHash: '0000000000000000000000000000000000000000000000000000000000000000',
    });
    const parsedStale = parseSaveJson(
      JSON.stringify({
        ...saved,
        state: { ...saved.state, tacticalEnvelope: staleConfigHashEnvelope },
      })
    );
    expect(parsedStale).not.toBeNull();
    expect(parsedStale?.state.battle.tactical.configHash).toBe(CONFIG.configHash);
    expect(parsedStale?.state.battle.tactical.phase).toBe('ORDERS');

    // 2. Unknown unit ID inside tacticalEnvelope -> rejected cleanly, falls back to clean battle
    const firstUnitKey = Object.keys(envelope.state.units)[0];
    const firstUnit = firstUnitKey ? envelope.state.units[firstUnitKey] : undefined;
    const unknownUnitEnvelope = resign({
      ...envelope.state,
      units: {
        ...envelope.state.units,
        ...(firstUnitKey && firstUnit
          ? { [firstUnitKey]: { ...firstUnit, type: 'orbital_mech_v99' } }
          : {}),
      },
    });
    const parsedUnknownUnit = parseSaveJson(
      JSON.stringify({
        ...saved,
        state: { ...saved.state, tacticalEnvelope: unknownUnitEnvelope },
      })
    );
    expect(parsedUnknownUnit).not.toBeNull();
    expect(
      Object.values(parsedUnknownUnit?.state.battle.tactical.units ?? {}).every(
        (u) => u === undefined || CONFIG.units[u.type] !== undefined
      )
    ).toBe(true);

    // 3. Unknown terrain ID inside tacticalEnvelope -> falls back to clean battle
    const badTiles = envelope.state.map.tiles.map((row, y) =>
      y === 0 ? row.map((tile, x) => (x === 0 ? 'volcanic_lava' : tile)) : row
    );
    const unknownTerrainEnvelope = resign({
      ...envelope.state,
      map: { ...envelope.state.map, tiles: badTiles },
    });
    const parsedUnknownTerrain = parseSaveJson(
      JSON.stringify({
        ...saved,
        state: { ...saved.state, tacticalEnvelope: unknownTerrainEnvelope },
      })
    );
    expect(parsedUnknownTerrain).not.toBeNull();
    expect(parsedUnknownTerrain?.state.battle.tactical.map.tiles[0]?.[0]).not.toBe('volcanic_lava');

    // 4. Tampered checksum -> falls back to clean battle
    const badChecksumEnvelope = JSON.stringify({ ...envelope, checksum: 'deadbeef' });
    const parsedBadChecksum = parseSaveJson(
      JSON.stringify({
        ...saved,
        state: { ...saved.state, tacticalEnvelope: badChecksumEnvelope },
      })
    );
    expect(parsedBadChecksum).not.toBeNull();
    expect(parsedBadChecksum?.state.battle.tactical.phase).toBe('ORDERS');
  });

  it('preserves valid custom maps on save round-trip and falls back safely when customMap is corrupted', () => {
    const custom = createStarterCustomMap('custom-persist-1', {
      name: 'Emerald Causeway',
      nowMs: 123456,
    });
    let state = createInitialGameState('custom-persist-seed');
    state = reduce(state, {
      type: 'BATTLE_START_CUSTOM_MAP',
      payload: { map: custom },
    });

    const saved = serializeSave(state, 9999);
    const restored = parseSaveJson(saved);
    expect(restored).not.toBeNull();
    expect(restored?.state.battle.mapName).toBe('Emerald Causeway');
    expect(restored?.state.battle.customMap?.id).toBe('custom-persist-1');
    expect(restored?.state.battle.tactical.map.width).toBe(custom.width);

    // Corrupt customMap inside battle while keeping tacticalEnvelope valid -> recovers cleanly
    const raw = JSON.parse(saved) as { state: Record<string, unknown>; lastTimestampMs: number };
    const battleObj = raw.state.battle as Record<string, unknown>;
    const corrupted = parseSaveJson(
      JSON.stringify({
        ...raw,
        state: {
          ...raw.state,
          battle: { ...battleObj, customMap: { id: 'bad', tiles: [['unknown_terrain']] } },
        },
      })
    );
    expect(corrupted).not.toBeNull();
    expect(corrupted?.state.battle.customMap).toBeNull();
    expect(corrupted?.state.battle.tactical.map.width).toBe(custom.width);

    // Prototype pollution keys & primitive inputs rejected cleanly
    expect(validateAndMigrateState(JSON.parse('{"__proto__":{"polluted":true}}'))).toBeNull();
    expect(parseSaveJson('null')).toBeNull();
    expect(parseSaveJson('[]')).toBeNull();
    expect(parseSaveJson('42')).toBeNull();
  });

  it('returns null from loadSavedRun when IndexedDB is unavailable in node environment', async () => {
    await expect(loadSavedRun()).resolves.toBeNull();
  });
});
