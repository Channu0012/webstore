import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getPublicLinkById } from '@/lib/data/public-catalog';
import {
  LinkDetailPageClient,
  PrivateLinkClientFallback,
} from '@/components/links/link-detail-page-client';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const data = await getPublicLinkById(id);

  if (!data) {
    return {
      title: 'Bookmark details',
      robots: { index: false, follow: false },
    };
  }

  const { link } = data;
  const title = link.title || link.domain;
  const description = link.description || `Explore ${title} (${link.domain}) on Shelfmark.`;

  return {
    title,
    description,
    alternates: {
      canonical: `/l/${encodeURIComponent(id)}`,
    },
    openGraph: {
      type: 'article',
      title: `${title} — Shelfmark`,
      description,
      url: `/l/${encodeURIComponent(id)}`,
    },
  };
}

export default async function LinkDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getPublicLinkById(id);

  return (
    <div className="max-w-210 space-y-6 pb-12">
      <Link
        href="/"
        className="inline-flex min-h-6 items-center gap-1.5 text-[14px] font-medium text-secondary-text hover:text-primary-text"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Discover
      </Link>

      {data ? (
        <LinkDetailPageClient
          link={data.link}
          collections={data.collections}
          relatedLinks={data.relatedLinks}
        />
      ) : (
        <PrivateLinkClientFallback id={id} />
      )}
    </div>
  );
}
