import type { MinigameInputLog } from '@/engine/minigames/minigame.types';
import { digestReplay } from '@/engine/minigames/replay';
import { evaluateTapCounter } from './sim';

export const TAP_COUNTER_GOLDEN_LOG: MinigameInputLog = {
  seed: 42,
  steps: 10,
  events: [
    { step: 1, kind: 'tap' },
    { step: 2, kind: 'tap' },
    { step: 3, kind: 'tap' },
    { step: 4, kind: 'tap' },
    { step: 5, kind: 'tap' },
  ],
};

/** Golden digest checked by the minigame contract test to catch accidental replay drift. */
export const TAP_COUNTER_GOLDEN_HASH = digestReplay(evaluateTapCounter(TAP_COUNTER_GOLDEN_LOG));
