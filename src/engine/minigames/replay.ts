import type { MinigameEvent, MinigameInputLog } from './minigame.types';

/** Clamps and sorts a submitted input log so replay is always bounded and deterministic. */
export function normalizeLog(log: MinigameInputLog, maxSteps: number): MinigameInputLog {
  const safeMax = Math.max(0, Math.floor(maxSteps));
  const steps = Math.min(safeMax, Math.max(0, Math.floor(log.steps)));
  const events: readonly MinigameEvent[] = [...log.events]
    .filter((event) => Number.isInteger(event.step) && event.step >= 0 && event.step <= steps)
    .toSorted((a, b) => a.step - b.step);
  return {
    seed: log.seed >>> 0,
    steps,
    events,
  };
}

/** Deterministic FNV-1a hex digest of any JSON-serializable replay result. */
export function digestReplay(payload: unknown): string {
  const text = JSON.stringify(payload);
  const hash = Array.from(text).reduce(
    (acc, ch) => Math.imul(acc ^ ch.charCodeAt(0), 16777619),
    2166136261
  );
  return (hash >>> 0).toString(16).padStart(8, '0');
}
