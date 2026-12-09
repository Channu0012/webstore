import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getPublicCollectionBySlug } from '@/lib/data/public-catalog';
import { LinkCard } from '@/components/links/link-card';
import { formatCompactCount } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function PublicCollectionPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = await getPublicCollectionBySlug(slug);

  if (!result) {
    notFound();
  }

  const { collection, links } = result;

  return (
    <div className="space-y-6 pb-12">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Discover
      </Link>

      <header className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8">
        <span className="inline-flex items-center rounded-[var(--radius-pill)] bg-[var(--accent-soft)] px-3 py-1 text-[12px] font-semibold text-[var(--accent-text-on-soft)]">
          Public collection
        </span>
        <h1 className="mt-3 text-[28px] leading-9 font-bold tracking-[-0.02em] text-[var(--text-primary)]">
          {collection.title}
        </h1>
        <p className="mt-2 max-w-[720px] text-[15px] leading-6 text-[var(--text-secondary)]">
          {collection.description}
        </p>
        <p className="mt-4 text-[13px] font-medium text-[var(--text-muted)] tabular-nums">
          Curated by {collection.ownerDisplayName} · {links.length} links ·{' '}
          {formatCompactCount(collection.saveCount)} saves
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {links.map((link) => (
          <LinkCard key={link.id} link={link} />
        ))}
      </div>
    </div>
  );
}
