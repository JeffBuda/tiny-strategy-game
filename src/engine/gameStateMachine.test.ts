import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { COMMANDS, COMMAND_TYPES, isCommandType } from '@/engine/commands';
import { createInitialGameState } from '@/engine/gameStateMachine';
import type { GameAction } from '@/engine/gameStateMachine.types';
import { resolveOfflineElapsed } from '@/engine/offlineProgression';
import { hashSeed, nextRandom, nextRandomInt } from '@/engine/prng';
import { withStateLogger, type StateTransitionLogEntry } from '@/engine/stateLogger';
import { gameReducer } from '@/game/gameReducer';
import { deepFreeze } from '@/test/deepFreeze';

describe('deterministic PRNG', () => {
  it('produces identical sequences for the same seed', () => {
    const s1 = hashSeed('alpha');
    const s2 = hashSeed('alpha');
    expect(s1).toBe(s2);
    const a = nextRandom(s1);
    const b = nextRandom(s2);
    expect(a).toEqual(b);
    expect(a.value).toBeGreaterThanOrEqual(0);
    expect(a.value).toBeLessThan(1);
  });

  it('keeps nextRandomInt inside [min, max] even if reversed', () => {
    fc.assert(
      fc.property(
        fc.string(),
        fc.integer({ min: -50, max: 50 }),
        fc.integer({ min: -50, max: 50 }),
        (seed, a, b) => {
          const res = nextRandomInt(hashSeed(seed), a, b);
          const low = Math.min(a, b);
          const high = Math.max(a, b);
          expect(res.value).toBeGreaterThanOrEqual(low);
          expect(res.value).toBeLessThanOrEqual(high);
        }
      ),
      { numRuns: 25 }
    );
  });
});

describe('gameStateMachine + COMMANDS', () => {
  it('is pure, deterministic, and never mutates frozen input state', () => {
    const actions: readonly GameAction[] = [
      { type: 'INCREMENT_COUNTER', payload: { amount: 3 } },
      { type: 'ROLL_RANDOM' },
      { type: 'SET_GREETING', payload: { greeting: 'Hi Starter' } },
      { type: 'TICK', payload: { deltaSeconds: 2.5 } },
      { type: 'SET_PHASE', payload: { phase: 'PLAYGROUND' } },
      { type: 'DEBUG_SET_COUNTER', payload: { value: 42 } },
      { type: 'DEBUG_RECORD_COMMAND' },
    ];
    const run = (seed: string) =>
      actions.reduce(
        (state, action) => gameReducer(deepFreeze(state), action),
        createInitialGameState(seed)
      );

    const first = run('same-seed');
    const second = run('same-seed');
    expect(first).toEqual(second);
    expect(first.counter).toBe(42);
    expect(first.greeting).toBe('Hi Starter');
    expect(first.elapsedSeconds).toBe(2.5);
    expect(first.gamePhase).toBe('PLAYGROUND');
    expect(first.debugCommandsRun).toBe(1);
  });

  it('handles minigame start, submit, and cancel transitions', () => {
    const s0 = createInitialGameState('mg-seed');
    const s1 = gameReducer(deepFreeze(s0), {
      type: 'MINIGAME_START',
      payload: { kind: 'TAP_COUNTER' },
    });
    expect(s1.gamePhase).toBe('MINIGAME');
    expect(s1.minigames.active?.kind).toBe('TAP_COUNTER');

    const cancelled = gameReducer(deepFreeze(s1), { type: 'MINIGAME_CANCEL' });
    expect(cancelled.gamePhase).toBe('HELLO');
    expect(cancelled.minigames.active).toBeNull();

    const submitted = gameReducer(deepFreeze(s1), {
      type: 'MINIGAME_SUBMIT',
      payload: {
        log: {
          seed: 999,
          steps: 10,
          events: Array.from({ length: 10 }, (_, i) => ({ step: i + 1, kind: 'tap' })),
        },
      },
    });
    expect(submitted.gamePhase).toBe('HELLO');
    expect(submitted.minigames.active).toBeNull();
    expect(submitted.minigames.completedCount).toBe(1);
    expect(submitted.minigames.lastOutcome?.status).toBe('won');
    expect(submitted.counter).toBeGreaterThan(0);
  });

  it('ignores invalid ticks, empty greetings, and unauthorized MINIGAME phase jumps', () => {
    const s0 = createInitialGameState('guard-seed');
    expect(gameReducer(s0, { type: 'TICK', payload: { deltaSeconds: -5 } })).toBe(s0);
    expect(gameReducer(s0, { type: 'INCREMENT_COUNTER' }).counter).toBe(1);
    expect(
      gameReducer(s0, { type: 'INCREMENT_COUNTER', payload: { amount: Number.NaN } }).counter
    ).toBe(1);
    expect(
      gameReducer(s0, { type: 'DEBUG_SET_COUNTER', payload: { value: Number.NaN } }).counter
    ).toBe(0);
    expect(gameReducer(s0, { type: 'SET_GREETING', payload: { greeting: '   ' } })).toBe(s0);
    expect(gameReducer(s0, { type: 'SET_PHASE', payload: { phase: 'MINIGAME' } })).toBe(s0);
    expect(gameReducer(s0, { type: 'MINIGAME_CANCEL' })).toEqual(s0);
    expect(
      gameReducer(s0, {
        type: 'MINIGAME_SUBMIT',
        payload: { log: { seed: 1, steps: 1, events: [] } },
      })
    ).toBe(s0);
    const hydrated = gameReducer(s0, {
      type: 'HYDRATE_STATE',
      payload: { state: { ...s0, counter: 77 } },
    });
    expect(hydrated.counter).toBe(77);
    const sameSeedReset = gameReducer(hydrated, { type: 'RESET_RUN' });
    expect(sameSeedReset.counter).toBe(0);
    expect(sameSeedReset.seed).toBe('guard-seed');
    const reset = gameReducer(hydrated, { type: 'RESET_RUN', payload: { seed: 'fresh' } });
    expect(reset.counter).toBe(0);
    expect(reset.seed).toBe('fresh');
  });

  it('registers every action in COMMANDS', () => {
    expect(COMMAND_TYPES.length).toBeGreaterThanOrEqual(10);
    expect(isCommandType('INCREMENT_COUNTER')).toBe(true);
    expect(isCommandType('NOT_A_COMMAND')).toBe(false);
    expect(COMMANDS.TICK.callers).toEqual(['system']);
  });

  it('satisfies fast-check determinism property over arbitrary action sequences', () => {
    const actionArb: fc.Arbitrary<GameAction> = fc.oneof(
      fc.integer({ min: -10, max: 10 }).map((amount): GameAction => ({
        type: 'INCREMENT_COUNTER',
        payload: { amount },
      })),
      fc.constant<GameAction>({ type: 'ROLL_RANDOM' }),
      fc.double({ min: 0, max: 120, noNaN: true }).map((deltaSeconds): GameAction => ({
        type: 'TICK',
        payload: { deltaSeconds },
      }))
    );

    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 16 }),
        fc.array(actionArb, { maxLength: 20 }),
        (seed, seq) => {
          const a = seq.reduce((s, act) => gameReducer(s, act), createInitialGameState(seed));
          const b = seq.reduce((s, act) => gameReducer(s, act), createInitialGameState(seed));
          expect(a).toEqual(b);
          expect(Number.isFinite(a.elapsedSeconds)).toBe(true);
          expect(Number.isFinite(a.counter)).toBe(true);
        }
      ),
      { numRuns: 25 }
    );
  });
});

describe('stateLogger and offlineProgression', () => {
  it('logs discrete transitions and suppresses steady-state TICK actions', () => {
    const entries: StateTransitionLogEntry[] = [];
    let seq = 0;
    const logged = withStateLogger(gameReducer, {
      clock: () => 1_700_000_000_000,
      nextSeq: () => {
        seq += 1;
        return seq;
      },
      executionTimer: () => 10,
      onEntry: (e) => entries.push(e),
    });

    const s0 = createInitialGameState('log-seed');
    const s1 = logged(s0, { type: 'TICK', payload: { deltaSeconds: 1 } });
    expect(entries).toHaveLength(0);
    const s2 = logged(s1, { type: 'INCREMENT_COUNTER', payload: { amount: 2 } });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.stateDiff.counter).toEqual({ prev: 0, next: 2 });
    logged(s2, { type: 'SET_PHASE', payload: { phase: 'PLAYGROUND' } });
    expect(entries).toHaveLength(2);
    expect(entries[1]?.toPhase).toBe('PLAYGROUND');

    // No-op action emits nothing; default seq falls back to clock
    const defaultSeqEntries: StateTransitionLogEntry[] = [];
    const loggedDefault = withStateLogger(gameReducer, {
      clock: () => 999,
      onEntry: (e) => defaultSeqEntries.push(e),
    });
    loggedDefault(s0, { type: 'SET_GREETING', payload: { greeting: '   ' } });
    expect(defaultSeqEntries).toHaveLength(0);
    loggedDefault(s0, { type: 'INCREMENT_COUNTER' });
    expect(defaultSeqEntries[0]?.seq).toBe(999);
  });

  it('catches up offline elapsed seconds deterministically in bounded steps', () => {
    const s0 = createInitialGameState('offline-seed');
    expect(resolveOfflineElapsed(s0, 0.2, gameReducer).summary).toBeNull();
    expect(resolveOfflineElapsed(s0, 60, gameReducer).summary).toEqual({
      elapsedSeconds: 60,
      ticksApplied: 1,
    });
    const resolved = resolveOfflineElapsed(s0, 125, gameReducer);
    expect(resolved.summary).toEqual({ elapsedSeconds: 125, ticksApplied: 3 });
    expect(resolved.state.elapsedSeconds).toBe(125);
  });
});
