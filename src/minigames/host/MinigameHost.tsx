import { Suspense } from 'react';
import type { ActiveMinigame, MinigameInputLog } from '@/engine/minigames/minigame.types';
import { MINIGAME_UIS } from '@/minigames/ui.index';

export interface MinigameHostProps {
  readonly active: ActiveMinigame;
  readonly onSubmit: (log: MinigameInputLog) => void;
  readonly onCancel: () => void;
}

/** Generic host that mounts any registered minigame slice by kind without importing slices directly. */
export function MinigameHost({ active, onSubmit, onCancel }: MinigameHostProps) {
  const Stage = MINIGAME_UIS[active.kind];
  return (
    <Suspense
      fallback={
        <div className="rounded-xl border border-border bg-card p-6 text-center text-body text-muted-foreground">
          Loading minigame…
        </div>
      }
    >
      <Stage seed={active.seed} onSubmit={onSubmit} onCancel={onCancel} />
    </Suspense>
  );
}
