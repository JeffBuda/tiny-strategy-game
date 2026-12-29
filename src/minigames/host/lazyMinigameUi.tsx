import { lazy, type ComponentType } from 'react';
import type { MinigameInputLog } from '@/engine/minigames/minigame.types';

export interface MinigameStageProps {
  readonly seed: number;
  readonly onSubmit: (log: MinigameInputLog) => void;
  readonly onCancel: () => void;
}

export type LazyMinigameComponent = ComponentType<MinigameStageProps>;

export function lazyMinigameUi(
  loader: () => Promise<ComponentType<MinigameStageProps>>
): LazyMinigameComponent {
  return lazy(() => loader().then((Component) => ({ default: Component })));
}
