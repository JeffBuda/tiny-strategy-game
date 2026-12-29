import { APP_VERSION } from '@/lib/appVersion';

export interface DeviceInfoSnapshot {
  readonly version: string;
  readonly userAgent: string;
  readonly viewport: string;
  readonly standalone: boolean;
  readonly online: boolean;
}

export function collectDeviceInfo(): DeviceInfoSnapshot {
  const hasWindow = typeof window !== 'undefined';
  const hasNavigator = typeof navigator !== 'undefined';
  const viewport = hasWindow ? `${window.innerWidth}x${window.innerHeight}` : 'unknown';
  const standalone =
    hasWindow &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  return {
    version: APP_VERSION,
    userAgent: hasNavigator ? navigator.userAgent : 'unknown',
    viewport,
    standalone,
    online: hasNavigator ? navigator.onLine : true,
  };
}
