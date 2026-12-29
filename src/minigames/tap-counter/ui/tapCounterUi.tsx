import { useState } from 'react';
import { ActionButton } from '@/components/elements/ActionButton';
import { ProgressMeter } from '@/components/elements/ProgressMeter';
import { StatusBadge } from '@/components/elements/StatusBadge';
import type { MinigameInputLog } from '@/engine/minigames/minigame.types';
import { targetTapsForSeed } from '../sim';

export interface MinigameUiProps {
  readonly seed: number;
  readonly onSubmit: (log: MinigameInputLog) => void;
  readonly onCancel: () => void;
}

function TapCounterStage({ seed, onSubmit, onCancel }: MinigameUiProps) {
  const target = targetTapsForSeed(seed);
  const [taps, setTaps] = useState(0);

  const handleTap = (): void => {
    const nextTaps = taps + 1;
    setTaps(nextTaps);
    if (nextTaps >= target) {
      onSubmit({
        seed,
        steps: nextTaps,
        events: Array.from({ length: nextTaps }, (_, index) => ({
          step: index + 1,
          kind: 'tap',
        })),
      });
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 rounded-xl border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-title font-semibold text-foreground">Tap Counter</h2>
        <StatusBadge tone="action" compact>{`Seed ${seed}`}</StatusBadge>
      </div>
      <p className="text-body text-muted-foreground">
        Sample game-blind minigame slice. Tap {target} times to complete and submit a deterministic
        replay log to the engine.
      </p>
      <ProgressMeter value={taps} max={target} label={`Progress ${taps} / ${target}`} />
      <div className="flex flex-wrap gap-2">
        <ActionButton variant="default" className="min-h-[44px] flex-1" onClick={handleTap}>
          {`Tap (${taps}/${target})`}
        </ActionButton>
        <ActionButton variant="outline" className="min-h-[44px]" onClick={onCancel}>
          Cancel
        </ActionButton>
      </div>
    </div>
  );
}

export const TAP_COUNTER_UI = TapCounterStage;
