import { APP_CONFIG } from '@/lib/appConfig';
import { isRecord } from '@/lib/records';
import { withStorageNamespace } from '@/lib/storageNamespace';

export const INSTALL_RECORD_KEY = withStorageNamespace(
  `${APP_CONFIG.storagePrefix}:app-install-v1`
);

export interface InstallRecord {
  readonly version: string;
  readonly since: number;
}

export type RecordStorage = Pick<Storage, 'getItem' | 'setItem'>;

function parseRecord(raw: string | null): InstallRecord | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) return null;
    const { version, since } = value;
    const valid =
      typeof version === 'string' && typeof since === 'number' && Number.isFinite(since);
    return valid ? { version, since } : null;
  } catch {
    return null;
  }
}

export function readInstallRecord(storage: RecordStorage | undefined): InstallRecord | null {
  try {
    return storage ? parseRecord(storage.getItem(INSTALL_RECORD_KEY)) : null;
  } catch {
    return null;
  }
}

export function recordRun(
  storage: RecordStorage | undefined,
  version: string,
  nowMs: number
): InstallRecord {
  const stored = readInstallRecord(storage);
  if (stored?.version === version) return stored;
  const fresh: InstallRecord = { version, since: nowMs };
  try {
    storage?.setItem(INSTALL_RECORD_KEY, JSON.stringify(fresh));
  } catch {
    // Storage unavailable (private mode or quota full).
  }
  return fresh;
}
