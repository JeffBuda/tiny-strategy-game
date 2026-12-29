import type * as React from 'react';
import { Button, type ButtonProps } from '@/components/ui/button';

export interface ActionButtonProps extends Omit<ButtonProps, 'size'> {
  readonly size?: 'default' | 'sm' | 'lg' | 'icon';
  readonly iconOnly?: boolean;
}

/** Elemental primary button primitive used by every screen and panel. */
export function ActionButton({
  iconOnly = false,
  size = 'default',
  ...props
}: ActionButtonProps): React.JSX.Element {
  return <Button size={iconOnly ? 'icon' : size} {...props} />;
}
