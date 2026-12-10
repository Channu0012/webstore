import { NextResponse } from 'next/server';
import { CURATED_COLLECTIONS, CURATED_LINKS } from '@/lib/catalog';
import { consumeScopedRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { CATEGORY_MAP } from '@/types/shelfmark';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const ipLimit = await consumeScopedRateLimit({
    key: ip,
    bucket: 'suggest_ip',
    maxPerMinute: 180,
    maxPerDay: 8000,
    memoryOnly: true,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many search requests.' },
      { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSeconds) } },
    );
  }

  const { searchParams } = new URL(request.url);
  const rawQuery = (searchParams.get('q') || '').trim().toLowerCase();
  if (!rawQuery) {
    return NextResponse.json({ links: [], collections: [], tags: [] });
  }

  const scoredLinks: Array<{
    score: number;
    link: (typeof CURATED_LINKS)[number];
  }> = [];

  for (const link of CURATED_LINKS) {
    const lowerTitle = link.title.toLowerCase();
    const lowerDomain = link.domain.toLowerCase();
    const lowerDesc = link.description.toLowerCase();

    let score = 0;
    if (lowerTitle === rawQuery || lowerDomain === rawQuery) score = 100;
    else if (lowerTitle.startsWith(rawQuery)) score = 70;
    else if (lowerDomain.startsWith(rawQuery)) score = 55;
    else if (lowerTitle.includes(rawQuery)) score = 35;
    else if (lowerDomain.includes(rawQuery)) score = 25;
    else if (link.tags.some((t) => t.toLowerCase().startsWith(rawQuery))) score = 20;
    else if (lowerDesc.includes(rawQuery)) score = 10;

    if (score > 0) {
      scoredLinks.push({ score, link });
    }
  }

  scoredLinks.sort((a, b) => b.score - a.score || b.link.saveCount - a.link.saveCount);

  const topLinks = scoredLinks.slice(0, 6).map(({ link }) => ({
    id: link.id,
    title: link.title,
    domain: link.domain,
    category: link.category,
    categoryLabel: CATEGORY_MAP[link.category]?.label ?? 'Web Tool',
    iconUrl: link.iconUrl,
    fallbackColor: link.fallbackColor,
  }));

  const matchedCollections = CURATED_COLLECTIONS.filter(
    (col) =>
      col.title.toLowerCase().includes(rawQuery) ||
      col.tags.some((t) => t.toLowerCase().includes(rawQuery)),
  )
    .sort((a, b) => b.saveCount - a.saveCount)
    .slice(0, 2)
    .map((col) => ({
      id: col.id,
      slug: col.slug,
      title: col.title,
      coverColor: col.coverColor,
      linkCount: col.linkCount,
    }));

  const tagCounts = new Map<string, number>();
  for (const { link } of scoredLinks.slice(0, 80)) {
    for (const tag of link.tags) {
      if (tag.toLowerCase().includes(rawQuery)) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
  }
  const topTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([tag]) => tag);

  return NextResponse.json(
    {
      links: topLinks,
      collections: matchedCollections,
      tags: topTags,
    },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      },
    },
  );
}
