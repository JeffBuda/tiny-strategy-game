import { describe, expect, it } from 'vitest';
import { digestReplay, normalizeLog } from '@/engine/minigames/replay';
import { MINIGAMES, MINIGAME_GOLDENS } from '@/minigames';
import { TAP_COUNTER_GOLDEN_LOG } from '@/minigames/tap-counter/golden';
import {
  createTapCounterState,
  evaluateTapCounter,
  targetTapsForSeed,
} from '@/minigames/tap-counter/sim';

describe('tap-counter minigame contract', () => {
  it('matches its registered golden hash deterministically', () => {
    const outcome = MINIGAMES.TAP_COUNTER.evaluate(TAP_COUNTER_GOLDEN_LOG);
    expect(outcome.status).toBe('won');
    expect(digestReplay(outcome)).toBe(MINIGAME_GOLDENS.TAP_COUNTER);
  });

  it('returns lost when taps are below target and normalizes unsorted logs', () => {
    const target = targetTapsForSeed(7);
    expect(createTapCounterState(7).targetTaps).toBe(target);
    const lost = evaluateTapCounter({ seed: 7, steps: 5, events: [{ step: 1, kind: 'tap' }] });
    expect(lost.status).toBe('lost');
    expect(lost.score).toBe(0);

    const normalized = normalizeLog(
      {
        seed: 7,
        steps: 5,
        events: [
          { step: 4, kind: 'tap' },
          { step: 1, kind: 'tap' },
          { step: 99, kind: 'tap' },
        ],
      },
      10
    );
    expect(normalized.events.map((e) => e.step)).toEqual([1, 4]);
  });
});
