import { useState } from 'react';
import { BattleLogPanel } from '@/components/battle/drawer/BattleLogPanel';
import { ElementalTabs, type TabItem } from '@/components/elements/Tabs';
import { LogTab } from '@/components/layout/drawer/LogTab';
import type { BattleLogEntryView } from '@/hooks/useBattleDerived';
import type { LogEntry } from '@/lib/logStorage';

export interface LogDrawerTabProps {
  readonly battleEntries: readonly BattleLogEntryView[];
  readonly stateEntries: readonly LogEntry[];
  readonly onClearStateLogs: () => void;
  readonly getDiagnosticBundle: () => string;
}

export function LogDrawerTab({
  battleEntries,
  stateEntries,
  onClearStateLogs,
  getDiagnosticBundle,
}: LogDrawerTabProps) {
  const [subTab, setSubTab] = useState('battle');
  const items: readonly TabItem[] = [
    {
      value: 'battle',
      label: `Battle (${battleEntries.length})`,
      content: <BattleLogPanel entries={battleEntries} />,
    },
    {
      value: 'diagnostics',
      label: 'Diagnostics',
      content: (
        <LogTab
          stateEntries={stateEntries}
          onClearStateLogs={onClearStateLogs}
          getDiagnosticBundle={getDiagnosticBundle}
        />
      ),
    },
  ];

  return (
    <div data-testid="drawer-log-tab">
      <ElementalTabs
        ariaLabel="Log view sections"
        value={subTab}
        onValueChange={setSubTab}
        items={items}
      />
    </div>
  );
}
