import { useState } from 'react';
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
