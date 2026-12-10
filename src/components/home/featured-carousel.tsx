'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { CATEGORY_MAP, type CollectionRecord } from '@/types/shelfmark';
import { cn, formatCompactCount } from '@/lib/utils';

interface FeaturedCarouselProps {
  collections: CollectionRecord[];
}

export function FeaturedCarousel({ collections }: FeaturedCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [hoveredOrFocused, setHoveredOrFocused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [failedIcons, setFailedIcons] = useState<Set<string>>(new Set());
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const count = collections.length;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (count <= 1 || userPaused || hoveredOrFocused || prefersReducedMotion) {
      return;
    }
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, 6000);
    return () => window.clearInterval(id);
  }, [count, userPaused, hoveredOrFocused, prefersReducedMotion]);

  if (count === 0) {
    return null;
  }

  const safeIndex = activeIndex % count;
  const current = collections[safeIndex] ?? collections[0];
  if (!current) return null;

  const catLabel = CATEGORY_MAP[current.category]?.label ?? 'Collection';
  const prevSlide = () => setActiveIndex((prev) => (prev - 1 + count) % count);
  const nextSlide = () => setActiveIndex((prev) => (prev + 1) % count);

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || count <= 1) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) nextSlide();
      else prevSlide();
    }
  };

  const accentTint = current.coverColor || '#0e6b63';

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured collections"
      onMouseEnter={() => setHoveredOrFocused(true)}
      onMouseLeave={() => setHoveredOrFocused(false)}
      onFocus={() => setHoveredOrFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setHoveredOrFocused(false);
        }
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      style={{
        backgroundImage: `radial-gradient(620px circle at 92% 12%, ${accentTint}1a, transparent 58%), radial-gradient(460px circle at 8% 92%, ${accentTint}10, transparent 55%)`,
      }}
      className="relative overflow-hidden rounded-2xl border border-hairline bg-surface p-4 shadow-xs sm:rounded-3xl sm:p-7 lg:p-8"
    >
      <div className="sr-only" aria-live="polite">
        Featured collection {safeIndex + 1} of {count}: {current.title}
      </div>

      <div
        key={current.id}
        className="animate-slide-enter grid grid-cols-1 items-center gap-5 md:grid-cols-[1.2fr_256px] md:gap-7 lg:grid-cols-[1.35fr_296px] lg:gap-10"
      >
        {/* Text & CTA Stage */}
        <div className="order-2 min-w-0 md:order-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface/90 px-3 py-0.5 text-[12px] font-semibold text-primary-text shadow-2xs">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: accentTint }}
              />
              Featured stack
            </span>
            <span className="rounded-full bg-subtle px-2.5 py-0.5 text-[12px] font-medium text-secondary-text">
              {catLabel}
            </span>
            <span className="text-[12px] font-medium text-muted-text tabular-nums">
              {current.linkCount} tools · {formatCompactCount(current.saveCount)} saves
            </span>
          </div>

          <h2 className="mt-3 text-[22px] leading-7.5 font-bold tracking-[-0.025em] text-primary-text sm:text-[26px] sm:leading-8.5 lg:text-[30px] lg:leading-9.5">
            {current.title}
          </h2>
          <p className="mt-2 line-clamp-2 max-w-[54ch] text-[14px] leading-6 text-secondary-text sm:text-[15px]">
            {current.description}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Link
              href={`/c/${current.slug}`}
              prefetch={false}
              className="pressable inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-[14px] font-semibold text-on-accent shadow-xs hover:bg-accent-hover sm:w-auto"
            >
              Explore collection
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <span className="text-[13px] font-medium text-secondary-text">
              Curated by {current.ownerDisplayName}
            </span>
          </div>
        </div>

        {/* Responsive Icon Showcase Stage (4-up bar on mobile, 2x2 Bento on md+) */}
        <div
          aria-hidden="true"
          className="order-1 rounded-2xl border border-hairline/80 bg-canvas/75 p-2.5 backdrop-blur-xs md:order-2 md:p-4"
        >
          <div className="grid grid-cols-4 gap-2 sm:gap-2.5 md:grid-cols-2 md:gap-3">
            {Array.from({ length: 4 }).map((_, idx) => {
              const icon = current.previewIcons[idx];
              const iconKey = `${current.id}:${idx}:${icon ?? ''}`;
              const showImage = Boolean(icon && !failedIcons.has(iconKey));
              const isInlineSvg = Boolean(icon?.startsWith('data:image/svg+xml'));
              const fallbackChar = (current.title || 'S').slice(0, 1).toUpperCase();
              return (
                <div
                  key={idx}
                  className={cn(
                    'relative aspect-square w-full overflow-hidden rounded-[22%] shadow-xs',
                    isInlineSvg
                      ? 'bg-transparent'
                      : 'bg-white ring-1 ring-black/[0.05] ring-inset dark:bg-white/95 dark:ring-white/[0.08]',
                  )}
                >
                  {showImage ? (
                    <img
                      src={icon}
                      alt=""
                      width={112}
                      height={112}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      fetchPriority="low"
                      decoding="async"
                      onError={() =>
                        setFailedIcons((prev) => {
                          const next = new Set(prev);
                          next.add(iconKey);
                          return next;
                        })
                      }
                      className="block h-full w-full object-cover"
                    />
                  ) : (
                    <span
                      style={{ backgroundColor: accentTint }}
                      className="flex h-full w-full items-center justify-center text-[22px] font-bold text-white sm:text-[26px]"
                    >
                      {fallbackChar}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Carousel Footer Controls */}
      {count > 1 ? (
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-hairline/80 pt-3.5 sm:mt-6 sm:pt-4">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1" role="tablist" aria-label="Featured slides">
              {collections.map((col, idx) => (
                <button
                  key={col.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeIndex}
                  aria-label={`Show ${col.title}`}
                  onClick={() => setActiveIndex(idx)}
                  className="group inline-flex h-8 min-w-6 cursor-pointer items-center justify-center rounded-full px-0.5"
                >
                  <span
                    className={cn(
                      'h-2 rounded-full transition-all duration-200',
                      idx === safeIndex
                        ? 'w-7 bg-accent'
                        : 'w-2 bg-control-border/40 group-hover:bg-control-border/75',
                    )}
                  />
                </button>
              ))}
            </div>
            <span className="hidden text-[12px] font-medium text-muted-text tabular-nums sm:inline">
              {String(safeIndex + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setUserPaused((p) => !p)}
              aria-label={userPaused ? 'Play carousel rotation' : 'Pause carousel rotation'}
              aria-pressed={userPaused}
              className="pressable inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-hairline bg-surface/80 text-secondary-text hover:border-control-border hover:text-primary-text"
            >
              {userPaused ? (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={prevSlide}
              aria-label="Previous featured collection"
              className="pressable inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-hairline bg-surface/80 text-secondary-text hover:border-control-border hover:text-primary-text"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={nextSlide}
              aria-label="Next featured collection"
              className="pressable inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-hairline bg-surface/80 text-secondary-text hover:border-control-border hover:text-primary-text"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
