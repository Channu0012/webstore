import type { Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase/admin';
import type { CategoryId, CollectionRecord, LinkRecord } from '@/types/shelfmark';

function toIso(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value) {
    return (value as Timestamp).toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date(0).toISOString();
}

export function serializeLink(id: string, data: Record<string, unknown>): LinkRecord {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    url: String(data.url ?? ''),
    normalizedUrl: String(data.normalizedUrl ?? ''),
    urlHash: String(data.urlHash ?? ''),
    domain: String(data.domain ?? ''),
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    iconUrl: typeof data.iconUrl === 'string' ? data.iconUrl : null,
    iconStoragePath: typeof data.iconStoragePath === 'string' ? data.iconStoragePath : null,
    ogImageUrl: typeof data.ogImageUrl === 'string' ? data.ogImageUrl : null,
    fallbackColor: typeof data.fallbackColor === 'string' ? data.fallbackColor : '#0E6B63',
    status:
      data.status === 'ready' || data.status === 'error' || data.status === 'pending'
        ? data.status
        : 'ready',
    fetchError: typeof data.fetchError === 'string' ? data.fetchError : null,
    visibility: data.visibility === 'public' ? 'public' : 'private',
    category: (typeof data.category === 'string' ? data.category : 'other') as CategoryId,
    collectionIds: Array.isArray(data.collectionIds)
      ? data.collectionIds.filter((x): x is string => typeof x === 'string')
      : [],
    tags: Array.isArray(data.tags)
      ? data.tags.filter((x): x is string => typeof x === 'string')
      : [],
    saveCount: typeof data.saveCount === 'number' ? data.saveCount : 0,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
    fetchedAt: data.fetchedAt ? toIso(data.fetchedAt) : null,
  };
}

export function serializeCollection(id: string, data: Record<string, unknown>): CollectionRecord {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    ownerDisplayName: String(data.ownerDisplayName ?? 'Curator'),
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    slug: String(data.slug ?? ''),
    visibility: data.visibility === 'public' ? 'public' : 'private',
    featured: Boolean(data.featured),
    category: (typeof data.category === 'string' ? data.category : 'other') as CategoryId,
    coverColor: typeof data.coverColor === 'string' ? data.coverColor : '#0E6B63',
    tags: Array.isArray(data.tags)
      ? data.tags.filter((x): x is string => typeof x === 'string')
      : [],
    linkCount: typeof data.linkCount === 'number' ? data.linkCount : 0,
    saveCount: typeof data.saveCount === 'number' ? data.saveCount : 0,
    previewIcons: Array.isArray(data.previewIcons)
      ? data.previewIcons.filter((x): x is string => typeof x === 'string')
      : [],
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

export interface HomeCatalogData {
  featuredCollections: CollectionRecord[];
  trendingLinks: LinkRecord[];
  newestLinks: LinkRecord[];
  error: string | null;
}

export async function getHomeCatalogData(): Promise<HomeCatalogData> {
  try {
    const db = getAdminDb();
    const [featuredSnap, trendingSnap, newestSnap] = await Promise.all([
      db
        .collection('collections')
        .where('visibility', '==', 'public')
        .where('featured', '==', true)
        .orderBy('saveCount', 'desc')
        .limit(6)
        .get(),
      db
        .collection('links')
        .where('visibility', '==', 'public')
        .orderBy('saveCount', 'desc')
        .limit(12)
        .get(),
      db
        .collection('links')
        .where('visibility', '==', 'public')
        .orderBy('createdAt', 'desc')
        .limit(12)
        .get(),
    ]);

    return {
      featuredCollections: featuredSnap.docs.map((d) => serializeCollection(d.id, d.data())),
      trendingLinks: trendingSnap.docs.map((d) => serializeLink(d.id, d.data())),
      newestLinks: newestSnap.docs.map((d) => serializeLink(d.id, d.data())),
      error: null,
    };
  } catch (err) {
    return {
      featuredCollections: [],
      trendingLinks: [],
      newestLinks: [],
      error: err instanceof Error ? err.message : 'Unable to load catalog.',
    };
  }
}

export async function getPublicExploreData(options?: {
  category?: string;
  query?: string;
}): Promise<{ links: LinkRecord[]; collections: CollectionRecord[]; error: string | null }> {
  try {
    const db = getAdminDb();
    const linksRef = db.collection('links').where('visibility', '==', 'public');
    const colsRef = db.collection('collections').where('visibility', '==', 'public');

    const [linksSnap, colsSnap] = await Promise.all([
      options?.category
        ? linksRef
            .where('category', '==', options.category)
            .orderBy('saveCount', 'desc')
            .limit(48)
            .get()
        : linksRef.orderBy('saveCount', 'desc').limit(48).get(),
      colsRef.orderBy('saveCount', 'desc').limit(24).get(),
    ]);

    let links = linksSnap.docs.map((d) => serializeLink(d.id, d.data()));
    let collections = colsSnap.docs.map((d) => serializeCollection(d.id, d.data()));

    if (options?.category) {
      collections = collections.filter((c) => c.category === options.category);
    }

    const q = options?.query?.trim().toLowerCase();
    if (q) {
      links = links.filter(
        (l) =>
          l.title.toLowerCase().includes(q) ||
          l.domain.toLowerCase().includes(q) ||
          l.description.toLowerCase().includes(q) ||
          l.tags.some((t) => t.toLowerCase().includes(q)),
      );
      collections = collections.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          c.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }

    return { links, collections, error: null };
  } catch (err) {
    return {
      links: [],
      collections: [],
      error: err instanceof Error ? err.message : 'Unable to load public directory.',
    };
  }
}

export async function getPublicLinkById(id: string): Promise<LinkRecord | null> {
  try {
    const db = getAdminDb();
    const docSnap = await db.collection('links').doc(id).get();
    if (!docSnap.exists) return null;
    const link = serializeLink(docSnap.id, docSnap.data() ?? {});
    return link.visibility === 'public' ? link : null;
  } catch {
    return null;
  }
}

export async function getPublicCollectionBySlug(
  slug: string,
): Promise<{ collection: CollectionRecord; links: LinkRecord[] } | null> {
  try {
    const db = getAdminDb();
    const colSnap = await db
      .collection('collections')
      .where('visibility', '==', 'public')
      .where('slug', '==', slug)
      .limit(1)
      .get();
    const first = colSnap.docs[0];
    if (!first) return null;
    const collection = serializeCollection(first.id, first.data());
    const linksSnap = await db
      .collection('links')
      .where('collectionIds', 'array-contains', collection.id)
      .where('visibility', '==', 'public')
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();
    return {
      collection,
      links: linksSnap.docs.map((d) => serializeLink(d.id, d.data())),
    };
  } catch {
    return null;
  }
}
