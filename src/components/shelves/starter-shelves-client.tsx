'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Bookmark, Check, Layers } from 'lucide-react';
import { PageSearchInput } from '@/components/ui/page-search-input';
import { Button } from '@/components/ui/button';
import { useSaves } from '@/hooks/use-saves';
import { CATEGORY_MAP, type CollectionRecord } from '@/types/shelfmark';
import { cn, formatCompactCount } from '@/lib/utils';

type ShelfSort = 'popular' | 'tools' | 'az';

const SHELF_SORT_OPTIONS: Array<{ id: ShelfSort; label: string }> = [
  { id: 'popular', label: 'Most Popular' },
  { id: 'tools', label: 'Most Tools' },
  { id: 'az', label: 'Name A–Z' },
];

interface StarterShelvesClientProps {
  collections: CollectionRecord[];
  error?: string | null;
  permissionDenied?: boolean;
  projectId?: string;
}

export function StarterShelvesClient({
  collections,
  error = null,
  permissionDenied = false,
  projectId = 'webstorehere',
}: StarterShelvesClientProps) {
  const { savedCollectionIds, pendingKeys, toggleSave } = useSaves();
  const [searchQuery, setSearchQuery] = useState('');
  const [sort, setSort] = useState<ShelfSort>('popular');
  const [failedIcons, setFailedIcons] = useState<Set<string>>(new Set());

  const visibleCollections = useMemo(() => {
    const clean = searchQuery.trim().toLowerCase();
    const filtered = clean
      ? collections.filter(
          (col) =>
            col.title.toLowerCase().includes(clean) ||
            col.description.toLowerCase().includes(clean) ||
            col.ownerDisplayName.toLowerCase().includes(clean) ||
            col.tags.some((t) => t.toLowerCase().includes(clean)),
        )
      : [...collections];

    if (sort === 'tools') {
      filtered.sort((a, b) => b.linkCount - a.linkCount || b.saveCount - a.saveCount);
    } else if (sort === 'az') {
      filtered.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      filtered.sort((a, b) => Number(b.featured) - Number(a.featured) || b.saveCount - a.saveCount);
    }
    return filtered;
  }, [collections, searchQuery, sort]);

  return (
    <div className="space-y-6 pb-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[24px] leading-8 font-bold tracking-[-0.02em] text-primary-text sm:text-[28px] sm:leading-9">
            Curated Starter Shelves
          </h1>
          <p className="mt-1 text-[14px] text-secondary-text">
            {collections.length} curated multi-tool bundles assembled by category experts — browse,
            bookmark, or launch directly.
          </p>
        </div>

        <div
          className="inline-flex flex-wrap rounded-full border border-hairline bg-surface p-1"
          role="group"
          aria-label="Sort starter shelves"
        >
          {SHELF_SORT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSort(opt.id)}
              aria-pressed={sort === opt.id}
              className={cn(
                'inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full px-3 text-[13px] font-medium whitespace-nowrap transition-colors',
                sort === opt.id
                  ? 'bg-accent-soft text-accent-soft-text'
                  : 'text-secondary-text hover:text-primary-text',
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <PageSearchInput
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder="Search starter shelves by name, focus, or creator..."
        ariaLabel="Search curated starter shelves"
        clearAriaLabel="Clear shelves search"
        showShortcutHint
        size="lg"
      />

      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-status-warning-fg/40 bg-status-warning-bg p-5 text-[14px] text-status-warning-fg"
        >
          {permissionDenied
            ? `Firestore rules on project "${projectId}" are currently locked. Showing bundled curated shelves.`
            : error}
        </div>
      ) : null}

      {visibleCollections.length === 0 ? (
        <div className="rounded-2xl border border-hairline bg-surface p-10 text-center">
          <Layers className="mx-auto h-8 w-8 text-accent" aria-hidden="true" />
          <h2 className="mt-3 text-[18px] font-semibold text-primary-text">
            No matching starter shelves
          </h2>
          <p className="mt-1 text-[14px] text-secondary-text">
            Try searching another stack name or clear your search filter.
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setSearchQuery('')}
            className="mt-4 rounded-full"
          >
            Clear search
          </Button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between text-[13px] text-muted-text">
            <span className="tabular-nums">
              Showing {visibleCollections.length} of {collections.length} curated shelves
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleCollections.map((col) => {
              const saved = savedCollectionIds.has(col.id);
              const saving = pendingKeys.has(`collection:${col.id}`);
              const catLabel = CATEGORY_MAP[col.category]?.label ?? 'Shelf';
              const accentColor = col.coverColor || '#0e6b63';
              const fallbackChar = (col.title || 'S').slice(0, 1).toUpperCase();

              const visibleIcons = col.previewIcons.slice(0, 4);

              return (
                <article
                  key={col.id}
                  className="card-interactive group flex flex-col justify-between rounded-2xl border border-hairline bg-surface p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2">
                        {visibleIcons.length > 0 ? (
                          visibleIcons.map((icon, idx) => {
                            const iconKey = `${col.id}:${idx}:${icon}`;
                            const showImage = !failedIcons.has(iconKey);
                            const isInlineSvg = icon.startsWith('data:image/svg+xml');
                            return (
                              <div
                                key={idx}
                                className={cn(
                                  'h-10 w-10 shrink-0 overflow-hidden rounded-[22%] shadow-2xs',
                                  isInlineSvg
                                    ? 'bg-transparent'
                                    : 'bg-white ring-1 ring-black/[0.06] ring-inset dark:bg-white/95',
                                )}
                              >
                                {showImage ? (
                                  <img
                                    src={icon}
                                    alt=""
                                    width={40}
                                    height={40}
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
                                    onLoad={(e) => {
                                      if (e.currentTarget.naturalWidth === 0) {
                                        setFailedIcons((prev) => {
                                          const next = new Set(prev);
                                          next.add(iconKey);
                                          return next;
                                        });
                                      }
                                    }}
                                    className="block h-full w-full object-cover"
                                  />
                                ) : (
                                  <span
                                    style={{ backgroundColor: accentColor }}
                                    className="flex h-full w-full items-center justify-center text-[13px] font-bold text-white"
                                  >
                                    {fallbackChar}
                                  </span>
                                )}
                              </div>
                            );
                          })
                        ) : (
                          <div
                            style={{ backgroundColor: accentColor }}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[22%] text-white shadow-2xs"
                          >
                            <Layers className="h-5 w-5" aria-hidden="true" />
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={saving}
                        aria-label={saved ? `Unsave ${col.title}` : `Save ${col.title}`}
                        aria-pressed={saved}
                        onClick={() => toggleSave('collection', col.id, col.title)}
                        className={cn(
                          'pressable inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors',
                          saved
                            ? 'border-accent bg-accent-soft text-accent-soft-text'
                            : 'border-hairline bg-subtle text-secondary-text hover:border-control-border hover:text-primary-text',
                        )}
                      >
                        {saved ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2 text-[11.5px] font-medium text-muted-text">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-subtle px-2.5 py-0.5 text-secondary-text">
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: accentColor }}
                        />
                        {catLabel}
                      </span>
                      <span className="tabular-nums">
                        {col.linkCount} tools · {formatCompactCount(col.saveCount)} saves
                      </span>
                    </div>

                    <Link
                      href={`/c/${col.slug}`}
                      prefetch={false}
                      className="mt-2.5 block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <h2 className="text-[17px] leading-6 font-semibold tracking-[-0.015em] text-primary-text transition-colors group-hover:text-accent">
                        {col.title}
                      </h2>
                      <p className="mt-1 line-clamp-2 text-[13.5px] leading-5 text-secondary-text">
                        {col.description || 'Curated collection of essential web tools.'}
                      </p>
                    </Link>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-hairline/75 pt-3 text-[12px] font-medium">
                    <span className="truncate text-muted-text">
                      Curated by {col.ownerDisplayName}
                    </span>
                    <Link
                      href={`/c/${col.slug}`}
                      prefetch={false}
                      className="inline-flex shrink-0 items-center gap-1 text-accent hover:underline"
                    >
                      <span>Open stack</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
