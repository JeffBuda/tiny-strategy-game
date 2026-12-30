import { useState } from 'react';
import { Wrench } from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { ElementalTabs, type TabItem } from '@/components/elements/Tabs';
import { ConsoleTab } from '@/components/layout/drawer/ConsoleTab';
import { DevTab } from '@/components/layout/drawer/DevTab';
import type { DebugConsoleEntry } from '@/lib/debugConsole/types';

export interface DebugDrawerTabProps {
  readonly appVersion: string;
  readonly seed: string;
  readonly showWipFeatures: boolean;
  readonly consoleEntries: readonly DebugConsoleEntry[];
  readonly consoleHistory: readonly string[];
  readonly onRunCommand: (line: string) => void;
  readonly onClearConsole: () => void;
  readonly onToggleShowWipFeatures: () => void;
  readonly onExportSave: () => void;
  readonly onExportReplay: () => void;
  readonly onImportSave: (json: string) => boolean;
  readonly onNewRun: () => void;
  readonly onOpenIosGuide: () => void;
  readonly onOpenDiagnostics: () => void;
}

export function DebugDrawerTab({
  appVersion,
  seed,
  showWipFeatures,
  consoleEntries,
  consoleHistory,
  onRunCommand,
  onClearConsole,
  onToggleShowWipFeatures,
  onExportSave,
  onExportReplay,
  onImportSave,
  onNewRun,
  onOpenIosGuide,
  onOpenDiagnostics,
}: DebugDrawerTabProps) {
  const [subTab, setSubTab] = useState('console');
  const items: readonly TabItem[] = [
    {
      value: 'console',
      label: 'Console',
      content: (
        <ConsoleTab
          entries={consoleEntries}
          history={consoleHistory}
          onRunCommand={onRunCommand}
          onClear={onClearConsole}
        />
      ),
    },
    {
      value: 'dev',
      label: 'Dev / App',
      content: (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 p-3">
            <div>
              <p className="text-body font-medium text-foreground">Diagnostics Hub</p>
              <p className="text-label text-muted-foreground">
                Starter sandbox, RNG counter, Playground, and Minigame host.
              </p>
            </div>
            <ActionButton
              size="sm"
              variant="outline"
              data-testid="btn-open-diagnostics"
              aria-label="Open Diagnostics Hub"
              onClick={onOpenDiagnostics}
            >
              <Wrench className="h-4 w-4" aria-hidden="true" />
              <span>Open</span>
            </ActionButton>
          </div>

          <DevTab
            appVersion={appVersion}
            seed={seed}
            showWipFeatures={showWipFeatures}
            onToggleShowWipFeatures={onToggleShowWipFeatures}
            onExportSave={onExportSave}
            onExportReplay={onExportReplay}
            onImportSave={onImportSave}
            onNewRun={onNewRun}
            onOpenIosGuide={onOpenIosGuide}
          />
        </div>
      ),
    },
  ];

  return (
    <div data-testid="drawer-debug-tab">
      <ElementalTabs
        ariaLabel="Debug tool sections"
        value={subTab}
        onValueChange={setSubTab}
        items={items}
      />
    </div>
  );
}
