import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { getPublicLinkById } from '@/lib/data/public-catalog';
import { LinkLogoTile } from '@/components/links/link-logo-tile';
import { formatCompactCount } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function LinkDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const link = await getPublicLinkById(id);

  if (!link) {
    notFound();
  }

  return (
    <div className="max-w-[840px] space-y-6 pb-12">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Discover
      </Link>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <LinkLogoTile
            iconUrl={link.iconUrl}
            domain={link.domain}
            title={link.title}
            fallbackColor={link.fallbackColor}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-[24px] leading-8 font-bold tracking-[-0.02em] text-[var(--text-primary)]">
              {link.title || link.domain}
            </h1>
            <p className="mt-1 text-[14px] text-[var(--text-secondary)] tabular-nums">
              {link.domain} · {formatCompactCount(link.saveCount)} saves
            </p>
            <p className="mt-4 text-[15px] leading-6 text-[var(--text-primary)]">
              {link.description || `Saved from ${link.domain}`}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {link.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  {tag}
                </span>
              ))}
            </div>
            <div className="mt-6">
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="pressable inline-flex h-11 items-center gap-2 rounded-[var(--radius-pill)] bg-[var(--accent-primary)] px-5 text-[14px] font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
              >
                Visit site
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
