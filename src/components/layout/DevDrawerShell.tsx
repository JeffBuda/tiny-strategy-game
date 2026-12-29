import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { ActionButton } from '@/components/elements/ActionButton';
import { ElementalTabs, type TabItem } from '@/components/elements/Tabs';

export interface DevDrawerShellProps {
  readonly open: boolean;
  readonly onToggleOpen: () => void;
  readonly consoleContent: React.ReactNode;
  readonly logContent: React.ReactNode;
  readonly devContent: React.ReactNode;
}

/**
 * Responsive developer tools host:
 * - On desktop (`lg:`), renders as a persistent right-hand Dev Deck beside the game canvas.
 * - On mobile, renders as an accessible collapsible bottom drawer with iOS safe-area padding.
 */
export function DevDrawerShell({
  open,
  onToggleOpen,
  consoleContent,
  logContent,
  devContent,
}: DevDrawerShellProps) {
  const [activeTab, setActiveTab] = useState('console');
  const tabs: readonly TabItem[] = [
    { value: 'console', label: 'Console', content: consoleContent },
    { value: 'log', label: 'Logs', content: logContent },
    { value: 'dev', label: 'Dev / App', content: devContent },
  ];

  return (
    <aside
      id="dev-tools-drawer"
      aria-label="Developer tools"
      className="border-t border-border bg-card/95 lg:w-[440px] lg:shrink-0 lg:border-t-0 lg:border-l"
      style={{ paddingBottom: 'var(--sab)' }}
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-2 lg:hidden">
        <span className="text-label font-semibold tracking-wider text-muted-foreground uppercase">
          Dev Tools (Console · Logs · Version)
        </span>
        <ActionButton
          variant="ghost"
          size="sm"
          aria-expanded={open}
          data-testid="drawer-collapse-button"
          onClick={onToggleOpen}
        >
          {open ? (
            <>
              <span>Hide</span>
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </>
          ) : (
            <>
              <span>Show</span>
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </ActionButton>
      </div>

      <div className={open ? 'block p-4' : 'hidden p-4 lg:block'}>
        <ElementalTabs
          ariaLabel="Developer tools tabs"
          value={activeTab}
          onValueChange={setActiveTab}
          items={tabs}
        />
      </div>
    </aside>
  );
}
