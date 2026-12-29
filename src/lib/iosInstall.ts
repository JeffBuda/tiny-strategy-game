import { isRecord } from '@/lib/records';

/** Detects iOS Safari and whether the PWA is currently running in standalone mode. */
export interface IosInstallStatus {
  readonly isIos: boolean;
  readonly isStandalone: boolean;
  readonly canShowGuide: boolean;
}

function readNavigatorStandalone(): boolean {
  if (typeof navigator === 'undefined' || !isRecord(navigator)) return false;
  return navigator.standalone === true;
}

export function detectIosInstallStatus(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  standaloneProp = readNavigatorStandalone(),
  matchMediaFn = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? (q: string) => window.matchMedia(q).matches
    : () => false
): IosInstallStatus {
  const isIos = /iPad|iPhone|iPod/i.test(userAgent);
  const isStandalone = standaloneProp || matchMediaFn('(display-mode: standalone)');
  return {
    isIos,
    isStandalone,
    canShowGuide: isIos && !isStandalone,
  };
}
