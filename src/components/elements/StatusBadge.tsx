import type * as React from 'react';
import { cn } from '@/lib/utils';

export type StatusTone = 'neutral' | 'action' | 'success' | 'caution' | 'danger';

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'border-border bg-secondary/70 text-foreground',
  action: 'border-primary/40 bg-primary/15 text-primary',
  success: 'border-success-border bg-success-bg text-success',
  caution: 'border-warning-border bg-warning-bg text-warning',
  danger: 'border-danger-border bg-danger-bg text-danger',
};

export interface StatusBadgeProps {
  readonly tone?: StatusTone;
  readonly compact?: boolean;
  readonly className?: string;
  readonly testId?: string;
  readonly children: React.ReactNode;
}

export function StatusBadge({
  tone = 'neutral',
  compact = false,
  className,
  testId,
  children,
}: StatusBadgeProps) {
  return (
    <span
      data-testid={testId}
      className={cn(
        'inline-flex items-center rounded-full border font-medium',
        compact ? 'px-2 py-0.5 text-label' : 'px-2.5 py-1 text-label',
        TONE_CLASSES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
