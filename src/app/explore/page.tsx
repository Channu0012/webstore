import React from 'react';
import type { Metadata } from 'next';
import { getPublicExploreData } from '@/lib/data/public-catalog';
import type { DirectorySort } from '@/lib/catalog';
import { ExploreGrid } from '@/components/explore/explore-grid';
import { CATEGORY_MAP, type CategoryId } from '@/types/shelfmark';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string; tag?: string; sort?: string }>;
}): Promise<Metadata> {
  const { category, q, tag } = await searchParams;
  const activeCat =
    category && category in CATEGORY_MAP ? CATEGORY_MAP[category as CategoryId] : null;

  const title = q
    ? `Results for "${q}"`
    : activeCat
      ? `${activeCat.label} Web Tools`
      : tag
        ? `#${tag} Tools & Resources`
        : 'Explore 1,000+ Curated Web Tools';

  const description = activeCat
    ? `${activeCat.description}. Browse curated bookmarks and verified tools in ${activeCat.label}.`
    : 'Browse, filter, and search 1,000+ curated AI tools, developer platforms, design systems, and productivity bookmarks.';

  const canonicalParams = new URLSearchParams();
  if (category && category !== 'all') canonicalParams.set('category', category);
  if (tag) canonicalParams.set('tag', tag);
  const canonicalQs = canonicalParams.toString();
  const canonical = canonicalQs ? `/explore?${canonicalQs}` : '/explore';

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title: `${title} — Shelfmark`,
      description,
      url: canonical,
    },
  };
}

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string; tag?: string; sort?: string }>;
}) {
  const { category, q, tag, sort: rawSort } = await searchParams;
  const sort: DirectorySort = rawSort === 'newest' || rawSort === 'az' ? rawSort : 'popular';

  const {
    links,
    collections,
    total,
    page,
    limit,
    hasMore,
    totalCatalogCount,
    categoryCounts,
    topTags,
    error,
    permissionDenied,
    projectId,
  } = await getPublicExploreData({
    category,
    query: q,
    tag,
    sort,
    page: 1,
    limit: 36,
  });

  return (
    <ExploreGrid
      links={links}
      collections={collections}
      total={total}
      initialPage={page}
      limit={limit}
      hasMore={hasMore}
      totalCatalogCount={totalCatalogCount}
      categoryCounts={categoryCounts}
      topTags={topTags}
      category={category}
      query={q}
      tag={tag}
      sort={sort}
      error={error}
      permissionDenied={permissionDenied}
      projectId={projectId}
    />
  );
}
