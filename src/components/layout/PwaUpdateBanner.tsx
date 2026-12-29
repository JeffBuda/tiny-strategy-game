import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import { usePwaUpdate } from '@/hooks/usePwaUpdate';
import type { PwaUpdateStore } from '@/lib/pwaUpdateStore';
import { cn } from '@/lib/utils';

export interface PwaUpdateBannerProps {
  readonly onReload: () => void;
  readonly onDismiss: () => void;
  readonly applying?: boolean;
}

/** Non-modal "new version ready" banner; never interrupts an active game session. */
export function PwaUpdateBanner({ onReload, onDismiss, applying = false }: PwaUpdateBannerProps) {
  return (
    <div
      role="status"
      data-testid="pwa-update-banner"
      className="fixed inset-x-3 z-50 mx-auto flex max-w-md items-center gap-2 rounded-xl border border-border bg-card p-3 shadow-lg"
      style={{ top: 'calc(var(--sat) + 0.5rem)' }}
    >
      <StatusBadge tone="success">Update</StatusBadge>
      <p className="min-w-0 flex-1 text-label text-foreground">
        A new version is ready. Reloading keeps your saved state.
      </p>
      <ActionButton variant="default" size="sm" disabled={applying} onClick={onReload}>
        {applying ? 'Updating…' : 'Reload'}
      </ActionButton>
      <ActionButton size="sm" variant="ghost" onClick={onDismiss}>
        Later
      </ActionButton>
    </div>
  );
}

export function PwaUpdatePrompt({ store }: { readonly store?: PwaUpdateStore }) {
  const { updateReady, applying, applyUpdate, dismiss } = usePwaUpdate(store);
  if (!updateReady) return null;
  return <PwaUpdateBanner onReload={applyUpdate} onDismiss={dismiss} applying={applying} />;
}

export interface UpdateStatusLineProps {
  readonly label: string;
  readonly message: string;
}

export function UpdateStatusLine({ label, message }: UpdateStatusLineProps) {
  return (
    <p
      role="status"
      aria-label={label}
      className={cn('text-label text-muted-foreground', !message && 'sr-only')}
    >
      {message}
    </p>
  );
}
