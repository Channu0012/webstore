'use client';

import React from 'react';
import Link from 'next/link';
import { LinkCard } from '@/components/links/link-card';
import type { LinkRecord } from '@/types/shelfmark';

interface LinkShelfProps {
  title: string;
  subtitle?: string;
  headingId: string;
  viewAllHref?: string;
  viewAllLabel?: string;
  layout?: 'grid' | 'app-dock';
  cardVariant?: 'directory' | 'showcase';
  links: LinkRecord[];
  loading?: boolean;
  emptyMessage?: string;
  emptyAction?: { label: string; href: string };
  savedLinkIds: Set<string>;
  pendingKeys: Set<string>;
  onOpenDetail: (link: LinkRecord) => void;
  onToggleSave: (link: LinkRecord) => void;
}

export function LinkShelf({
  title,
  subtitle,
  headingId,
  viewAllHref,
  viewAllLabel = 'Explore more',
  layout = 'app-dock',
  cardVariant = 'showcase',
  links,
  loading = false,
  emptyMessage = 'No links in this shelf yet.',
  emptyAction,
  savedLinkIds,
  pendingKeys,
  onOpenDetail,
  onToggleSave,
}: LinkShelfProps) {
  const visibleLinks = layout === 'app-dock' ? links : links.slice(0, 6);

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2
            id={headingId}
            className="text-[20px] leading-7 font-semibold tracking-[-0.015em] text-primary-text sm:text-[22px]"
          >
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-0.5 text-[13px] leading-5 text-secondary-text">{subtitle}</p>
          ) : null}
        </div>

        {viewAllHref ? (
          <Link
            href={viewAllHref}
            prefetch={false}
            className="inline-flex min-h-6 shrink-0 items-center text-[13px] font-medium text-accent hover:underline"
          >
            {viewAllLabel}
          </Link>
        ) : null}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-40 animate-pulse rounded-2xl bg-subtle/75 p-4" />
          ))}
        </div>
      ) : links.length === 0 ? (
        <div className="rounded-xl border border-hairline bg-surface p-8 text-center">
          <p className="text-[14px] text-secondary-text">{emptyMessage}</p>
          {emptyAction ? (
            <Link
              href={emptyAction.href}
              className="mt-3 inline-flex h-9 items-center rounded-full bg-accent px-4 text-[13px] font-medium text-on-accent"
            >
              {emptyAction.label}
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {visibleLinks.map((link) => (
            <LinkCard
              key={link.id}
              link={link}
              variant={cardVariant}
              isSaved={savedLinkIds.has(link.id)}
              saving={pendingKeys.has(`link:${link.id}`)}
              onOpenDetail={onOpenDetail}
              onToggleSave={onToggleSave}
            />
          ))}
        </div>
      )}
    </section>
  );
}
