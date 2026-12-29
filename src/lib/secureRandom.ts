/** Generates a random seed string using Web Crypto (never Math.random). */
export function generateRunSeed(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `run-${hex}`;
  }
  return `run-${String(Date.now())}`;
}
