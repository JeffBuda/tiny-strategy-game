import { useCallback, useState } from 'react';
import { ActionButton } from '@/components/elements/ActionButton';
import { ConfirmAction } from '@/components/elements/ConfirmAction';
import { InputControls } from '@/components/elements/InputControlsNamespace';
import { isControlEnabled } from '@/lib/featureFlags';
import { AppUpdateGroup } from './AppUpdateGroup';
import { SettingsGroup } from './SettingsGroup';

export interface DevTabProps {
  readonly appVersion: string;
  readonly seed: string;
  readonly showWipFeatures: boolean;
  readonly onToggleShowWipFeatures: () => void;
  readonly onExportSave: () => void;
  readonly onExportReplay?: () => void;
  readonly onImportSave: (json: string) => boolean;
  readonly onNewRun: () => void;
  readonly onOpenIosGuide: () => void;
}

const BUTTON_ROW = 'flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center';
const ROW_BUTTON = 'w-full lg:w-auto';

export function DevTab({
  appVersion,
  seed,
  showWipFeatures,
  onToggleShowWipFeatures,
  onExportSave,
  onExportReplay,
  onImportSave,
  onNewRun,
  onOpenIosGuide,
}: DevTabProps) {
  const [importStatus, setImportStatus] = useState<'idle' | 'ok' | 'error'>('idle');

  const handleImportFile = useCallback(
    (file: File): void => {
      setImportStatus('idle');
      void file.text().then((json) => {
        const ok = onImportSave(json);
        setImportStatus(ok ? 'ok' : 'error');
      });
    },
    [onImportSave]
  );

  return (
    <div className="space-y-4" data-testid="dev-tab">
      <AppUpdateGroup version={appVersion} />

      <SettingsGroup label="Save data" cardClassName={BUTTON_ROW}>
        <ActionButton variant="outline" className={ROW_BUTTON} onClick={onExportSave}>
          Export Save
        </ActionButton>
        {onExportReplay ? (
          <ActionButton
            variant="outline"
            className={ROW_BUTTON}
            data-testid="btn-dev-export-replay"
            onClick={onExportReplay}
          >
            Export Replay
          </ActionButton>
        ) : null}
        <InputControls.FileInput
          accept=".json"
          triggerLabel="Import Save"
          triggerVariant="outline"
          triggerClassName={ROW_BUTTON}
          onChange={handleImportFile}
        />
        <ConfirmAction
          label="New Run"
          variant="outline"
          className={ROW_BUTTON}
          title="Start a new run?"
          description={`Current seed is "${seed}". Starting a new run resets engine state with a fresh seed.`}
          confirmLabel="Start new run"
          onConfirm={onNewRun}
        />
        {importStatus === 'error' ? (
          <p className="w-full text-label text-danger">Invalid save JSON file.</p>
        ) : importStatus === 'ok' ? (
          <p className="w-full text-label text-success">Save imported.</p>
        ) : null}
      </SettingsGroup>

      <SettingsGroup label="Feature Flags & iOS">
        {isControlEnabled('dev.show-wip-features', showWipFeatures) ? (
          <InputControls.ToggleSwitch
            checked={showWipFeatures}
            onChange={onToggleShowWipFeatures}
            label="Show WIP Features"
          />
        ) : null}
        <ActionButton variant="outline" className={ROW_BUTTON} onClick={onOpenIosGuide}>
          iOS Install Guide
        </ActionButton>
      </SettingsGroup>
    </div>
  );
}
