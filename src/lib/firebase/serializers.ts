import type { CategoryId, CollectionRecord, LinkRecord } from '@/types/shelfmark';

export function toIsoString(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value) {
    const fn = (value as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') {
      return fn.call(value).toISOString();
    }
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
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
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
    fetchedAt: data.fetchedAt ? toIsoString(data.fetchedAt) : null,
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
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}
