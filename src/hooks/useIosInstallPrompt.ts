import { useState } from 'react';
import { detectIosInstallStatus, type IosInstallStatus } from '@/lib/iosInstall';

export function useIosInstallPrompt(): IosInstallStatus {
  const [status] = useState<IosInstallStatus>(() => detectIosInstallStatus());
  return status;
}
