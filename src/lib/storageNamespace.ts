/**
 * Every deployed bundle on GitHub Pages (evergreen `/`, `/dev/`, `/prod/<version>/`) shares one
 * browser origin, so IndexedDB and localStorage names would collide without a namespace suffix.
 */
export function withStorageNamespace(
  name: string,
  namespace: string | undefined = viteEnv()?.VITE_STORAGE_NS
): string {
  const suffix = (namespace ?? '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return suffix === '' ? name : `${name}__${suffix}`;
}

function viteEnv(): Partial<ImportMetaEnv> | undefined {
  return import.meta.env;
}
