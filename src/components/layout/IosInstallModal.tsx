import { ActionButton } from '@/components/elements/ActionButton';
import { ModalSheet } from '@/components/elements/ModalSheet';
import { StatusBadge } from '@/components/elements/StatusBadge';
import { APP_CONFIG } from '@/lib/appConfig';

export interface IosInstallModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly isStandalone: boolean;
}

export function IosInstallModal({ open, onOpenChange, isStandalone }: IosInstallModalProps) {
  return (
    <ModalSheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Install ${APP_CONFIG.name} on iOS`}
      description="Add this PWA to your iPhone or iPad Home Screen for full-screen offline play."
    >
      <div className="space-y-3">
        <StatusBadge tone={isStandalone ? 'success' : 'action'} compact>
          {isStandalone ? 'Running in standalone PWA mode' : 'Running in browser tab'}
        </StatusBadge>
        <ol className="list-decimal space-y-2 pl-5 text-body text-foreground">
          <li>Open this app in Safari on iOS.</li>
          <li>Tap the Share icon at the bottom of Safari.</li>
          <li>Scroll down and tap &quot;Add to Home Screen&quot;.</li>
          <li>Launch from the Home Screen icon for full safe-area standalone mode.</li>
        </ol>
        <div className="flex justify-end pt-2">
          <ActionButton onClick={() => onOpenChange(false)}>Done</ActionButton>
        </div>
      </div>
    </ModalSheet>
  );
}
