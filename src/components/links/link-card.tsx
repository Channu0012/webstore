'use client';

import React from 'react';
import Link from 'next/link';
import { Bookmark, Check, ExternalLink, AlertTriangle, RotateCw } from 'lucide-react';
import { LinkLogoTile } from '@/components/links/link-logo-tile';
import { formatCompactCount, cn } from '@/lib/utils';
import type { LinkRecord } from '@/types/shelfmark';

interface LinkCardProps {
  link: LinkRecord;
  isSaved?: boolean;
  saving?: boolean;
  onOpenDetail?: (link: LinkRecord) => void;
  onToggleSave?: (link: LinkRecord) => void;
  onRetryFetch?: (link: LinkRecord) => void;
  className?: string;
}

export function LinkCard({
  link,
  isSaved = false,
  saving = false,
  onOpenDetail,
  onToggleSave,
  onRetryFetch,
  className,
}: LinkCardProps) {
  const isPending = link.status === 'pending';
  const isError = link.status === 'error';

  return (
    <article
      className={cn(
        'card-interactive group relative flex min-w-0 flex-col justify-between rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4',
        className,
      )}
    >
      <div>
        <div className="flex items-start gap-3">
          <LinkLogoTile
            iconUrl={link.iconUrl}
            domain={link.domain}
            title={link.title}
            fallbackColor={link.fallbackColor}
            loading={isPending}
          />
          <div className="min-w-0 flex-1">
            {onOpenDetail ? (
              <button
                type="button"
                onClick={() => onOpenDetail(link)}
                title={link.title || link.domain}
                className="block w-full cursor-pointer text-left"
              >
                <h3 className="line-clamp-2 text-[15px] leading-[21px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] group-hover:text-[var(--accent-primary)]">
                  {isPending ? `Fetching ${link.domain}...` : link.title || link.domain}
                </h3>
              </button>
            ) : (
              <Link href={`/l/${link.id}`} title={link.title || link.domain} className="block">
                <h3 className="line-clamp-2 text-[15px] leading-[21px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] group-hover:text-[var(--accent-primary)]">
                  {isPending ? `Fetching ${link.domain}...` : link.title || link.domain}
                </h3>
              </Link>
            )}
            <div className="mt-0.5 flex items-center gap-1.5 text-[12px] leading-4 font-medium text-[var(--text-secondary)]">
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
            <div className="h-3.5 w-full animate-pulse rounded bg-[var(--bg-subtle)]" />
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-[var(--bg-subtle)]" />
          </div>
        ) : isError ? (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--status-warning-bg)] px-2.5 py-1.5 text-[12px] text-[var(--status-warning-fg)]">
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{link.fetchError || 'Metadata unavailable'}</span>
            </span>
            {onRetryFetch ? (
              <button
                type="button"
                onClick={() => onRetryFetch(link)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 font-semibold underline"
              >
                <RotateCw className="h-3 w-3" aria-hidden="true" />
                Retry
              </button>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 line-clamp-2 min-h-[40px] text-[14px] leading-5 text-[var(--text-secondary)]">
            {link.description || `Saved from ${link.domain}`}
          </p>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {link.tags.slice(0, 2).map((tag) => (
            <span
              key={tag}
              className="max-w-[100px] truncate rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[12px] font-medium text-[var(--text-secondary)]"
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
            className="pressable inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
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
                'pressable inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[var(--radius-pill)] px-3 text-[13px] font-medium disabled:opacity-45',
                isSaved
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text-on-soft)]'
                  : 'bg-[var(--accent-primary)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]',
              )}
            >
              {isSaved ? (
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
