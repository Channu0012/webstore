import { Timestamp } from 'firebase-admin/firestore';
import { invalidatePublicCatalogCache } from '@/lib/data/public-catalog';
import { getAdminDb } from '@/lib/firebase/admin';
import { serializeLink } from '@/lib/data/public-catalog';
import { resolveSiteMetadataAndLogo } from '@/lib/server/logo-resolver';
import { consumeFetchRateLimit } from '@/lib/server/rate-limit';
import { SsrfBlockedError } from '@/lib/server/ssrf-fetch';
import { makeLinkDocId, normalizeUrl, sha256Hex } from '@/lib/url/normalize';
import { CATEGORIES, pickFallbackColor, type CategoryId, type LinkRecord } from '@/types/shelfmark';

const VALID_CATEGORIES = new Set<string>(CATEGORIES.map((c) => c.id));

function sanitizeCategory(raw: unknown): CategoryId {
  return typeof raw === 'string' && VALID_CATEGORIES.has(raw) ? (raw as CategoryId) : 'other';
}

function sanitizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().toLowerCase().slice(0, 32);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= 10) break;
    }
  }
  return out;
}

export interface IngestLinkParams {
  uid: string;
  rawUrl: string;
  category?: unknown;
  visibility?: unknown;
  tags?: unknown;
  collectionIds?: unknown;
  customTitle?: unknown;
  customDescription?: unknown;
  forceRefresh?: boolean;
}

export interface IngestLinkOutcome {
  link: LinkRecord;
  duplicate: boolean;
  rateLimited?: { retryAfterSeconds: number };
  ssrfBlocked?: string;
}

export async function ingestLinkForUser(params: IngestLinkParams): Promise<IngestLinkOutcome> {
  const { originalUrl, normalizedUrl, domain } = normalizeUrl(params.rawUrl);
  const urlHash = await sha256Hex(normalizedUrl);
  const linkId = makeLinkDocId(params.uid, urlHash);

  const db = getAdminDb();
  const ref = db.collection('links').doc(linkId);
  const existingSnap = await ref.get();

  if (existingSnap.exists) {
    const existingData = existingSnap.data() ?? {};
    if (existingData.ownerId !== params.uid) {
      throw new Error('Link document ownership mismatch.');
    }
    if (!params.forceRefresh && existingData.status === 'ready') {
      return {
        link: serializeLink(linkId, existingData),
        duplicate: true,
      };
    }
  }

  const rateLimit = await consumeFetchRateLimit(params.uid);
  if (!rateLimit.allowed) {
    const fallbackLink = existingSnap.exists
      ? serializeLink(linkId, existingSnap.data() ?? {})
      : {
          id: linkId,
          ownerId: params.uid,
          url: originalUrl,
          normalizedUrl,
          urlHash,
          domain,
          title: domain,
          description: '',
          iconUrl: null,
          iconStoragePath: null,
          ogImageUrl: null,
          fallbackColor: pickFallbackColor(domain),
          status: 'error' as const,
          fetchError: 'Rate limit exceeded.',
          visibility: 'private' as const,
          category: sanitizeCategory(params.category),
          collectionIds: [],
          tags: sanitizeTags(params.tags),
          saveCount: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          fetchedAt: null,
        };
    return {
      link: fallbackLink,
      duplicate: false,
      rateLimited: { retryAfterSeconds: rateLimit.retryAfterSeconds },
    };
  }

  const now = Timestamp.now();
  const visibility: 'private' | 'public' = params.visibility === 'public' ? 'public' : 'private';
  const customTitle =
    typeof params.customTitle === 'string' ? params.customTitle.trim().slice(0, 200) : '';
  const customDescription =
    typeof params.customDescription === 'string'
      ? params.customDescription.trim().slice(0, 600)
      : '';
  const collectionIds = Array.isArray(params.collectionIds)
    ? params.collectionIds
        .filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 128)
        .slice(0, 20)
    : [];

  if (!existingSnap.exists) {
    await ref.set({
      ownerId: params.uid,
      url: originalUrl,
      normalizedUrl,
      urlHash,
      domain,
      title: customTitle || domain,
      description: customDescription,
      iconUrl: null,
      iconStoragePath: null,
      ogImageUrl: null,
      fallbackColor: pickFallbackColor(domain),
      status: 'pending',
      fetchError: null,
      visibility,
      category: sanitizeCategory(params.category),
      collectionIds,
      tags: sanitizeTags(params.tags),
      saveCount: 0,
      createdAt: now,
      updatedAt: now,
      fetchedAt: null,
    });
  }

  try {
    const resolved = await resolveSiteMetadataAndLogo({
      rawUrl: normalizedUrl,
      forceRefresh: params.forceRefresh,
    });

    const doneTs = Timestamp.now();
    const existingData = existingSnap.exists ? (existingSnap.data() ?? {}) : {};
    const existingTitle = typeof existingData.title === 'string' ? existingData.title.trim() : '';
    const keepCustomTitle = existingTitle && existingTitle !== domain && !params.forceRefresh;

    // If page HTML failed AND no icon or user title exists, record clear error state for retry
    if (resolved.pageFetchError && !resolved.iconUrl && !customTitle) {
      await ref.update({
        status: 'error',
        fetchError: resolved.pageFetchError,
        updatedAt: doneTs,
      });
      const updatedSnap = await ref.get();
      return {
        link: serializeLink(linkId, updatedSnap.data() ?? {}),
        duplicate: false,
      };
    }

    await ref.update({
      title: keepCustomTitle ? existingTitle : customTitle || resolved.title,
      description: customDescription || resolved.description,
      iconUrl: resolved.iconUrl,
      iconStoragePath: resolved.iconStoragePath,
      ogImageUrl: resolved.ogImageUrl,
      status: 'ready',
      fetchError: null,
      fetchedAt: doneTs,
      updatedAt: doneTs,
    });
    if (visibility === 'public' || existingData.visibility === 'public') {
      invalidatePublicCatalogCache();
    }
    const updatedSnap = await ref.get();
    return {
      link: serializeLink(linkId, updatedSnap.data() ?? {}),
      duplicate: false,
    };
  } catch (err: unknown) {
    const errMsg =
      err instanceof Error ? err.message.slice(0, 300) : 'Unable to fetch site metadata.';
    const errTs = Timestamp.now();
    await ref.update({
      status: 'error',
      fetchError: errMsg,
      updatedAt: errTs,
    });
    const updatedSnap = await ref.get();
    return {
      link: serializeLink(linkId, updatedSnap.data() ?? {}),
      duplicate: false,
      ...(err instanceof SsrfBlockedError ? { ssrfBlocked: errMsg } : {}),
    };
  }
}
