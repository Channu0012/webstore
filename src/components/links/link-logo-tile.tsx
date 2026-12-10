'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useCachedDomainLogo } from '@/lib/firebase/logo-cache-client';
import { buildClientFallbackLogoUrls } from '@/lib/url/logo-fallbacks';
import { cn } from '@/lib/utils';

interface LinkLogoTileProps {
  iconUrl: string | null;
  domain: string;
  title: string;
  fallbackColor: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  loading?: boolean;
  priority?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'h-10 w-10 rounded-[22%]', img: 'h-full w-full', px: 40, text: 'text-[16px]' },
  md: { box: 'h-14 w-14 rounded-[22%]', img: 'h-full w-full', px: 56, text: 'text-[22px]' },
  lg: { box: 'h-20 w-20 rounded-[22%]', img: 'h-full w-full', px: 80, text: 'text-[30px]' },
  xl: {
    box: 'h-[76px] w-[76px] sm:h-22 sm:w-22 rounded-[22%]',
    img: 'h-full w-full',
    px: 88,
    text: 'text-[32px]',
  },
} as const;

export function LinkLogoTile({
  iconUrl,
  domain,
  title,
  fallbackColor,
  size = 'md',
  loading = false,
  priority = false,
  className,
}: LinkLogoTileProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const unmountedRef = useRef(false);
  const [inView, setInView] = useState(priority);
  const cachedLogo = useCachedDomainLogo(inView && !iconUrl ? domain : '');
  const resolvedPrimary = iconUrl || cachedLogo || null;
  const [attemptIndex, setAttemptIndex] = useState(0);

  useEffect(() => {
    if (priority || inView) return;
    const node = wrapperRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    let settleTimer: number | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        const isVisible = entries.some((entry) => entry.isIntersecting);
        if (isVisible) {
          if (settleTimer === null) {
            settleTimer = window.setTimeout(() => {
              setInView(true);
              observer.disconnect();
            }, 150);
          }
        } else if (settleTimer !== null) {
          window.clearTimeout(settleTimer);
          settleTimer = null;
        }
      },
      { rootMargin: '40px' },
    );
    observer.observe(node);
    return () => {
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      observer.disconnect();
    };
  }, [priority, inView]);

  useEffect(() => {
    unmountedRef.current = false;
    const imgNode = imgRef.current;
    return () => {
      unmountedRef.current = true;
      if (imgNode) {
        imgNode.src = '';
        imgNode.removeAttribute('src');
      }
    };
  }, []);

  const candidateSrcs = useMemo(() => {
    if (!resolvedPrimary || !inView) return [];
    const fallbacks = buildClientFallbackLogoUrls(domain);
    const out: string[] = [resolvedPrimary];
    for (const fb of fallbacks) {
      if (!out.includes(fb)) out.push(fb);
    }
    return out;
  }, [resolvedPrimary, domain, inView]);

  useEffect(() => {
    setAttemptIndex(0);
  }, [resolvedPrimary, domain]);

  const dims = SIZE_MAP[size];

  if (loading) {
    return (
      <div
        aria-hidden="true"
        className={cn('shrink-0 animate-pulse bg-subtle', dims.box, className)}
      />
    );
  }

  const activeSrc = attemptIndex < candidateSrcs.length ? candidateSrcs[attemptIndex] : null;
  const isInlineSvg = Boolean(activeSrc?.startsWith('data:image/svg+xml'));

  if (activeSrc) {
    return (
      <div
        ref={wrapperRef}
        className={cn(
          'relative shrink-0 overflow-hidden shadow-xs',
          isInlineSvg
            ? 'bg-transparent'
            : 'bg-white ring-1 ring-black/[0.05] ring-inset dark:bg-white/95 dark:ring-white/[0.08]',
          dims.box,
          className,
        )}
      >
        <img
          ref={imgRef}
          src={activeSrc}
          alt=""
          width={dims.px}
          height={dims.px}
          referrerPolicy="no-referrer"
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'low'}
          decoding="async"
          onError={() => {
            if (!unmountedRef.current) setAttemptIndex((prev) => prev + 1);
          }}
          onLoad={(e) => {
            if (!unmountedRef.current && e.currentTarget.naturalWidth === 0) {
              setAttemptIndex((prev) => prev + 1);
            }
          }}
          className={cn('block h-full w-full object-cover', dims.img)}
        />
      </div>
    );
  }

  const monogram = (title || domain || '?')
    .replace(/^www\./i, '')
    .trim()
    .slice(0, 1)
    .toUpperCase();

  return (
    <div
      ref={wrapperRef}
      aria-hidden="true"
      style={{ backgroundColor: fallbackColor }}
      className={cn(
        'flex shrink-0 items-center justify-center font-bold tracking-tight text-white shadow-xs select-none',
        dims.box,
        dims.text,
        className,
      )}
    >
      {monogram}
    </div>
  );
}
