import { NextResponse } from 'next/server';
import {
  findCatalogCollectionById,
  findCatalogLinkById,
  getCatalogCollectionMembers,
  type DirectorySort,
} from '@/lib/catalog';
import { getPublicExploreData } from '@/lib/data/public-catalog';
import { consumeScopedRateLimit, getClientIp } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const ipLimit = await consumeScopedRateLimit({
    key: ip,
    bucket: 'directory_ip',
    maxPerMinute: 120,
    maxPerDay: 5000,
    memoryOnly: true,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many directory requests.' },
      { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSeconds) } },
    );
  }

  const { searchParams } = new URL(request.url);
  const singleLinkId = searchParams.get('id')?.trim();
  const singleCollectionId = searchParams.get('collectionId')?.trim();

  if (singleLinkId) {
    const link = findCatalogLinkById(singleLinkId);
    if (!link) {
      return NextResponse.json({ error: 'Catalog link not found.' }, { status: 404 });
    }
    return NextResponse.json({ link });
  }

  if (singleCollectionId) {
    const collection = findCatalogCollectionById(singleCollectionId);
    if (!collection) {
      return NextResponse.json({ error: 'Catalog collection not found.' }, { status: 404 });
    }
    const links = getCatalogCollectionMembers(singleCollectionId).slice(0, 50);
    return NextResponse.json({ collection, links });
  }

  const category = searchParams.get('category') || undefined;
  const query = searchParams.get('q') || undefined;
  const tag = searchParams.get('tag') || undefined;
  const rawSort = searchParams.get('sort');
  const sort: DirectorySort = rawSort === 'newest' || rawSort === 'az' ? rawSort : 'popular';
  const page = Math.max(1, Number(searchParams.get('page') || 1) || 1);
  const limit = Math.min(72, Math.max(12, Number(searchParams.get('limit') || 36) || 36));

  const data = await getPublicExploreData({
    category,
    query,
    tag,
    sort,
    page,
    limit,
  });

  if (data.error) {
    return NextResponse.json({ error: data.error }, { status: data.permissionDenied ? 403 : 500 });
  }

  return NextResponse.json(
    {
      links: data.links,
      collections: data.collections,
      total: data.total,
      page: data.page,
      limit: data.limit,
      hasMore: data.hasMore,
      totalCatalogCount: data.totalCatalogCount,
      categoryCounts: data.categoryCounts,
      topTags: data.topTags,
    },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      },
    },
  );
}
