import { useEffect } from 'react';
import { createIntervalFrameSource, type FrameSource } from '@/lib/frameSource';

const DEFAULT_FRAME_SOURCE = createIntervalFrameSource(1000);

/** Centralized engine clock: dispatches `TICK` actions via a single shared frame source. */
export function useCentralizedTick(
  onTick: (deltaSeconds: number) => void,
  enabled = true,
  source: FrameSource = DEFAULT_FRAME_SOURCE
): void {
  useEffect(() => {
    if (!enabled) return;
    return source.subscribe(onTick);
  }, [enabled, onTick, source]);
}
