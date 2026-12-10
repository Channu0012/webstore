import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getPublicCollectionBySlug } from '@/lib/data/public-catalog';
import { PublicCollectionClient } from '@/components/collections/public-collection-client';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const result = await getPublicCollectionBySlug(slug);
  if (!result) {
    return { title: 'Collection not found' };
  }
  const { collection, links } = result;
  return {
    title: collection.title,
    description:
      collection.description ||
      `${collection.title} — curated by ${collection.ownerDisplayName} with ${links.length} links.`,
    alternates: {
      canonical: `/c/${encodeURIComponent(slug)}`,
    },
    openGraph: {
      title: `${collection.title} — Shelfmark`,
      description:
        collection.description ||
        `Curated by ${collection.ownerDisplayName} · ${links.length} links`,
      url: `/c/${encodeURIComponent(slug)}`,
    },
  };
}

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

  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: result.collection.title,
    description: result.collection.description,
    url: `${baseUrl}/c/${encodeURIComponent(slug)}`,
    numberOfItems: result.links.length,
  };

  return (
    <div className="space-y-6 pb-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <Link
        href="/"
        className="inline-flex min-h-6 items-center gap-1.5 text-[14px] font-medium text-secondary-text hover:text-primary-text"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Discover
      </Link>

      <PublicCollectionClient collection={result.collection} links={result.links} />
    </div>
  );
}
