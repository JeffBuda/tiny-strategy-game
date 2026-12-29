import { useState } from 'react';
import { describeInstall, type InstallInfo } from '@/lib/installInfo';
import { readInstallRecord, recordRun, type RecordStorage } from '@/lib/installRecord';

export function pageStorage(): RecordStorage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

export function recordAppRun(version: string): void {
  recordRun(pageStorage(), version, Date.now());
}

export interface AppInstall {
  readonly install: InstallInfo;
  readonly installedAt: number | null;
}

function pageOf(baseUrl: string): Pick<Location, 'origin' | 'pathname'> {
  return typeof window === 'undefined'
    ? { origin: '', pathname: baseUrl }
    : { origin: window.location.origin, pathname: window.location.pathname };
}

export function useAppInstall(baseUrl: string = import.meta.env.BASE_URL): AppInstall {
  const [value] = useState<AppInstall>(() => ({
    install: describeInstall(baseUrl, pageOf(baseUrl)),
    installedAt: readInstallRecord(pageStorage())?.since ?? null,
  }));
  return value;
}
