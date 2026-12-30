import type { PRNGState } from './types';

/**
 * Pure, stateless, cross-platform deterministic PRNG (Mulberry32 counter mix).
 * Never mutates input state; returns `[value, nextRngState]`.
 */
export function nextRngFloat(state: PRNGState): {
  readonly value: number;
  readonly nextRngState: PRNGState;
} {
  const nextCount = state.callCount + 1;
  const mixed0 = Math.imul((state.seed ^ Math.imul(nextCount, 0x9e3779b9)) >>> 0, 1) >>> 0;
  const a = (mixed0 + 0x6d2b79f5) >>> 0;
  const t1 = Math.imul(a ^ (a >>> 15), a | 1) >>> 0;
  const t2 = (t1 ^ (t1 + Math.imul(t1 ^ (t1 >>> 7), t1 | 61))) >>> 0;
  const out = ((t2 ^ (t2 >>> 14)) >>> 0) / 4294967296;
  return {
    value: out,
    nextRngState: { seed: state.seed >>> 0, callCount: nextCount },
  };
}

/** Deterministic integer roll uniformly distributed in `[min, max]` inclusive. */
export function nextRngInt(
  state: PRNGState,
  min: number,
  max: number
): { readonly value: number; readonly nextRngState: PRNGState } {
  const lo = Math.trunc(Math.min(min, max));
  const hi = Math.trunc(Math.max(min, max));
  const { value, nextRngState } = nextRngFloat(state);
  const span = hi - lo + 1;
  return {
    value: lo + Math.min(span - 1, Math.floor(value * span)),
    nextRngState,
  };
}
