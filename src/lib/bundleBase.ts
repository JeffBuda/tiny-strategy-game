const BASE_PATTERN = /^\/(?:[A-Za-z0-9_~-][A-Za-z0-9._~-]*\/)*$/;

export function resolveBundleBase(requested: string | undefined, fallback: string): string {
  if (requested === undefined || requested === '') return fallback;
  if (!BASE_PATTERN.test(requested)) {
    throw new Error(
      `Invalid BUNDLE_BASE "${requested}": it must start and end with "/" and use plain path segments.`
    );
  }
  return requested;
}
