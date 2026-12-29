import { useId, useRef, type KeyboardEvent } from 'react';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { ActionButton, type ActionButtonProps } from './ActionButton';

export interface ToggleSwitchProps {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label: string;
  readonly switchClassName?: string;
}

export function ToggleSwitch({ checked, onChange, label, switchClassName }: ToggleSwitchProps) {
  const id = useId();
  return (
    <div className={cn('flex min-h-[44px] items-center justify-between gap-3', switchClassName)}>
      <label htmlFor={id} className="cursor-pointer text-body font-medium text-foreground">
        {label}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export interface SelectOption {
  readonly value: string;
  readonly label: string;
}

export interface SelectFieldProps {
  readonly ariaLabel: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly options: readonly SelectOption[];
  readonly className?: string;
}

export function SelectField({ ariaLabel, value, onChange, options, className }: SelectFieldProps) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        'min-h-[44px] w-full rounded-lg border border-border bg-muted px-3 py-2 text-body text-foreground focus-visible:outline-2 focus-visible:outline-ring',
        className
      )}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export interface TextFieldProps {
  readonly ariaLabel: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  readonly className?: string;
  readonly testId?: string;
  readonly autoComplete?: string;
  readonly spellCheck?: boolean;
}

export function TextField({
  ariaLabel,
  value,
  onChange,
  placeholder,
  onKeyDown,
  className,
  testId,
  autoComplete = 'off',
  spellCheck = false,
}: TextFieldProps) {
  return (
    <input
      type="text"
      aria-label={ariaLabel}
      data-testid={testId}
      value={value}
      placeholder={placeholder}
      autoComplete={autoComplete}
      spellCheck={spellCheck}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      className={cn(
        'min-h-[44px] w-full rounded-lg border border-border bg-muted px-3 py-2 text-body text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring',
        className
      )}
    />
  );
}

export interface FileInputProps {
  readonly accept?: string;
  readonly triggerLabel: string;
  readonly triggerVariant?: ActionButtonProps['variant'];
  readonly triggerClassName?: string;
  readonly disabled?: boolean;
  readonly onChange: (file: File) => void;
}

export function FileInput({
  accept,
  triggerLabel,
  triggerVariant = 'outline',
  triggerClassName,
  disabled = false,
  onChange,
}: FileInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        aria-label={triggerLabel}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onChange(file);
          event.target.value = '';
        }}
      />
      <ActionButton
        variant={triggerVariant}
        className={triggerClassName}
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        {triggerLabel}
      </ActionButton>
    </>
  );
}
