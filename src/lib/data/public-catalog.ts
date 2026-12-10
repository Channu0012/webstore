import {
  CURATED_COLLECTIONS,
  CURATED_LINKS,
  computeTopTags,
  countByCategory,
  filterAndSortLinks,
  findCatalogCollectionBySlug,
  findCatalogLinkById,
  getCatalogCategoryCounts,
  getCatalogCollectionMembers,
  getCatalogTopTags,
  getRelatedCatalogLinks,
  type DirectorySort,
} from '@/lib/catalog';
import {
  getAdminDb,
  getResolvedProjectId,
  hasAdminCredentials,
  isUsingEmulators,
} from '@/lib/firebase/admin';
import { restGetPublicDoc, restRunPublicQuery } from '@/lib/firebase/public-rest';
import { serializeCollection, serializeLink } from '@/lib/firebase/serializers';
import type { CategoryId, CollectionRecord, LinkRecord } from '@/types/shelfmark';

export { serializeCollection, serializeLink };

export interface HomeCatalogData {
  featuredCollections: CollectionRecord[];
  publicCollections: CollectionRecord[];
  trendingLinks: LinkRecord[];
  newestLinks: LinkRecord[];
  aiSpotlight: LinkRecord[];
  devtoolsSpotlight: LinkRecord[];
  designSpotlight: LinkRecord[];
  productivitySpotlight: LinkRecord[];
  categoryCounts: Record<CategoryId, number>;
  totalCatalogCount: number;
  error: string | null;
  permissionDenied: boolean;
  projectId: string;
}

function mergeUniqueLinks(
  primary: readonly LinkRecord[],
  secondary: readonly LinkRecord[],
): LinkRecord[] {
  const seenUrls = new Set<string>();
  const seenIds = new Set<string>();
  const result: LinkRecord[] = [];

  for (const item of primary) {
    if (seenIds.has(item.id) || seenUrls.has(item.normalizedUrl)) continue;
    seenIds.add(item.id);
    seenUrls.add(item.normalizedUrl);
    result.push(item);
  }
  for (const item of secondary) {
    if (seenIds.has(item.id) || seenUrls.has(item.normalizedUrl)) continue;
    seenIds.add(item.id);
    seenUrls.add(item.normalizedUrl);
    result.push(item);
  }
  return result;
}

function mergeUniqueCollections(
  primary: readonly CollectionRecord[],
  secondary: readonly CollectionRecord[],
): CollectionRecord[] {
  const seenSlugs = new Set<string>();
  const seenIds = new Set<string>();
  const result: CollectionRecord[] = [];

  for (const item of primary) {
    if (seenIds.has(item.id) || seenSlugs.has(item.slug)) continue;
    seenIds.add(item.id);
    seenSlugs.add(item.slug);
    result.push(item);
  }
  for (const item of secondary) {
    if (seenIds.has(item.id) || seenSlugs.has(item.slug)) continue;
    seenIds.add(item.id);
    seenSlugs.add(item.slug);
    result.push(item);
  }
  return result;
}

function enrichCollectionsPreviewIcons(
  collections: CollectionRecord[],
  links: readonly LinkRecord[],
): CollectionRecord[] {
  return collections.map((col) => {
    if (col.previewIcons.length > 0) return col;
    const derivedIcons: string[] = [];
    for (const link of links) {
      if (!link.collectionIds.includes(col.id)) continue;
      const src =
        link.iconUrl ||
        (link.domain ? `/api/logos?domain=${encodeURIComponent(link.domain)}` : null);
      if (src && !derivedIcons.includes(src)) {
        derivedIcons.push(src);
      }
      if (derivedIcons.length >= 4) break;
    }
    return derivedIcons.length > 0 ? { ...col, previewIcons: derivedIcons } : col;
  });
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === 'PermissionDeniedError') return true;
  const msg = err.message.toLowerCase();
  return msg.includes('permission_denied') || msg.includes('insufficient permissions');
}

const PUBLIC_CACHE_TTL_MS = 30_000;
const publicQueryCache = new Map<string, { expiresAt: number; data: unknown }>();

export function invalidatePublicCatalogCache(): void {
  publicQueryCache.clear();
}

async function withPublicCache<T>(key: string, loader: () => Promise<T>): Promise<T> {
  if (isUsingEmulators()) {
    return loader();
  }
  const now = Date.now();
  const cached = publicQueryCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }
  const data = await loader();
  if (publicQueryCache.size >= 64) {
    publicQueryCache.clear();
  }
  publicQueryCache.set(key, { expiresAt: now + PUBLIC_CACHE_TTL_MS, data });
  return data;
}

async function queryPublicCollections(options?: {
  featuredOnly?: boolean;
  limitCount?: number;
}): Promise<CollectionRecord[]> {
  const limitCount = options?.limitCount ?? 24;
  const cacheKey = `cols:${options?.featuredOnly ? 'feat' : 'all'}:${limitCount}`;
  return withPublicCache(cacheKey, async () => {
    if (hasAdminCredentials()) {
      const db = getAdminDb();
      try {
        let q = db.collection('collections').where('visibility', '==', 'public');
        if (options?.featuredOnly) {
          q = q.where('featured', '==', true);
        }
        const snap = await q.orderBy('saveCount', 'desc').limit(limitCount).get();
        return snap.docs.map((d) => serializeCollection(d.id, d.data()));
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        if (!msg.includes('FAILED_PRECONDITION') && !msg.includes('index')) throw err;
        const fallbackSnap = await db
          .collection('collections')
          .where('visibility', '==', 'public')
          .limit(50)
          .get();
        return fallbackSnap.docs
          .map((d) => serializeCollection(d.id, d.data()))
          .filter((c) => (!options?.featuredOnly ? true : c.featured))
          .sort((a, b) => b.saveCount - a.saveCount)
          .slice(0, limitCount);
      }
    }

    try {
      const rows = await restRunPublicQuery({
        collectionId: 'collections',
        where: [
          { field: 'visibility', op: 'EQUAL', value: 'public' },
          ...(options?.featuredOnly
            ? [{ field: 'featured', op: 'EQUAL' as const, value: true }]
            : []),
        ],
        orderBy: { field: 'saveCount', direction: 'DESCENDING' },
        limit: limitCount,
      });
      return rows.map((r) => serializeCollection(r.id, r.data));
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== 'MissingIndexError') throw err;
      const rows = await restRunPublicQuery({
        collectionId: 'collections',
        where: [{ field: 'visibility', op: 'EQUAL', value: 'public' }],
        limit: 50,
      });
      return rows
        .map((r) => serializeCollection(r.id, r.data))
        .filter((c) => (!options?.featuredOnly ? true : c.featured))
        .sort((a, b) => b.saveCount - a.saveCount)
        .slice(0, limitCount);
    }
  });
}

async function queryPublicLinks(options: {
  orderByField: 'saveCount' | 'createdAt';
  category?: string;
  limitCount?: number;
}): Promise<LinkRecord[]> {
  const limitCount = options.limitCount ?? 12;
  const cacheKey = `links:${options.orderByField}:${options.category ?? 'all'}:${limitCount}`;
  return withPublicCache(cacheKey, async () => {
    if (hasAdminCredentials()) {
      const db = getAdminDb();
      try {
        let q = db.collection('links').where('visibility', '==', 'public');
        if (options.category) {
          q = q.where('category', '==', options.category);
        }
        const snap = await q.orderBy(options.orderByField, 'desc').limit(limitCount).get();
        return snap.docs.map((d) => serializeLink(d.id, d.data()));
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        if (!msg.includes('FAILED_PRECONDITION') && !msg.includes('index')) throw err;
        const fallbackSnap = await db
          .collection('links')
          .where('visibility', '==', 'public')
          .limit(80)
          .get();
        return fallbackSnap.docs
          .map((d) => serializeLink(d.id, d.data()))
          .filter((l) => (!options.category ? true : l.category === options.category))
          .sort((a, b) =>
            options.orderByField === 'saveCount'
              ? b.saveCount - a.saveCount
              : b.createdAt.localeCompare(a.createdAt),
          )
          .slice(0, limitCount);
      }
    }

    try {
      const rows = await restRunPublicQuery({
        collectionId: 'links',
        where: [
          { field: 'visibility', op: 'EQUAL', value: 'public' },
          ...(options.category
            ? [{ field: 'category', op: 'EQUAL' as const, value: options.category }]
            : []),
        ],
        orderBy: { field: options.orderByField, direction: 'DESCENDING' },
        limit: limitCount,
      });
      return rows.map((r) => serializeLink(r.id, r.data));
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== 'MissingIndexError') throw err;
      const rows = await restRunPublicQuery({
        collectionId: 'links',
        where: [{ field: 'visibility', op: 'EQUAL', value: 'public' }],
        limit: 80,
      });
      return rows
        .map((r) => serializeLink(r.id, r.data))
        .filter((l) => (!options.category ? true : l.category === options.category))
        .sort((a, b) =>
          options.orderByField === 'saveCount'
            ? b.saveCount - a.saveCount
            : b.createdAt.localeCompare(a.createdAt),
        )
        .slice(0, limitCount);
    }
  });
}

export async function getHomeCatalogData(): Promise<HomeCatalogData> {
  const projectId = getResolvedProjectId();
  try {
    const [fsFeatured, fsPublicCols, fsTrending, fsNewest] = await Promise.all([
      queryPublicCollections({ featuredOnly: true, limitCount: 6 }),
      queryPublicCollections({ limitCount: 24 }),
      queryPublicLinks({ orderByField: 'saveCount', limitCount: 16 }),
      queryPublicLinks({ orderByField: 'createdAt', limitCount: 16 }),
    ]);

    const allBaseline = mergeUniqueLinks([...fsTrending, ...fsNewest], CURATED_LINKS);

    const featuredCollections = enrichCollectionsPreviewIcons(
      mergeUniqueCollections(
        fsFeatured,
        CURATED_COLLECTIONS.filter((c) => c.featured),
      ).slice(0, 6),
      allBaseline,
    );

    const publicCollections = enrichCollectionsPreviewIcons(
      mergeUniqueCollections(fsPublicCols, CURATED_COLLECTIONS),
      allBaseline,
    );

    const trendingLinks = mergeUniqueLinks(
      fsTrending,
      filterAndSortLinks(CURATED_LINKS, { sort: 'popular' }),
    ).slice(0, 12);
    const newestLinks = mergeUniqueLinks(
      fsNewest,
      filterAndSortLinks(CURATED_LINKS, { sort: 'newest' }),
    ).slice(0, 12);

    const aiSpotlight = filterAndSortLinks(allBaseline, {
      category: 'ai',
      sort: 'popular',
    }).slice(0, 8);
    const devtoolsSpotlight = filterAndSortLinks(allBaseline, {
      category: 'devtools',
      sort: 'popular',
    }).slice(0, 8);
    const designSpotlight = filterAndSortLinks(allBaseline, {
      category: 'design',
      sort: 'popular',
    }).slice(0, 8);
    const productivitySpotlight = filterAndSortLinks(allBaseline, {
      category: 'productivity',
      sort: 'popular',
    }).slice(0, 8);

    const categoryCounts = countByCategory(allBaseline);
    const totalCatalogCount = allBaseline.length;

    return {
      featuredCollections,
      publicCollections,
      trendingLinks,
      newestLinks,
      aiSpotlight,
      devtoolsSpotlight,
      designSpotlight,
      productivitySpotlight,
      categoryCounts,
      totalCatalogCount,
      error: null,
      permissionDenied: false,
      projectId,
    };
  } catch (err) {
    return {
      featuredCollections: [],
      publicCollections: [],
      trendingLinks: [],
      newestLinks: [],
      aiSpotlight: [],
      devtoolsSpotlight: [],
      designSpotlight: [],
      productivitySpotlight: [],
      categoryCounts: countByCategory([]),
      totalCatalogCount: 0,
      error: err instanceof Error ? err.message : 'Unable to load catalog.',
      permissionDenied: isPermissionDeniedError(err),
      projectId,
    };
  }
}

export async function getPublicExploreData(options?: {
  category?: string;
  query?: string;
  tag?: string;
  sort?: DirectorySort;
  page?: number;
  limit?: number;
}): Promise<{
  links: LinkRecord[];
  collections: CollectionRecord[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
  totalCatalogCount: number;
  categoryCounts: Record<CategoryId, number>;
  topTags: Array<{ tag: string; count: number }>;
  error: string | null;
  permissionDenied: boolean;
  projectId: string;
}> {
  const projectId = getResolvedProjectId();
  const page = Math.max(1, options?.page ?? 1);
  const limit = Math.min(72, Math.max(12, options?.limit ?? 36));
  const sort: DirectorySort = options?.sort ?? 'popular';

  try {
    const [fsLinks, fsCollections] = await Promise.all([
      queryPublicLinks({
        orderByField: sort === 'newest' ? 'createdAt' : 'saveCount',
        limitCount: 100,
      }),
      queryPublicCollections({ limitCount: 30 }),
    ]);

    const allLinks = mergeUniqueLinks(fsLinks, CURATED_LINKS);
    const hasCustomLinks = fsLinks.some(
      (fsItem) => !CURATED_LINKS.some((cur) => cur.normalizedUrl === fsItem.normalizedUrl),
    );
    const categoryCounts = hasCustomLinks
      ? countByCategory(allLinks)
      : { ...getCatalogCategoryCounts() };
    const totalCatalogCount = allLinks.length;

    const categoryScopedForTags =
      options?.category && options.category !== 'all'
        ? allLinks.filter((l) => l.category === options.category)
        : allLinks;
    const topTags =
      !hasCustomLinks && (!options?.category || options.category === 'all')
        ? [...getCatalogTopTags()]
        : computeTopTags(categoryScopedForTags, 14);

    let collections = mergeUniqueCollections(fsCollections, CURATED_COLLECTIONS);
    if (options?.category && options.category !== 'all') {
      collections = collections.filter((c) => c.category === options.category);
    }

    const q = options?.query?.trim().toLowerCase();
    if (q) {
      collections = collections.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          c.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }

    const matchingLinks = filterAndSortLinks(allLinks, {
      category: options?.category,
      q: options?.query,
      tag: options?.tag,
      sort,
    });

    const total = matchingLinks.length;
    const start = (page - 1) * limit;
    const paginatedLinks = matchingLinks.slice(start, start + limit);
    const hasMore = start + paginatedLinks.length < total;

    return {
      links: paginatedLinks,
      collections,
      total,
      page,
      limit,
      hasMore,
      totalCatalogCount,
      categoryCounts,
      topTags,
      error: null,
      permissionDenied: false,
      projectId,
    };
  } catch (err) {
    return {
      links: [],
      collections: [],
      total: 0,
      page,
      limit,
      hasMore: false,
      totalCatalogCount: 0,
      categoryCounts: countByCategory([]),
      topTags: [],
      error: err instanceof Error ? err.message : 'Unable to load public directory.',
      permissionDenied: isPermissionDeniedError(err),
      projectId,
    };
  }
}

export async function getPublicShelvesData(): Promise<{
  collections: CollectionRecord[];
  error: string | null;
  permissionDenied: boolean;
  projectId: string;
}> {
  const projectId = getResolvedProjectId();
  try {
    const [fsCollections, fsRecentLinks] = await Promise.all([
      queryPublicCollections({ limitCount: 60 }),
      queryPublicLinks({ orderByField: 'createdAt', limitCount: 100 }),
    ]);
    const allKnownLinks = mergeUniqueLinks(fsRecentLinks, CURATED_LINKS);
    const collections = enrichCollectionsPreviewIcons(
      mergeUniqueCollections(fsCollections, CURATED_COLLECTIONS),
      allKnownLinks,
    );
    return {
      collections,
      error: null,
      permissionDenied: false,
      projectId,
    };
  } catch (err) {
    return {
      collections: [...CURATED_COLLECTIONS],
      error: err instanceof Error ? err.message : 'Unable to load starter shelves.',
      permissionDenied: isPermissionDeniedError(err),
      projectId,
    };
  }
}

export async function getPublicLinkById(id: string): Promise<{
  link: LinkRecord;
  collections: CollectionRecord[];
  relatedLinks: LinkRecord[];
} | null> {
  try {
    let link: LinkRecord | null = null;
    if (hasAdminCredentials()) {
      const docSnap = await getAdminDb().collection('links').doc(id).get();
      if (docSnap.exists) {
        link = serializeLink(docSnap.id, docSnap.data() ?? {});
      }
    } else {
      const row = await restGetPublicDoc('links', id);
      if (row) {
        link = serializeLink(row.id, row.data);
      }
    }

    if (!link) {
      link = findCatalogLinkById(id);
    }

    if (!link || link.visibility !== 'public') return null;

    const [fsCols, sameCatLinks] = await Promise.all([
      queryPublicCollections({ limitCount: 24 }),
      queryPublicLinks({ orderByField: 'saveCount', category: link.category, limitCount: 8 }),
    ]);

    const allCols = mergeUniqueCollections(fsCols, CURATED_COLLECTIONS);
    const collections = allCols.filter((c) => link.collectionIds.includes(c.id));
    const curatedRelated = getRelatedCatalogLinks(link, 6);
    const relatedLinks = mergeUniqueLinks(sameCatLinks, curatedRelated)
      .filter((l) => l.id !== link.id && l.normalizedUrl !== link.normalizedUrl)
      .slice(0, 6);

    return { link, collections, relatedLinks };
  } catch {
    const fallback = findCatalogLinkById(id);
    if (!fallback) return null;
    const collections = CURATED_COLLECTIONS.filter((c) => fallback.collectionIds.includes(c.id));
    const relatedLinks = getRelatedCatalogLinks(fallback, 6);
    return { link: fallback, collections, relatedLinks };
  }
}

export async function getPublicCollectionBySlug(
  slug: string,
): Promise<{ collection: CollectionRecord; links: LinkRecord[] } | null> {
  try {
    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const colSnap = await db
        .collection('collections')
        .where('visibility', '==', 'public')
        .where('slug', '==', slug)
        .limit(1)
        .get();
      const first = colSnap.docs[0];
      if (!first) {
        const curatedCol = findCatalogCollectionBySlug(slug);
        if (!curatedCol) return null;
        return {
          collection: curatedCol,
          links: getCatalogCollectionMembers(curatedCol.id),
        };
      }
      const collection = serializeCollection(first.id, first.data());
      let links: LinkRecord[] = [];
      try {
        const linksSnap = await db
          .collection('links')
          .where('collectionIds', 'array-contains', collection.id)
          .where('visibility', '==', 'public')
          .orderBy('createdAt', 'desc')
          .limit(100)
          .get();
        links = linksSnap.docs.map((d) => serializeLink(d.id, d.data()));
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        if (!msg.includes('FAILED_PRECONDITION') && !msg.includes('index')) throw err;
        const fallbackLinksSnap = await db
          .collection('links')
          .where('visibility', '==', 'public')
          .limit(100)
          .get();
        links = fallbackLinksSnap.docs
          .map((d) => serializeLink(d.id, d.data()))
          .filter((l) => l.collectionIds.includes(collection.id))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      }
      return { collection, links };
    }

    let collection: CollectionRecord | null = null;
    try {
      const colRows = await restRunPublicQuery({
        collectionId: 'collections',
        where: [
          { field: 'visibility', op: 'EQUAL', value: 'public' },
          { field: 'slug', op: 'EQUAL', value: slug },
        ],
        limit: 1,
      });
      const first = colRows[0];
      if (first) collection = serializeCollection(first.id, first.data);
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== 'MissingIndexError') throw err;
      const fallbackCols = await restRunPublicQuery({
        collectionId: 'collections',
        where: [{ field: 'visibility', op: 'EQUAL', value: 'public' }],
        limit: 100,
      });
      collection =
        fallbackCols.map((r) => serializeCollection(r.id, r.data)).find((c) => c.slug === slug) ??
        null;
    }
    if (!collection) {
      const curatedCol = findCatalogCollectionBySlug(slug);
      if (!curatedCol) return null;
      return {
        collection: curatedCol,
        links: getCatalogCollectionMembers(curatedCol.id),
      };
    }

    let links: LinkRecord[] = [];
    try {
      const linkRows = await restRunPublicQuery({
        collectionId: 'links',
        where: [
          { field: 'collectionIds', op: 'ARRAY_CONTAINS', value: collection.id },
          { field: 'visibility', op: 'EQUAL', value: 'public' },
        ],
        orderBy: { field: 'createdAt', direction: 'DESCENDING' },
        limit: 100,
      });
      links = linkRows.map((r) => serializeLink(r.id, r.data));
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== 'MissingIndexError') throw err;
      const fallbackRows = await restRunPublicQuery({
        collectionId: 'links',
        where: [{ field: 'visibility', op: 'EQUAL', value: 'public' }],
        limit: 100,
      });
      links = fallbackRows
        .map((r) => serializeLink(r.id, r.data))
        .filter((l) => l.collectionIds.includes(collection.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return { collection, links };
  } catch {
    return null;
  }
}
