import { useState } from 'react';
import { ActionButton, type ActionButtonProps } from './ActionButton';
import { ModalSheet } from './ModalSheet';

export interface ConfirmActionProps {
  readonly label: string;
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly onConfirm: () => void;
  readonly variant?: ActionButtonProps['variant'];
  readonly className?: string;
  readonly disabled?: boolean;
}

export function ConfirmAction({
  label,
  title,
  description,
  confirmLabel,
  onConfirm,
  variant = 'outline',
  className,
  disabled = false,
}: ConfirmActionProps) {
  const [open, setOpen] = useState(false);

  const handleConfirm = (): void => {
    setOpen(false);
    onConfirm();
  };

  return (
    <>
      <ActionButton
        variant={variant}
        className={className}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {label}
      </ActionButton>
      <ModalSheet open={open} onOpenChange={setOpen} title={title} description={description}>
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <ActionButton variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </ActionButton>
          <ActionButton variant="destructive" onClick={handleConfirm}>
            {confirmLabel}
          </ActionButton>
        </div>
      </ModalSheet>
    </>
  );
}
