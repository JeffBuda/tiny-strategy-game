import type { Meta, StoryObj } from '@storybook/react';
import { AppUpdateGroupView } from '@/components/layout/drawer/AppUpdateGroup';
import { ConsoleBufferPanel } from '@/components/layout/drawer/ConsoleBufferPanel';
import { ConsoleTab } from '@/components/layout/drawer/ConsoleTab';
import { DebugLogPanel } from '@/components/layout/drawer/DebugLogPanel';
import { PwaUpdateBanner } from '@/components/layout/PwaUpdateBanner';
import { noop } from '@/lib/noop';

function DiagnosticsShowcase() {
  return (
    <div className="space-y-6 bg-background p-4 text-foreground">
      <PwaUpdateBanner onReload={noop} onDismiss={noop} />
      <div className="pt-16">
        <AppUpdateGroupView
          version="1.0.0"
          install={{
            channel: 'evergreen',
            channelLabel: 'Evergreen (newest release)',
            address: 'https://example.github.io/example-game/',
            openedAt: null,
            versionsUrl: '/example-game/versions/',
          }}
          installedAt={1_735_000_000_000}
          checkedAt={1_735_003_600_000}
          updateReady={false}
          canCheck
          checkState="current"
          onCheck={noop}
          onReload={noop}
          forceState="idle"
          onForceUpdate={noop}
        />
      </div>
      <ConsoleTab
        entries={[
          { id: 1, command: 'version', output: 'v1.0.0 (Evergreen)', ok: true },
          { id: 2, command: 'inc 5', output: 'Counter incremented by 5.', ok: true },
        ]}
        history={['version', 'inc 5']}
        onRunCommand={noop}
        onClear={noop}
      />
      <DebugLogPanel
        entries={[
          {
            id: 1,
            timestampMs: 1_735_000_000_000,
            label: 'engine',
            text: 'Run initialized',
            category: 'engine',
          },
          {
            id: 2,
            timestampMs: 1_735_000_005_000,
            label: 'ui',
            text: 'Button clicked',
            category: 'ui',
          },
        ]}
        onClear={noop}
      />
      <ConsoleBufferPanel
        entries={[
          {
            id: 1,
            timestampMs: 1_735_000_000_000,
            level: 'warn',
            message: 'Sample warning',
            detail: null,
          },
          {
            id: 2,
            timestampMs: 1_735_000_001_000,
            level: 'error',
            message: 'Sample error',
            detail: 'Error: Sample',
          },
        ]}
        onClear={noop}
      />
    </div>
  );
}

const meta: Meta<typeof DiagnosticsShowcase> = {
  title: 'System & Diagnostics/DevAndDiagnostics',
  component: DiagnosticsShowcase,
};

export default meta;

export const Default: StoryObj<typeof DiagnosticsShowcase> = {};
