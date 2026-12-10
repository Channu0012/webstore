'use client';

import React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogOverlay({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn('fixed inset-0 z-50 bg-scrim transition-opacity duration-240', className)}
      {...props}
    />
  );
}

interface DialogContentProps extends React.ComponentPropsWithoutRef<
  typeof DialogPrimitive.Content
> {
  variant?: 'modal' | 'drawer-right' | 'drawer-left';
  hideClose?: boolean;
}

export const DialogContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(({ className, children, variant = 'modal', hideClose = false, ...props }, ref) => {
  const layoutClasses =
    variant === 'drawer-right'
      ? 'fixed inset-y-0 right-0 z-50 flex h-dvh w-full max-w-120 flex-col border-l border-hairline bg-surface shadow-modal'
      : variant === 'drawer-left'
        ? 'fixed inset-y-0 left-0 z-50 flex h-dvh w-70 flex-col border-r border-hairline bg-surface shadow-modal'
        : 'fixed top-1/2 left-1/2 z-50 w-[calc(100%-32px)] max-w-130 -translate-x-1/2 -translate-y-1/2 rounded-lg border border-hairline bg-surface p-6 shadow-modal';

  return (
    <DialogPrimitive.Portal>
      <DialogOverlay />
      <DialogPrimitive.Content ref={ref} className={cn(layoutClasses, className)} {...props}>
        {children}
        {!hideClose ? (
          <DialogPrimitive.Close
            aria-label="Close dialog"
            className="pressable absolute top-4 right-4 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-secondary-text hover:bg-subtle hover:text-primary-text"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </DialogPrimitive.Close>
        ) : null}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
});

DialogContent.displayName = 'DialogContent';

export function DialogTitle({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn('text-[18px] leading-6 font-semibold text-primary-text', className)}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn('mt-1 text-[14px] leading-5 text-secondary-text', className)}
      {...props}
    />
  );
}
