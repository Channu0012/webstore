import crypto from 'node:crypto';
import { AI_CATALOG_ENTRIES } from '@/lib/catalog/data-ai';
import { CURATED_COLLECTIONS as COLLECTION_SEEDS } from '@/lib/catalog/collections';
import { DESIGN_CATALOG_ENTRIES } from '@/lib/catalog/data-design';
import { DEVTOOLS_CATALOG_ENTRIES } from '@/lib/catalog/data-devtools';
import { DOCS_CATALOG_ENTRIES } from '@/lib/catalog/data-docs';
import { MEDIA_CATALOG_ENTRIES } from '@/lib/catalog/data-media';
import { OTHER_CATALOG_ENTRIES } from '@/lib/catalog/data-other';
import { PRODUCTIVITY_CATALOG_ENTRIES } from '@/lib/catalog/data-productivity';
import logoManifestJson from '@/lib/catalog/logo-manifest.json';
import type { RawCatalogEntry } from '@/lib/catalog/types';
import { isValidHttpUrl, normalizeUrl } from '@/lib/url/normalize';
import {
  CATEGORIES,
  pickFallbackColor,
  type CategoryId,
  type CollectionRecord,
  type LinkRecord,
} from '@/types/shelfmark';

export type DirectorySort = 'popular' | 'newest' | 'az';

const CATEGORY_DATASETS: ReadonlyArray<readonly [CategoryId, readonly RawCatalogEntry[]]> = [
  ['ai', AI_CATALOG_ENTRIES],
  ['devtools', DEVTOOLS_CATALOG_ENTRIES],
  ['design', DESIGN_CATALOG_ENTRIES],
  ['docs', DOCS_CATALOG_ENTRIES],
  ['productivity', PRODUCTIVITY_CATALOG_ENTRIES],
  ['media', MEDIA_CATALOG_ENTRIES],
  ['other', OTHER_CATALOG_ENTRIES],
];

const CURATED_ANCHOR_MS = Date.UTC(2026, 0, 15, 12, 0, 0);
const LOGO_MANIFEST: Readonly<Record<string, string>> = logoManifestJson;

function hashNormalizedUrlSync(normalizedUrl: string): string {
  return crypto.createHash('sha256').update(normalizedUrl).digest('hex');
}

function buildCuratedCatalog(): {
  links: LinkRecord[];
  collections: CollectionRecord[];
  duplicates: Array<{ url: string; category: CategoryId }>;
  invalid: Array<{ url: string; category: CategoryId }>;
} {
  const seenUrls = new Set<string>();
  const links: LinkRecord[] = [];
  const duplicates: Array<{ url: string; category: CategoryId }> = [];
  const invalid: Array<{ url: string; category: CategoryId }> = [];

  let globalIndex = 0;

  for (const [category, entries] of CATEGORY_DATASETS) {
    for (const entry of entries) {
      const [rawUrl, title, description, rawTags, saveCount, rawCollections] = entry;

      if (!isValidHttpUrl(rawUrl)) {
        invalid.push({ url: rawUrl, category });
        continue;
      }

      const normalized = normalizeUrl(rawUrl);
      if (seenUrls.has(normalized.normalizedUrl)) {
        duplicates.push({ url: rawUrl, category });
        continue;
      }
      seenUrls.add(normalized.normalizedUrl);

      const urlHash = hashNormalizedUrlSync(normalized.normalizedUrl);
      const id = `cat_${urlHash.slice(0, 20)}`;
      const stamp = new Date(CURATED_ANCHOR_MS - globalIndex * 1_800_000).toISOString();
      globalIndex += 1;

      const tags = Array.from(
        new Set(rawTags.map((tag) => tag.trim().toLowerCase()).filter(Boolean)),
      ).slice(0, 6);

      links.push({
        id,
        ownerId: 'shelfmark_editorial',
        url: normalized.normalizedUrl,
        normalizedUrl: normalized.normalizedUrl,
        urlHash,
        domain: normalized.domain,
        title: title.trim(),
        description: description.trim(),
        iconUrl: LOGO_MANIFEST[normalized.domain] ?? null,
        iconStoragePath: null,
        ogImageUrl: null,
        fallbackColor: pickFallbackColor(normalized.domain),
        status: 'ready',
        fetchError: null,
        visibility: 'public',
        category,
        collectionIds: rawCollections ? [...rawCollections] : [],
        tags,
        saveCount,
        createdAt: stamp,
        updatedAt: stamp,
        fetchedAt: stamp,
      });
    }
  }

  const countByCollection = new Map<string, number>();
  const previewIconsByCollection = new Map<string, string[]>();
  for (const link of links) {
    for (const colId of link.collectionIds) {
      countByCollection.set(colId, (countByCollection.get(colId) ?? 0) + 1);
      if (link.iconUrl) {
        const list = previewIconsByCollection.get(colId) ?? [];
        if (!list.includes(link.iconUrl) && list.length < 4) {
          list.push(link.iconUrl);
          previewIconsByCollection.set(colId, list);
        }
      }
    }
  }

  const collections: CollectionRecord[] = COLLECTION_SEEDS.map((seed, idx) => {
    const stamp = new Date(CURATED_ANCHOR_MS - idx * 3_600_000).toISOString();
    return {
      id: seed.id,
      ownerId: 'shelfmark_editorial',
      ownerDisplayName: seed.ownerDisplayName,
      title: seed.title,
      description: seed.description,
      slug: seed.slug,
      visibility: 'public',
      featured: seed.featured,
      category: seed.category,
      coverColor: seed.coverColor,
      tags: [...seed.tags],
      linkCount: countByCollection.get(seed.id) ?? 0,
      saveCount: seed.saveCount,
      previewIcons: previewIconsByCollection.get(seed.id) ?? [],
      createdAt: stamp,
      updatedAt: stamp,
    };
  });

  return { links, collections, duplicates, invalid };
}

const BUILT = buildCuratedCatalog();

export const CURATED_LINKS: readonly LinkRecord[] = BUILT.links;
export const CURATED_COLLECTIONS: readonly CollectionRecord[] = BUILT.collections;
export const CURATED_DUPLICATES: ReadonlyArray<{
  url: string;
  category: CategoryId;
}> = BUILT.duplicates;
export const CURATED_INVALID_URLS: ReadonlyArray<{
  url: string;
  category: CategoryId;
}> = BUILT.invalid;

const LINK_BY_ID = new Map<string, LinkRecord>(CURATED_LINKS.map((link) => [link.id, link]));
const LINK_BY_NORMALIZED_URL = new Map<string, LinkRecord>(
  CURATED_LINKS.map((link) => [link.normalizedUrl, link]),
);
const CURATED_DOMAIN_SET = new Set<string>(CURATED_LINKS.map((link) => link.domain));
const COLLECTION_BY_ID = new Map<string, CollectionRecord>(
  CURATED_COLLECTIONS.map((collection) => [collection.id, collection]),
);
const COLLECTION_BY_SLUG = new Map<string, CollectionRecord>(
  CURATED_COLLECTIONS.map((collection) => [collection.slug, collection]),
);

const PRECOMPUTED_CATEGORY_COUNTS = countByCategory(CURATED_LINKS);
const PRECOMPUTED_TOP_TAGS = computeTopTags(CURATED_LINKS, 14);

export function getCatalogCategoryCounts(): Record<CategoryId, number> {
  return PRECOMPUTED_CATEGORY_COUNTS;
}

export function getCatalogTopTags(): ReadonlyArray<{ tag: string; count: number }> {
  return PRECOMPUTED_TOP_TAGS;
}

export function isCuratedCatalogDomain(domain: string): boolean {
  const clean = domain
    .trim()
    .toLowerCase()
    .replace(/^www\./, '');
  return CURATED_DOMAIN_SET.has(clean);
}

export function getCatalogLinks(): readonly LinkRecord[] {
  return CURATED_LINKS;
}

export function getCatalogCollections(): readonly CollectionRecord[] {
  return CURATED_COLLECTIONS;
}

export function findCatalogLinkById(id: string): LinkRecord | null {
  return LINK_BY_ID.get(id) ?? null;
}

export function findCatalogLinkByNormalizedUrl(normalizedUrl: string): LinkRecord | null {
  return LINK_BY_NORMALIZED_URL.get(normalizedUrl) ?? null;
}

export function findCatalogCollectionById(id: string): CollectionRecord | null {
  return COLLECTION_BY_ID.get(id) ?? null;
}

export function findCatalogCollectionBySlug(slug: string): CollectionRecord | null {
  return COLLECTION_BY_SLUG.get(slug) ?? null;
}

export function getCatalogCollectionMembers(collectionId: string): LinkRecord[] {
  return CURATED_LINKS.filter((link) => link.collectionIds.includes(collectionId)).sort(
    (a, b) => b.saveCount - a.saveCount,
  );
}

export function getRelatedCatalogLinks(target: LinkRecord, limit = 4): LinkRecord[] {
  const targetTags = new Set(target.tags);
  const scored: Array<{ link: LinkRecord; score: number }> = [];

  for (const candidate of CURATED_LINKS) {
    if (candidate.id === target.id) continue;
    let score = candidate.category === target.category ? 3 : 0;
    for (const tag of candidate.tags) {
      if (targetTags.has(tag)) score += 2;
    }
    if (score > 0) {
      scored.push({ link: candidate, score });
    }
  }

  return scored
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.link.saveCount - a.link.saveCount;
    })
    .slice(0, limit)
    .map((item) => item.link);
}

export function countByCategory(links: readonly LinkRecord[]): Record<CategoryId, number> {
  const counts = Object.fromEntries(CATEGORIES.map((category) => [category.id, 0])) as Record<
    CategoryId,
    number
  >;

  for (const link of links) {
    counts[link.category] = (counts[link.category] ?? 0) + 1;
  }
  return counts;
}

export function computeTopTags(
  links: readonly LinkRecord[],
  limit = 16,
): Array<{ tag: string; count: number }> {
  const map = new Map<string, number>();
  for (const link of links) {
    for (const tag of link.tags) {
      const normalized = tag.trim().toLowerCase();
      if (!normalized) continue;
      map.set(normalized, (map.get(normalized) ?? 0) + 1);
    }
  }
  return Array.from(map.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, limit);
}

export function filterAndSortLinks(
  links: readonly LinkRecord[],
  options: {
    category?: string | null;
    q?: string | null;
    tag?: string | null;
    sort?: DirectorySort | string | null;
  },
): LinkRecord[] {
  const categoryFilter = options.category?.trim().toLowerCase() ?? '';
  const query = options.q?.trim().toLowerCase() ?? '';
  const tagFilter = options.tag?.trim().toLowerCase() ?? '';
  const sort = options.sort === 'newest' || options.sort === 'az' ? options.sort : 'popular';

  const filtered = links.filter((link) => {
    if (categoryFilter && categoryFilter !== 'all' && link.category !== categoryFilter) {
      return false;
    }

    if (tagFilter && !link.tags.some((item) => item.toLowerCase() === tagFilter)) {
      return false;
    }

    if (query) {
      const haystack = [link.title, link.description, link.domain, link.url, ...link.tags]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }

    return true;
  });

  if (sort === 'newest') {
    return [...filtered].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  if (sort === 'az') {
    return [...filtered].sort((a, b) =>
      a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }),
    );
  }
  if (query) {
    const scoreMatch = (link: LinkRecord): number => {
      const lowerTitle = link.title.toLowerCase();
      if (lowerTitle === query) return 4;
      if (lowerTitle.startsWith(query)) return 3;
      if (lowerTitle.includes(query) || link.domain.toLowerCase().includes(query)) {
        return 2;
      }
      return 1;
    };
    return [...filtered].sort((a, b) => scoreMatch(b) - scoreMatch(a) || b.saveCount - a.saveCount);
  }
  return [...filtered].sort((a, b) => b.saveCount - a.saveCount);
}
