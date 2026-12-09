import React from 'react';
import Link from 'next/link';
import { getPublicExploreData } from '@/lib/data/public-catalog';
import { LinkCard } from '@/components/links/link-card';
import { CATEGORIES, CATEGORY_MAP, type CategoryId } from '@/types/shelfmark';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string }>;
}) {
  const { category, q } = await searchParams;
  const { links, error } = await getPublicExploreData({ category, query: q });
  const activeCat =
    category && category in CATEGORY_MAP ? CATEGORY_MAP[category as CategoryId] : null;

  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="text-[28px] leading-9 font-bold tracking-[-0.02em] text-[var(--text-primary)]">
          {activeCat ? activeCat.label : q ? `Results for "${q}"` : 'Explore all public links'}
        </h1>
        <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
          {activeCat
            ? activeCat.description
            : 'Browse curated bookmarks shared across public Shelfmark collections.'}
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="navigation" aria-label="Filter by category">
        <Link
          href={q ? `/explore?q=${encodeURIComponent(q)}` : '/explore'}
          className={cn(
            'inline-flex h-9 items-center rounded-[var(--radius-pill)] border px-3.5 text-[13px] font-medium transition-colors',
            !category
              ? 'border-transparent bg-[var(--accent-soft)] text-[var(--accent-text-on-soft)]'
              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]',
          )}
        >
          All categories
        </Link>
        {CATEGORIES.map((cat) => {
          const href = q
            ? `/explore?category=${cat.id}&q=${encodeURIComponent(q)}`
            : `/explore?category=${cat.id}`;
          return (
            <Link
              key={cat.id}
              href={href}
              className={cn(
                'inline-flex h-9 items-center rounded-[var(--radius-pill)] border px-3.5 text-[13px] font-medium transition-colors',
                category === cat.id
                  ? 'border-transparent bg-[var(--accent-soft)] text-[var(--accent-text-on-soft)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]',
              )}
            >
              {cat.label}
            </Link>
          );
        })}
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-lg)] border border-[var(--status-danger-fg)] bg-[var(--status-danger-bg)] p-6 text-[14px] text-[var(--status-danger-fg)]"
        >
          {error}
        </div>
      ) : links.length === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center">
          <h2 className="text-[18px] font-semibold text-[var(--text-primary)]">
            No matching links found
          </h2>
          <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
            Try clearing your filter or searching with another domain or tag.
          </p>
          <Link
            href="/explore"
            className="mt-4 inline-flex h-10 items-center rounded-[var(--radius-pill)] bg-[var(--accent-primary)] px-4 text-[14px] font-medium text-[var(--on-accent)]"
          >
            Reset filters
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {links.map((link) => (
            <LinkCard key={link.id} link={link} />
          ))}
        </div>
      )}
    </div>
  );
}
