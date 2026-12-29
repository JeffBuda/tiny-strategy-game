import type * as React from 'react';
import { cn } from '@/lib/utils';

export interface SettingsGroupProps {
  readonly label: string;
  readonly cardClassName?: string;
  readonly children: React.ReactNode;
}

export function SettingsGroup({ label, cardClassName, children }: SettingsGroupProps) {
  return (
    <section aria-label={label} className="space-y-2">
      <h3 className="text-label font-semibold tracking-wider text-muted-foreground uppercase">
        {label}
      </h3>
      <div
        className={cn('space-y-3 rounded-xl border border-border bg-card/80 p-3.5', cardClassName)}
      >
        {children}
      </div>
    </section>
  );
}
