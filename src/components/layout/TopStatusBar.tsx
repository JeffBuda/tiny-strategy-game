import { Terminal } from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { StatusBadge } from '@/components/elements/StatusBadge';
import { APP_CONFIG } from '@/lib/appConfig';

export interface TopStatusBarProps {
  readonly title: string;
  readonly version: string;
  readonly drawerOpen: boolean;
  readonly onToggleDrawer: () => void;
}

export function TopStatusBar({ title, version, drawerOpen, onToggleDrawer }: TopStatusBarProps) {
  return (
    <header
      data-testid="top-hud-bar"
      className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-xs"
      style={{ paddingTop: 'var(--sat)' }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-label font-medium text-muted-foreground">{APP_CONFIG.name}</p>
          <h1 data-testid="hud-title" className="truncate text-title font-bold text-foreground">
            {title}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge tone="neutral" compact className="font-mono">
            {`v${version}`}
          </StatusBadge>
          <ActionButton
            variant={drawerOpen ? 'default' : 'outline'}
            size="sm"
            className="lg:hidden"
            aria-expanded={drawerOpen}
            aria-controls="dev-tools-drawer"
            data-testid="mobile-dev-toggle"
            onClick={onToggleDrawer}
          >
            <Terminal className="h-4 w-4" aria-hidden="true" />
            <span>Dev</span>
          </ActionButton>
        </div>
      </div>
    </header>
  );
}
