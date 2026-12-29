import type { MinigameBinding } from '@/engine/minigames/minigame.types';
import { evaluateTapCounter } from './sim';

export const TAP_COUNTER_BINDING: MinigameBinding = {
  kind: 'TAP_COUNTER',
  title: 'Tap Counter (Sample Slice)',
  description: 'Reach the deterministic target tap count to prove the minigame replay contract.',
  triggers: [],
  evaluate: evaluateTapCounter,
};
