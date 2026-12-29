/**
 * Deterministic seeded PRNG (FNV-1a string hash + Mulberry32).
 * Pure functional: returns `[nextValue, nextSeed]` with zero hidden state or `Math.random()`.
 */

const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;

/** Hashes any string seed into a 32-bit unsigned integer. */
export function hashSeed(seed: string): number {
  const chars = Array.from(seed);
  const hash = chars.reduce((acc, ch) => Math.imul(acc ^ ch.charCodeAt(0), FNV_PRIME), FNV_OFFSET);
  return hash >>> 0;
}

/** Pure single step of Mulberry32: returns a float in `[0, 1)` and the next 32-bit state. */
export function nextRandom(rngState: number): {
  readonly value: number;
  readonly nextState: number;
} {
  const t0 = (rngState + 0x6d2b79f5) | 0;
  const t1 = Math.imul(t0 ^ (t0 >>> 15), t0 | 1);
  const t2 = t1 ^ (t1 + Math.imul(t1 ^ (t1 >>> 7), t1 | 61)) ^ t1;
  const value = ((t2 ^ (t2 >>> 14)) >>> 0) / 4294967296;
  return { value, nextState: t0 >>> 0 };
}

/** Returns a deterministic integer in `[min, max]` inclusive plus the next RNG state. */
export function nextRandomInt(
  rngState: number,
  min: number,
  max: number
): { readonly value: number; readonly nextState: number } {
  const low = Math.ceil(Math.min(min, max));
  const high = Math.floor(Math.max(min, max));
  const step = nextRandom(rngState);
  const span = high - low + 1;
  return {
    value: low + Math.floor(step.value * span),
    nextState: step.nextState,
  };
}
