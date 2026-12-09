'use client';

import React, { useState } from 'react';
import { cn } from '@/lib/utils';

interface LinkLogoTileProps {
  iconUrl: string | null;
  domain: string;
  title: string;
  fallbackColor: string;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'h-9 w-9 rounded-[8px]', img: 'h-5 w-5', text: 'text-[14px]' },
  md: { box: 'h-12 w-12 rounded-[var(--radius-md)]', img: 'h-7 w-7', text: 'text-[18px]' },
  lg: { box: 'h-18 w-18 rounded-[14px]', img: 'h-10 w-10', text: 'text-[26px]' },
} as const;

export function LinkLogoTile({
  iconUrl,
  domain,
  title,
  fallbackColor,
  size = 'md',
  loading = false,
  className,
}: LinkLogoTileProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const dims = SIZE_MAP[size];

  if (loading) {
    return (
      <div
        aria-hidden="true"
        className={cn('shrink-0 animate-pulse bg-[var(--bg-subtle)]', dims.box, className)}
      />
    );
  }

  if (iconUrl && !imgFailed) {
    return (
      <div
        className={cn(
          'flex shrink-0 items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1.5',
          dims.box,
          className,
        )}
      >
        <img
          src={iconUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className={cn('rounded-[4px] object-contain', dims.img)}
        />
      </div>
    );
  }

  const monogram = (domain || title || '?')
    .replace(/^www\./, '')
    .slice(0, 1)
    .toUpperCase();

  return (
    <div
      aria-hidden="true"
      style={{ backgroundColor: fallbackColor }}
      className={cn(
        'flex shrink-0 items-center justify-center font-semibold text-white select-none',
        dims.box,
        dims.text,
        className,
      )}
    >
      {monogram}
    </div>
  );
}
