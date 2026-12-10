'use client';

import React from 'react';
import Link from 'next/link';
import { Bookmark, Check, ExternalLink, AlertTriangle, RotateCw } from 'lucide-react';
import { LinkLogoTile } from '@/components/links/link-logo-tile';
import { formatCompactCount, cn } from '@/lib/utils';
import type { LinkRecord } from '@/types/shelfmark';

interface LinkCardProps {
  link: LinkRecord;
  variant?: 'directory' | 'showcase';
  isSaved?: boolean;
  saving?: boolean;
  onOpenDetail?: (link: LinkRecord) => void;
  onToggleSave?: (link: LinkRecord) => void;
  onRetryFetch?: (link: LinkRecord) => void;
  className?: string;
}

export function LinkCard({
  link,
  variant = 'directory',
  isSaved = false,
  saving = false,
  onOpenDetail,
  onToggleSave,
  onRetryFetch,
  className,
}: LinkCardProps) {
  const hasResolvedMetadata = Boolean(
    (link.title && link.title !== link.domain) || link.description || link.iconUrl,
  );
  const isPending = link.status === 'pending' && !hasResolvedMetadata;
  const isError = link.status === 'error';

  if (variant === 'showcase') {
    const displayName = isPending ? `Fetching ${link.domain}...` : link.title || link.domain;

    const triggerContent = (
      <>
        <div className="transition-transform duration-200 ease-out group-hover:-translate-y-1 group-hover:scale-[1.04]">
          <LinkLogoTile
            iconUrl={link.iconUrl}
            domain={link.domain}
            title={link.title}
            fallbackColor={link.fallbackColor}
            size="xl"
            loading={isPending}
          />
        </div>
        <h3 className="line-clamp-2 min-h-[2.25rem] w-full pt-0.5 text-[13.5px] leading-[1.15rem] font-semibold tracking-[-0.015em] text-primary-text transition-colors group-hover:text-accent sm:text-[14px]">
          {displayName}
        </h3>
      </>
    );

    return (
      <article
        className={cn(
          'group relative flex min-w-0 flex-col items-center rounded-2xl px-2.5 py-3 text-center transition-colors hover:bg-subtle/75',
          className,
        )}
      >
        {onOpenDetail ? (
          <button
            type="button"
            onClick={() => onOpenDetail(link)}
            title={link.title || link.domain}
            className="flex w-full cursor-pointer flex-col items-center gap-2 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {triggerContent}
          </button>
        ) : (
          <Link
            href={`/l/${link.id}`}
            prefetch={false}
            title={link.title || link.domain}
            className="flex w-full flex-col items-center gap-2 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {triggerContent}
          </Link>
        )}

        <p className="mt-0.5 w-full truncate text-[11.5px] leading-4 font-medium text-secondary-text">
          {link.domain}
        </p>

        <div className="mt-2.5 flex items-center justify-center gap-1.5">
          {onToggleSave ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => onToggleSave(link)}
              aria-pressed={isSaved}
              className={cn(
                'pressable inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors disabled:opacity-45',
                isSaved
                  ? 'border-transparent bg-accent-soft text-accent-soft-text'
                  : 'border-hairline bg-surface text-secondary-text hover:border-accent hover:text-accent',
              )}
            >
              {saving ? (
                <>{isSaved ? 'Saving...' : 'Removing...'}</>
              ) : isSaved ? (
                <>
                  <Check className="h-3 w-3" aria-hidden="true" />
                  Saved
                </>
              ) : (
                <>
                  <Bookmark className="h-3 w-3" aria-hidden="true" />
                  Save
                </>
              )}
            </button>
          ) : null}

          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${link.title || link.domain} in new tab`}
            className="pressable inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-text transition-colors hover:bg-surface hover:text-primary-text"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </article>
    );
  }

  return (
    <article
      className={cn(
        'card-interactive group relative flex min-w-0 flex-col justify-between rounded-xl border border-hairline bg-surface p-4',
        className,
      )}
    >
      <div>
        <div className="flex items-start gap-3.5">
          <LinkLogoTile
            iconUrl={link.iconUrl}
            domain={link.domain}
            title={link.title}
            fallbackColor={link.fallbackColor}
            size="md"
            loading={isPending}
          />
          <div className="min-w-0 flex-1">
            {onOpenDetail ? (
              <button
                type="button"
                onClick={() => onOpenDetail(link)}
                title={link.title || link.domain}
                className="flex min-h-6 w-full cursor-pointer items-center text-left"
              >
                <h3 className="line-clamp-2 text-[15px] leading-5.25 font-semibold tracking-[-0.01em] text-primary-text group-hover:text-accent">
                  {isPending ? `Fetching ${link.domain}...` : link.title || link.domain}
                </h3>
              </button>
            ) : (
              <Link
                href={`/l/${link.id}`}
                prefetch={false}
                title={link.title || link.domain}
                className="flex min-h-6 items-center"
              >
                <h3 className="line-clamp-2 text-[15px] leading-5.25 font-semibold tracking-[-0.01em] text-primary-text group-hover:text-accent">
                  {isPending ? `Fetching ${link.domain}...` : link.title || link.domain}
                </h3>
              </Link>
            )}
            <div className="mt-0.5 flex items-center gap-1.5 text-[12px] leading-4 font-medium text-secondary-text">
              <span className="truncate">{link.domain}</span>
              {link.saveCount > 0 ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="shrink-0 tabular-nums">
                    {formatCompactCount(link.saveCount)} saves
                  </span>
                </>
              ) : null}
            </div>
          </div>
        </div>

        {isPending ? (
          <div className="mt-3 space-y-2" aria-label="Loading metadata">
            <div className="h-3.5 w-full animate-pulse rounded bg-subtle" />
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-subtle" />
          </div>
        ) : isError ? (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-sm bg-status-warning-bg px-2.5 py-1.5 text-[12px] text-status-warning-fg">
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{link.fetchError || 'Metadata unavailable'}</span>
            </span>
            {onRetryFetch ? (
              <button
                type="button"
                onClick={() => onRetryFetch(link)}
                className="inline-flex min-h-6 shrink-0 cursor-pointer items-center gap-1 font-semibold underline"
              >
                <RotateCw className="h-3 w-3" aria-hidden="true" />
                Retry
              </button>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 line-clamp-2 min-h-10 text-[14px] leading-5 text-secondary-text">
            {link.description || `Saved from ${link.domain}`}
          </p>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-hairline pt-3">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {link.tags.slice(0, 2).map((tag) => (
            <span
              key={tag}
              className="max-w-25 truncate rounded-sm bg-subtle px-2 py-0.5 text-[12px] font-medium text-secondary-text"
            >
              {tag}
            </span>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${link.title || link.domain} in new tab`}
            className="pressable inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-text hover:bg-subtle hover:text-primary-text"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>

          {onToggleSave ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => onToggleSave(link)}
              aria-pressed={isSaved}
              className={cn(
                'pressable inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] font-medium disabled:opacity-45',
                isSaved
                  ? 'bg-accent-soft text-accent-soft-text'
                  : 'bg-accent text-on-accent hover:bg-accent-hover',
              )}
            >
              {saving ? (
                <>{isSaved ? 'Saving...' : 'Removing...'}</>
              ) : isSaved ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Saved
                </>
              ) : (
                <>
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                  Save
                </>
              )}
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
