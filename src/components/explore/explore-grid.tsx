'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Loader2, Sparkles, X } from 'lucide-react';
import { LinkCard } from '@/components/links/link-card';
import { LinkDetailDrawer } from '@/components/links/link-detail-drawer';
import { LinkLogoTile } from '@/components/links/link-logo-tile';
import { Button } from '@/components/ui/button';
import { PageSearchInput } from '@/components/ui/page-search-input';
import { useSaves } from '@/hooks/use-saves';
import type { DirectorySort } from '@/lib/catalog';
import { useSearchSuggestions } from '@/lib/search/use-search-suggestions';
import {
  CATEGORIES,
  CATEGORY_MAP,
  type CategoryId,
  type CollectionRecord,
  type LinkRecord,
} from '@/types/shelfmark';
import { cn } from '@/lib/utils';

export function buildExploreHref(params: {
  category?: string;
  q?: string;
  tag?: string;
  sort?: DirectorySort;
}): string {
  const sp = new URLSearchParams();
  if (params.category && params.category !== 'all') sp.set('category', params.category);
  if (params.q) sp.set('q', params.q);
  if (params.tag) sp.set('tag', params.tag);
  if (params.sort && params.sort !== 'popular') sp.set('sort', params.sort);
  const qs = sp.toString();
  return qs ? `/explore?${qs}` : '/explore';
}

const SORT_OPTIONS: Array<{ id: DirectorySort; label: string }> = [
  { id: 'popular', label: 'Most Popular' },
  { id: 'az', label: 'Name A–Z' },
  { id: 'newest', label: 'Newest' },
];

function isModifiedClick(e: React.MouseEvent<HTMLAnchorElement>): boolean {
  return e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;
}

interface DirectoryApiResponse {
  links?: LinkRecord[];
  collections?: CollectionRecord[];
  total?: number;
  page?: number;
  limit?: number;
  hasMore?: boolean;
  totalCatalogCount?: number;
  categoryCounts?: Record<CategoryId, number>;
  topTags?: Array<{ tag: string; count: number }>;
  error?: string;
}

interface ExploreGridProps {
  links: LinkRecord[];
  collections: CollectionRecord[];
  total: number;
  initialPage: number;
  limit: number;
  hasMore: boolean;
  totalCatalogCount?: number;
  categoryCounts?: Record<CategoryId, number>;
  topTags: Array<{ tag: string; count: number }>;
  category?: string;
  query?: string;
  tag?: string;
  sort?: DirectorySort;
  error?: string | null;
  permissionDenied?: boolean;
  projectId?: string;
}

export function ExploreGrid({
  links: initialLinks,
  collections: initialCollections,
  total: initialTotal,
  initialPage,
  limit,
  hasMore: initialHasMore,
  category: initialCategory,
  query: initialQuery,
  tag: initialTag,
  sort: initialSort = 'popular',
  error: initialError = null,
  permissionDenied = false,
  projectId = 'webstorehere',
}: ExploreGridProps) {
  const { savedLinkIds, pendingKeys, toggleSave } = useSaves();
  const [selectedLink, setSelectedLink] = useState<LinkRecord | null>(null);

  const [links, setLinks] = useState<LinkRecord[]>(initialLinks);
  const [collections, setCollections] = useState<CollectionRecord[]>(initialCollections);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(initialPage);
  const [hasMore, setHasMore] = useState(initialHasMore);

  const [activeCategory, setActiveCategory] = useState<string | undefined>(initialCategory);
  const [activeQuery, setActiveQuery] = useState<string | undefined>(initialQuery);
  const [searchInput, setSearchInput] = useState<string>(initialQuery ?? '');
  const [activeTag, setActiveTag] = useState<string | undefined>(initialTag);
  const [activeSort, setActiveSort] = useState<DirectorySort>(initialSort);

  const [filtering, setFiltering] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);

  const filterAbortRef = useRef<AbortController | null>(null);
  const liveDebounceRef = useRef<number | null>(null);

  const { suggestions } = useSearchSuggestions(searchInput, searchInput.trim().length > 0, 90);

  useEffect(() => {
    setLinks(initialLinks);
    setCollections(initialCollections);
    setTotal(initialTotal);
    setPage(initialPage);
    setHasMore(initialHasMore);
    setActiveCategory(initialCategory);
    setActiveQuery(initialQuery);
    setSearchInput(initialQuery ?? '');
    setActiveTag(initialTag);
    setActiveSort(initialSort);
    setErrorMsg(initialError);
    setFiltering(false);
  }, [
    initialLinks,
    initialCollections,
    initialTotal,
    initialPage,
    initialHasMore,
    initialCategory,
    initialQuery,
    initialTag,
    initialSort,
    initialError,
  ]);

  const fetchDirectoryState = useCallback(
    async (
      nextParams: { category?: string; q?: string; tag?: string; sort?: DirectorySort },
      options?: { pushUrl?: boolean; replaceUrl?: boolean },
    ) => {
      const sortVal: DirectorySort =
        nextParams.sort === 'newest' || nextParams.sort === 'az' ? nextParams.sort : 'popular';
      const nextHref = buildExploreHref({
        category: nextParams.category,
        q: nextParams.q,
        tag: nextParams.tag,
        sort: sortVal,
      });

      if (typeof window !== 'undefined') {
        if (options?.replaceUrl) {
          window.history.replaceState(window.history.state, '', nextHref);
        } else if (options?.pushUrl !== false) {
          window.history.pushState(window.history.state, '', nextHref);
        }
      }

      setActiveCategory(nextParams.category);
      setActiveQuery(nextParams.q);
      setActiveTag(nextParams.tag);
      setActiveSort(sortVal);
      setFiltering(true);
      setErrorMsg(null);

      filterAbortRef.current?.abort();
      const controller = new AbortController();
      filterAbortRef.current = controller;

      try {
        const sp = new URLSearchParams({
          page: '1',
          limit: String(limit),
          sort: sortVal,
        });
        if (nextParams.category && nextParams.category !== 'all') {
          sp.set('category', nextParams.category);
        }
        if (nextParams.q) sp.set('q', nextParams.q);
        if (nextParams.tag) sp.set('tag', nextParams.tag);

        const res = await fetch(`/api/directory?${sp.toString()}`, { signal: controller.signal });
        const payload = (await res.json().catch(() => ({}))) as DirectoryApiResponse;
        if (controller.signal.aborted) return;

        if (!res.ok) {
          setErrorMsg(payload.error || 'Unable to load directory right now.');
          return;
        }

        setLinks(payload.links ?? []);
        setCollections(payload.collections ?? []);
        setTotal(payload.total ?? 0);
        setPage(payload.page ?? 1);
        setHasMore(Boolean(payload.hasMore));
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg('Unable to update directory filter. Please try again.');
      } finally {
        if (!controller.signal.aborted) {
          setFiltering(false);
        }
      }
    },
    [limit],
  );

  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname !== '/explore') return;
      const sp = new URLSearchParams(window.location.search);
      const rawSort = sp.get('sort');
      const nextSort: DirectorySort =
        rawSort === 'newest' || rawSort === 'az' ? rawSort : 'popular';
      const nextQ = sp.get('q') || undefined;
      setSearchInput(nextQ ?? '');
      void fetchDirectoryState(
        {
          category: sp.get('category') || undefined,
          q: nextQ,
          tag: sp.get('tag') || undefined,
          sort: nextSort,
        },
        { pushUrl: false },
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      filterAbortRef.current?.abort();
      if (liveDebounceRef.current) window.clearTimeout(liveDebounceRef.current);
    };
  }, [fetchDirectoryState]);

  const handleLiveSearchChange = (nextRawValue: string) => {
    setSearchInput(nextRawValue);
    if (liveDebounceRef.current) {
      window.clearTimeout(liveDebounceRef.current);
    }
    const cleanQ = nextRawValue.trim() || undefined;
    liveDebounceRef.current = window.setTimeout(() => {
      void fetchDirectoryState(
        {
          category: activeCategory,
          q: cleanQ,
          tag: activeTag,
          sort: activeSort,
        },
        { replaceUrl: true },
      );
    }, 140);
  };

  const applyQuickQuery = (quickQ: string) => {
    if (liveDebounceRef.current) {
      window.clearTimeout(liveDebounceRef.current);
    }
    setSearchInput(quickQ);
    void fetchDirectoryState(
      {
        category: activeCategory,
        q: quickQ.trim() || undefined,
        tag: activeTag,
        sort: activeSort,
      },
      { pushUrl: true },
    );
  };

  const handleFilterClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    nextParams: { category?: string; q?: string; tag?: string; sort?: DirectorySort },
  ) => {
    if (isModifiedClick(e)) return;
    e.preventDefault();
    setSearchInput(nextParams.q ?? '');
    void fetchDirectoryState(nextParams, { pushUrl: true });
  };

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const sp = new URLSearchParams({
        page: String(nextPage),
        limit: String(limit),
        sort: activeSort,
      });
      if (activeCategory && activeCategory !== 'all') sp.set('category', activeCategory);
      if (activeQuery) sp.set('q', activeQuery);
      if (activeTag) sp.set('tag', activeTag);

      const res = await fetch(`/api/directory?${sp.toString()}`);
      if (!res.ok) return;
      const payload = (await res.json()) as DirectoryApiResponse;

      const incoming = payload.links ?? [];
      setLinks((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const merged = [...prev];
        for (const item of incoming) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        return merged;
      });
      setPage(payload.page ?? nextPage);
      setHasMore(Boolean(payload.hasMore));
    } finally {
      setLoadingMore(false);
    }
  };

  const activeCat =
    activeCategory && activeCategory in CATEGORY_MAP
      ? CATEGORY_MAP[activeCategory as CategoryId]
      : null;

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[24px] leading-8 font-bold tracking-[-0.02em] text-primary-text sm:text-[28px] sm:leading-9">
            {activeCat
              ? activeCat.label
              : activeQuery
                ? `Results for "${activeQuery}"`
                : 'Explore the Web Store'}
          </h1>
          <p className="mt-1 text-[14px] text-secondary-text">
            {activeCat
              ? `${activeCat.description} (${total.toLocaleString()} curated tools)`
              : `${total.toLocaleString()} verified tools across ${CATEGORIES.length} categories.`}
          </p>
        </div>

        <div
          className="inline-flex flex-wrap rounded-full border border-hairline bg-surface p-1"
          role="navigation"
          aria-label="Sort directory"
        >
          {SORT_OPTIONS.map((option) => {
            const href = buildExploreHref({
              category: activeCategory,
              q: activeQuery,
              tag: activeTag,
              sort: option.id,
            });
            return (
              <a
                key={option.id}
                href={href}
                onClick={(e) =>
                  handleFilterClick(e, {
                    category: activeCategory,
                    q: activeQuery,
                    tag: activeTag,
                    sort: option.id,
                  })
                }
                aria-current={activeSort === option.id ? 'page' : undefined}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center rounded-full px-3 text-[13px] font-medium whitespace-nowrap transition-colors',
                  activeSort === option.id
                    ? 'bg-accent-soft text-accent-soft-text'
                    : 'text-secondary-text hover:text-primary-text',
                )}
              >
                {option.label}
              </a>
            );
          })}
        </div>
      </div>

      {/* Crisp Single Quick Search Bar */}
      <div className="space-y-2.5">
        <PageSearchInput
          value={searchInput}
          onChange={handleLiveSearchChange}
          onClear={() => applyQuickQuery('')}
          placeholder="Search 1,100+ web apps, AI tools, or domains..."
          ariaLabel="Live search web store directory"
          clearAriaLabel="Clear directory search"
          loading={filtering}
          showShortcutHint
          size="lg"
        />

        {searchInput.trim().length > 0 && suggestions.links.length > 0 ? (
          <div
            data-testid="explore-live-suggestions"
            className="flex flex-wrap items-center gap-1.5 pt-0.5"
          >
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold tracking-wider text-muted-text uppercase">
              <Sparkles className="h-3 w-3 text-accent" aria-hidden="true" />
              Matches
            </span>
            {suggestions.links.slice(0, 5).map((item) => (
              <Link
                key={item.id}
                href={`/l/${item.id}`}
                prefetch={false}
                className="inline-flex min-h-8 items-center gap-2 rounded-full border border-hairline bg-surface py-1 pr-3 pl-1.5 text-[12px] font-medium text-primary-text transition-colors hover:border-accent hover:bg-subtle"
              >
                <LinkLogoTile
                  iconUrl={item.iconUrl}
                  domain={item.domain}
                  title={item.title}
                  fallbackColor={item.fallbackColor}
                  size="sm"
                  className="h-6 w-6 rounded-full"
                />
                <span className="max-w-36 truncate">{item.title}</span>
              </Link>
            ))}
          </div>
        ) : null}
      </div>

      {activeCat || activeTag ? (
        <div className="flex flex-wrap items-center gap-2">
          {activeCat ? (
            <a
              href={buildExploreHref({ q: activeQuery, tag: activeTag, sort: activeSort })}
              onClick={(e) =>
                handleFilterClick(e, { q: activeQuery, tag: activeTag, sort: activeSort })
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent-soft px-3 text-[12.5px] font-medium text-accent-soft-text hover:opacity-90"
            >
              <span>Category: {activeCat.label}</span>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : null}
          {activeTag ? (
            <a
              href={buildExploreHref({
                category: activeCategory,
                q: activeQuery,
                sort: activeSort,
              })}
              onClick={(e) =>
                handleFilterClick(e, {
                  category: activeCategory,
                  q: activeQuery,
                  sort: activeSort,
                })
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-3 text-[12.5px] font-medium text-accent-soft-text hover:opacity-90"
            >
              <span>#{activeTag}</span>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : null}
        </div>
      ) : null}

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg border border-status-warning-fg/40 bg-status-warning-bg p-6 text-[14px] text-status-warning-fg"
        >
          {permissionDenied
            ? `Firestore rules on project "${projectId}" are currently locked. Deploy firestore.rules in Firebase Console to enable public discovery.`
            : errorMsg}
        </div>
      ) : links.length === 0 ? (
        <div className="rounded-lg border border-hairline bg-surface p-10 text-center">
          <h2 className="text-[18px] font-semibold text-primary-text">No matching links found</h2>
          <p className="mt-1 text-[14px] text-secondary-text">
            Try clearing your filter or searching with another domain or tag.
          </p>
          <a
            href="/explore"
            onClick={(e) => handleFilterClick(e, {})}
            className="mt-4 inline-flex h-10 items-center rounded-full bg-accent px-4 text-[14px] font-medium text-on-accent"
          >
            Reset filters
          </a>
        </div>
      ) : (
        <div className={cn('space-y-6 transition-opacity', filtering && 'opacity-70')}>
          <div className="flex items-center justify-between text-[13px] text-muted-text">
            <span className="tabular-nums">
              Showing {links.length.toLocaleString()} of {total.toLocaleString()} tools
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {links.map((link) => (
              <LinkCard
                key={link.id}
                link={link}
                variant="showcase"
                isSaved={savedLinkIds.has(link.id)}
                saving={pendingKeys.has(`link:${link.id}`)}
                onOpenDetail={setSelectedLink}
                onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
              />
            ))}
          </div>

          {hasMore ? (
            <div className="flex justify-center pt-4">
              <Button
                variant="secondary"
                size="lg"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="min-w-52"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Loading more tools…
                  </>
                ) : (
                  `Load more tools (${(total - links.length).toLocaleString()} remaining)`
                )}
              </Button>
            </div>
          ) : null}
        </div>
      )}

      {selectedLink ? (
        <LinkDetailDrawer
          link={selectedLink}
          onClose={() => setSelectedLink(null)}
          allCollections={collections}
          allLinks={links}
          isSaved={savedLinkIds.has(selectedLink.id)}
          saving={pendingKeys.has(`link:${selectedLink.id}`)}
          onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
          onSelectLink={setSelectedLink}
        />
      ) : null}
    </div>
  );
}
