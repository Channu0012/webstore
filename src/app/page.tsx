import React from 'react';
import Link from 'next/link';
import { ArrowRight, FolderKanban, RefreshCw } from 'lucide-react';
import { getHomeCatalogData } from '@/lib/data/public-catalog';
import { LinkCard } from '@/components/links/link-card';
import { formatCompactCount } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const { featuredCollections, trendingLinks, newestLinks, error } = await getHomeCatalogData();

  return (
    <div className="space-y-8 pb-12">
      {/* Header Banner */}
      <section aria-labelledby="home-heading" className="space-y-2">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1
              id="home-heading"
              className="text-[28px] leading-9 font-bold tracking-[-0.02em] text-[var(--text-primary)] sm:text-[32px] sm:leading-10"
            >
              Discover curated links &amp; shelves
            </h1>
            <p className="mt-1 max-w-[640px] text-[15px] leading-6 text-[var(--text-secondary)]">
              Paste any URL to save site logos and metadata automatically, or browse public
              collections built by engineers and designers.
            </p>
          </div>
          <Link
            href="/explore"
            className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--accent-primary)] hover:underline"
          >
            Browse directory
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {error ? (
        <section
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--status-danger-fg)] bg-[var(--status-danger-bg)] p-6 sm:flex-row sm:items-center"
        >
          <div>
            <h2 className="text-[16px] font-semibold text-[var(--status-danger-fg)]">
              Unable to load catalog right now
            </h2>
            <p className="mt-1 text-[14px] text-[var(--text-primary)]">
              Check your connection or Firebase emulator status and try again.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] bg-[var(--status-danger-fg)] px-4 text-[14px] font-medium text-white"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </Link>
        </section>
      ) : null}

      {/* Featured Collections Preview */}
      <section aria-labelledby="featured-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2
            id="featured-heading"
            className="text-[22px] leading-7 font-semibold tracking-[-0.015em] text-[var(--text-primary)]"
          >
            Featured collections
          </h2>
          <Link
            href="/explore"
            className="text-[14px] font-medium text-[var(--accent-primary)] hover:underline"
          >
            See all
          </Link>
        </div>

        {featuredCollections.length === 0 ? (
          <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
            <FolderKanban className="mx-auto h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="mt-3 text-[16px] font-semibold text-[var(--text-primary)]">
              No featured collections yet
            </p>
            <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
              Seed the local emulator or publish your first public collection to see it here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {featuredCollections.slice(0, 2).map((col) => (
              <Link
                key={col.id}
                href={`/c/${col.slug}`}
                className="card-interactive flex flex-col justify-between rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-[var(--radius-pill)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--accent-text-on-soft)]">
                      Featured shelf
                    </span>
                    <span className="text-[12px] font-medium text-[var(--text-secondary)] tabular-nums">
                      {col.linkCount} links · {formatCompactCount(col.saveCount)} saves
                    </span>
                  </div>
                  <h3 className="mt-3 text-[20px] leading-7 font-semibold text-[var(--text-primary)]">
                    {col.title}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-[14px] leading-5 text-[var(--text-secondary)]">
                    {col.description}
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-[var(--border-hairline)] pt-3.5 text-[13px]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Curated by {col.ownerDisplayName}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary)]">
                    Open shelf
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Trending Shelf */}
      <section aria-labelledby="trending-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2
            id="trending-heading"
            className="text-[22px] leading-7 font-semibold tracking-[-0.015em] text-[var(--text-primary)]"
          >
            Trending
          </h2>
          <Link
            href="/explore"
            className="text-[14px] font-medium text-[var(--accent-primary)] hover:underline"
          >
            View all
          </Link>
        </div>

        {trendingLinks.length === 0 ? (
          <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center text-[14px] text-[var(--text-secondary)]">
            No public links published yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {trendingLinks.slice(0, 6).map((link) => (
              <LinkCard key={link.id} link={link} />
            ))}
          </div>
        )}
      </section>

      {/* New Shelf */}
      <section aria-labelledby="new-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2
            id="new-heading"
            className="text-[22px] leading-7 font-semibold tracking-[-0.015em] text-[var(--text-primary)]"
          >
            New additions
          </h2>
          <Link
            href="/explore"
            className="text-[14px] font-medium text-[var(--accent-primary)] hover:underline"
          >
            View all
          </Link>
        </div>

        {newestLinks.length === 0 ? (
          <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center text-[14px] text-[var(--text-secondary)]">
            New public additions will appear here.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {newestLinks.slice(0, 4).map((link) => (
              <LinkCard key={link.id} link={link} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
