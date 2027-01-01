import { installViewportGapRecovery } from '@/lib/viewportGapRecovery';

/**
 * Syncs standalone PWA display detection and heals stale iOS WebKit viewports at boot without
 * spending a React `useEffect` slot.
 */
installViewportGapRecovery(window, document);
