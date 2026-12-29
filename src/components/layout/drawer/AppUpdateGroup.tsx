import { ExternalLink } from 'lucide-react';
import { ActionButton } from '@/components/elements/ActionButton';
import { ConfirmAction } from '@/components/elements/ConfirmAction';
import { FactList, type Fact } from '@/components/elements/FactList';
import { StatusBadge } from '@/components/elements/StatusBadge';
import { UpdateStatusLine } from '@/components/layout/PwaUpdateBanner';
import { useAppInstall } from '@/hooks/useAppInstall';
import { useForceUpdate, type ForceUpdateState } from '@/hooks/useForceUpdate';
import { usePwaUpdate } from '@/hooks/usePwaUpdate';
import type { ForceUpdateOutcome } from '@/lib/forceUpdate';
import type { InstallChannel, InstallInfo } from '@/lib/installInfo';
import type { PwaUpdateStore, UpdateCheckState } from '@/lib/pwaUpdateStore';
import { formatStamp } from './formatStamp';
import { SettingsGroup } from './SettingsGroup';

const ROW_BUTTON = 'w-full lg:w-auto';

const CHECK_MESSAGE: Record<UpdateCheckState, string> = {
  idle: '',
  checking: 'Looking for a new version…',
  current: 'You have the newest version.',
  offline: 'You are offline. Connect and try again.',
  failed: 'Could not reach the server. Try again in a moment.',
};

const FORCE_MESSAGE: Record<ForceUpdateState, string> = {
  idle: '',
  working: 'Refreshing the app files…',
  offline: 'You are offline, so nothing was changed.',
  failed: 'Could not refresh the app files. Your save is untouched. Try again.',
};

const FIXED_RELEASE_MESSAGE =
  'This release is a fixed build. Newer releases are separate versions with their own saves.';

const NO_WORKER_MESSAGE =
  'Updates are not available here: this page is not running a service worker.';

function checkMessage(canCheck: boolean, state: UpdateCheckState, channel: InstallChannel): string {
  if (!canCheck) return NO_WORKER_MESSAGE;
  return state === 'current' && channel === 'release'
    ? FIXED_RELEASE_MESSAGE
    : CHECK_MESSAGE[state];
}

function stampOr(epochMs: number | null, fallback: string): string {
  return epochMs === null ? fallback : formatStamp(epochMs);
}

interface InstallFactsProps {
  readonly version?: string;
  readonly install: InstallInfo;
  readonly installedAt: number | null;
  readonly checkedAt: number | null;
}

function InstallFacts({ version, install, installedAt, checkedAt }: InstallFactsProps) {
  const facts: Fact[] = [
    ...(version ? [{ label: 'Version', value: `v${version}` }] : []),
    { label: 'Channel', value: install.channelLabel },
    { label: 'Installed / updated', value: stampOr(installedAt, 'Not recorded') },
    { label: 'Last update check', value: stampOr(checkedAt, 'Not yet') },
  ];
  return (
    <>
      <FactList facts={facts} ariaLabel="This install" />
      <div>
        <p className="text-label text-muted-foreground">Address</p>
        <p data-testid="install-address" className="font-mono text-label break-all text-foreground">
          {install.address}
        </p>
      </div>
      {install.openedAt ? (
        <p className="text-label text-warning">
          This page was opened at {install.openedAt}, but the code running is the{' '}
          {install.channelLabel} build. Check for updates, then reload.
        </p>
      ) : null}
    </>
  );
}

interface UpdateControlsProps {
  readonly channel: InstallChannel;
  readonly updateReady: boolean;
  readonly applying?: boolean;
  readonly canCheck: boolean;
  readonly checkState: UpdateCheckState;
  readonly onCheck: () => void;
  readonly onReload: () => void;
}

function UpdateControls({
  channel,
  updateReady,
  applying = false,
  canCheck,
  checkState,
  onCheck,
  onReload,
}: UpdateControlsProps) {
  if (updateReady) {
    return (
      <>
        <StatusBadge tone="success" compact className="self-start">
          Update ready
        </StatusBadge>
        <p className="text-label text-muted-foreground">
          A new version is installed. Reloading keeps your saved run.
        </p>
        <ActionButton
          variant="default"
          className={ROW_BUTTON}
          disabled={applying}
          onClick={onReload}
        >
          {applying ? 'Updating…' : 'Reload to update'}
        </ActionButton>
      </>
    );
  }
  const message = checkMessage(canCheck, checkState, channel);
  return (
    <>
      <ActionButton
        variant="outline"
        className={ROW_BUTTON}
        disabled={!canCheck || checkState === 'checking'}
        onClick={onCheck}
      >
        {checkState === 'checking' ? 'Checking…' : 'Check for updates'}
      </ActionButton>
      <UpdateStatusLine label="Update check" message={message} />
    </>
  );
}

export interface AppUpdateGroupViewProps extends Omit<UpdateControlsProps, 'channel'> {
  readonly version?: string;
  readonly install: InstallInfo;
  readonly installedAt: number | null;
  readonly checkedAt: number | null;
  readonly forceState: ForceUpdateState;
  readonly onForceUpdate: () => void;
}

export function AppUpdateGroupView({
  version,
  install,
  installedAt,
  checkedAt,
  forceState,
  onForceUpdate,
  ...controls
}: AppUpdateGroupViewProps) {
  return (
    <SettingsGroup label="Version & updates">
      <InstallFacts
        version={version}
        install={install}
        installedAt={installedAt}
        checkedAt={checkedAt}
      />
      <div className="flex flex-col gap-2">
        <UpdateControls {...controls} channel={install.channel} />
        <ConfirmAction
          label="Force UI Update (Preserve Save)"
          variant="outline"
          className={ROW_BUTTON}
          disabled={!controls.canCheck || forceState === 'working'}
          title="Force a fresh install?"
          description="Removes this app's cached files and reloads from the server. Your saved run in IndexedDB is not touched."
          confirmLabel="Force update"
          onConfirm={onForceUpdate}
        />
        <UpdateStatusLine label="Forced update" message={FORCE_MESSAGE[forceState]} />
        <a
          href={install.versionsUrl}
          data-testid="version-picker-link"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-border px-4 py-2 text-body font-medium text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span>Open Version Picker (/versions/)</span>
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>
    </SettingsGroup>
  );
}

export interface AppUpdateGroupProps {
  readonly version?: string;
  readonly store?: PwaUpdateStore;
  readonly reset?: () => Promise<ForceUpdateOutcome>;
}

export function AppUpdateGroup({ version, store, reset }: AppUpdateGroupProps) {
  const update = usePwaUpdate(store);
  const force = useForceUpdate(reset);
  const { install, installedAt } = useAppInstall();
  return (
    <AppUpdateGroupView
      version={version}
      install={install}
      installedAt={installedAt}
      checkedAt={update.lastCheckedAt}
      updateReady={update.updateReady}
      applying={update.applying}
      canCheck={update.canCheck}
      checkState={update.checkState}
      onCheck={update.checkForUpdate}
      onReload={update.applyUpdate}
      forceState={force.state}
      onForceUpdate={force.start}
    />
  );
}
