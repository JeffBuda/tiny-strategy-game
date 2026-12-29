import type { MinigameKind } from '@/engine/minigames/minigame.types';
import { lazyMinigameUi, type LazyMinigameComponent } from '@/minigames/host/lazyMinigameUi';

export const MINIGAME_UIS: Readonly<Record<MinigameKind, LazyMinigameComponent>> = {
  // BEGIN GENERATED: MINIGAME_UIS
  TAP_COUNTER: lazyMinigameUi(() =>
    import('@/minigames/tap-counter/ui/tapCounterUi').then((module) => module.TAP_COUNTER_UI)
  ),
  // END GENERATED: MINIGAME_UIS
};
