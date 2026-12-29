import type * as React from 'react';
import { cn } from '@/lib/utils';

export interface ScrollableListProps extends React.HTMLAttributes<HTMLDivElement> {
  readonly maxHeight?: string;
}

export function ScrollableList({
  maxHeight = 'max-h-[300px]',
  className,
  children,
  ...props
}: ScrollableListProps) {
  return (
    <div className={cn('overflow-y-auto overscroll-contain', maxHeight, className)} {...props}>
      {children}
    </div>
  );
}
