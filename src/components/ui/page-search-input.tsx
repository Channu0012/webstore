'use client';

import React from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface PageSearchInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  onClear?: () => void;
  onFocus?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  placeholder: string;
  ariaLabel: string;
  clearAriaLabel?: string;
  loading?: boolean;
  showShortcutHint?: boolean;
  size?: 'md' | 'lg';
  role?: React.AriaRole;
  ariaAutocomplete?: 'list' | 'none' | 'inline' | 'both';
  ariaExpanded?: boolean;
  ariaControls?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
}

export function PageSearchInput({
  value,
  onChange,
  onClear,
  onFocus,
  onKeyDown,
  placeholder,
  ariaLabel,
  clearAriaLabel = 'Clear search',
  loading = false,
  showShortcutHint = false,
  size = 'md',
  role,
  ariaAutocomplete,
  ariaExpanded,
  ariaControls,
  inputRef,
  className,
}: PageSearchInputProps) {
  const isLarge = size === 'lg';

  const handleClear = () => {
    if (onClear) {
      onClear();
    } else {
      onChange('');
    }
    inputRef?.current?.focus();
  };

  return (
    <div className={cn('relative flex items-center', className)}>
      <Search
        className={cn(
          'pointer-events-none absolute text-muted-text',
          isLarge ? 'left-4 h-4.5 w-4.5' : 'left-3.5 h-4 w-4',
        )}
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="search"
        role={role}
        value={value}
        onFocus={onFocus}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-autocomplete={ariaAutocomplete}
        aria-expanded={ariaExpanded}
        aria-controls={ariaControls}
        className={cn(
          'w-full rounded-full border border-hairline bg-surface text-[16px] text-primary-text shadow-2xs transition-colors placeholder:text-muted-text hover:border-control-border focus:border-accent focus:outline-none',
          isLarge ? 'h-12 pr-14 pl-11 sm:text-[15px]' : 'h-10 pr-12 pl-10 sm:text-[14px]',
        )}
      />
      <div className={cn('absolute flex items-center gap-1.5', isLarge ? 'right-3' : 'right-2.5')}>
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
        ) : null}
        {value ? (
          <button
            type="button"
            onClick={handleClear}
            aria-label={clearAriaLabel}
            className={cn(
              'inline-flex cursor-pointer items-center justify-center rounded-full text-muted-text transition-colors hover:bg-subtle hover:text-primary-text',
              isLarge ? 'h-8 w-8' : 'h-7 w-7',
            )}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : showShortcutHint ? (
          <kbd
            aria-hidden="true"
            className="pointer-events-none hidden rounded-sm border border-hairline bg-subtle px-1.5 py-0.5 text-[11px] font-medium text-muted-text sm:inline-block"
          >
            /
          </kbd>
        ) : null}
      </div>
    </div>
  );
}
