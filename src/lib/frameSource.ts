/**
 * Platform-neutral frame/tick source seam so hooks never scatter raw timers.
 */
export interface FrameSource {
  readonly subscribe: (onTick: (deltaSeconds: number) => void) => () => void;
}

export function createIntervalFrameSource(intervalMs = 1000): FrameSource {
  return {
    subscribe: (onTick) => {
      let lastMs = Date.now();
      const id = globalThis.setInterval(() => {
        const nowMs = Date.now();
        const deltaSeconds = Math.max(0, (nowMs - lastMs) / 1000);
        lastMs = nowMs;
        onTick(deltaSeconds);
      }, intervalMs);
      return () => {
        globalThis.clearInterval(id);
      };
    },
  };
}
