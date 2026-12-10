'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover border border-transparent',
  secondary: 'bg-surface text-primary-text border border-control-border hover:bg-subtle',
  soft: 'bg-accent-soft text-accent-soft-text border border-transparent hover:brightness-95 dark:hover:brightness-110',
  ghost:
    'bg-transparent text-secondary-text border border-transparent hover:bg-subtle hover:text-primary-text',
  danger: 'bg-status-danger-fg text-white border border-transparent hover:opacity-90',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-[13px] rounded-md gap-1.5',
  md: 'h-10 px-4 text-[14px] rounded-md gap-2',
  lg: 'h-11 px-5 text-[15px] rounded-full gap-2',
  icon: 'h-10 w-10 rounded-md p-0 justify-center',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      loading = false,
      disabled,
      children,
      type = 'button',
      ...props
    },
    ref,
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={cn(
          'pressable inline-flex cursor-pointer items-center justify-center font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45',
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className,
        )}
        {...props}
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {children}
      </button>
    );
  },
);

Button.displayName = 'Button';
