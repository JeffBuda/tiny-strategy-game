import type { MinigameBinding, MinigameKind } from '@/engine/minigames/minigame.types';
// BEGIN GENERATED: MINIGAME_IMPORTS
import { TAP_COUNTER_BINDING } from '@/minigames/tap-counter/def';
import { TAP_COUNTER_GOLDEN_HASH } from '@/minigames/tap-counter/golden';
// END GENERATED: MINIGAME_IMPORTS

export const MINIGAMES: Readonly<Record<MinigameKind, MinigameBinding>> = {
  // BEGIN GENERATED: MINIGAME_DEFS
  TAP_COUNTER: TAP_COUNTER_BINDING,
  // END GENERATED: MINIGAME_DEFS
};

export const MINIGAME_GOLDENS: Readonly<Record<MinigameKind, string>> = {
  // BEGIN GENERATED: MINIGAME_GOLDENS
  TAP_COUNTER: TAP_COUNTER_GOLDEN_HASH,
  // END GENERATED: MINIGAME_GOLDENS
};
