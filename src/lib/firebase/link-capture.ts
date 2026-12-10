'use client';

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { getAuthAndAppCheckHeaders, getFirebaseClient } from '@/lib/firebase/client';
import { cacheResolvedDomainLogo } from '@/lib/firebase/logo-cache-client';
import { makeLinkDocId, normalizeUrl, sha256Hex } from '@/lib/url/normalize';
import { pickFallbackColor, type CategoryId, type LinkRecord } from '@/types/shelfmark';

export interface PreviewLinkResult {
  url: string;
  domain: string;
  title: string;
  description: string;
  iconUrl: string | null;
  ogImageUrl: string | null;
  fallbackColor: string;
  reusedFromCache: boolean;
  pageFetchError: string | null;
}

export interface CaptureUrlOptions {
  uid: string;
  rawUrl: string;
  category?: CategoryId;
  visibility?: 'private' | 'public';
  tags?: string[];
  collectionIds?: string[];
  isOffline?: boolean;
  previewTitle?: string;
  previewDescription?: string;
  previewIconUrl?: string | null;
}

export interface CaptureUrlResult {
  linkId: string;
  duplicate: boolean;
  offlineQueued: boolean;
  link?: LinkRecord;
  error?: string;
}

/**
 * Checks whether an owner-scoped document already exists without failing when deployed
 * Firestore rules reject getDoc() on non-existent docs (resource == null).
 */
export async function safeOwnerDocExists(
  collectionName: 'links' | 'collections',
  ref: DocumentReference,
  ownerUid: string,
): Promise<boolean> {
  try {
    const snap = await getDoc(ref);
    return snap.exists();
  } catch {
    try {
      const { db } = getFirebaseClient();
      const ownerSnap = await getDocs(
        query(collection(db, collectionName), where('ownerId', '==', ownerUid)),
      );
      return ownerSnap.docs.some((d) => d.id === ref.id);
    } catch {
      return false;
    }
  }
}

export async function previewUrlMetadata(
  rawUrl: string,
  signal?: AbortSignal,
): Promise<PreviewLinkResult> {
  const headers = await getAuthAndAppCheckHeaders();
  const res = await fetch(`/api/links/preview?url=${encodeURIComponent(rawUrl)}`, {
    method: 'GET',
    headers,
    signal,
  });
  const payload = (await res.json().catch(() => ({}))) as PreviewLinkResult & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(payload.error || 'Unable to preview URL.');
  }
  if (payload.iconUrl && payload.domain) {
    cacheResolvedDomainLogo(payload.domain, payload.iconUrl);
  }
  return payload;
}

export async function captureUrlForUser(options: CaptureUrlOptions): Promise<CaptureUrlResult> {
  const { originalUrl, normalizedUrl, domain } = normalizeUrl(options.rawUrl);
  const urlHash = await sha256Hex(normalizedUrl);
  const linkId = makeLinkDocId(options.uid, urlHash);
  const { db } = getFirebaseClient();
  const ref = doc(db, 'links', linkId);

  const alreadyExists = await safeOwnerDocExists('links', ref, options.uid);
  if (alreadyExists) {
    return {
      linkId,
      duplicate: true,
      offlineQueued: false,
    };
  }

  const cleanTags = Array.from(
    new Set((options.tags ?? []).map((t) => t.trim().toLowerCase().slice(0, 32)).filter(Boolean)),
  ).slice(0, 10);

  const cleanCollections = (options.collectionIds ?? []).filter(Boolean).slice(0, 20);
  const category: CategoryId = options.category ?? 'other';
  const visibility = options.visibility === 'public' ? 'public' : 'private';
  const fallbackColor = pickFallbackColor(domain);

  const initialTitle = (options.previewTitle?.trim() || domain).slice(0, 200);
  const initialDescription = (options.previewDescription?.trim() || '').slice(0, 600);
  if (options.previewIconUrl) {
    cacheResolvedDomainLogo(domain, options.previewIconUrl);
  }

  await setDoc(ref, {
    ownerId: options.uid,
    url: originalUrl,
    normalizedUrl,
    urlHash,
    domain,
    title: initialTitle,
    description: initialDescription,
    iconUrl: null,
    iconStoragePath: null,
    ogImageUrl: null,
    fallbackColor,
    status: 'pending',
    fetchError: null,
    visibility,
    category,
    collectionIds: cleanCollections,
    tags: cleanTags,
    saveCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    fetchedAt: null,
  });

  if (options.isOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return {
      linkId,
      duplicate: false,
      offlineQueued: true,
    };
  }

  try {
    const headers = await getAuthAndAppCheckHeaders();
    const res = await fetch('/api/links/ingest', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: originalUrl,
        category,
        visibility,
        tags: cleanTags,
        collectionIds: cleanCollections,
        customTitle: options.previewTitle?.trim() || undefined,
        customDescription: options.previewDescription?.trim() || undefined,
      }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      link?: LinkRecord;
      metadataOnly?: boolean;
      extracted?: {
        title?: string;
        description?: string;
        iconUrl?: string | null;
        ogImageUrl?: string | null;
        pageFetchError?: string | null;
      };
      duplicate?: boolean;
      error?: string;
    };
    if (!res.ok) {
      return {
        linkId,
        duplicate: false,
        offlineQueued: false,
        link: payload.link,
        error: payload.error || 'Metadata fetch failed.',
      };
    }

    if (payload.link?.iconUrl) {
      cacheResolvedDomainLogo(payload.link.domain, payload.link.iconUrl);
    }

    if (payload.metadataOnly && payload.extracted) {
      const nextTitle = (payload.extracted.title || initialTitle || domain).slice(0, 200);
      const nextDesc = (payload.extracted.description || initialDescription || '').slice(0, 600);
      const resolvedIconUrl = payload.extracted.iconUrl ?? options.previewIconUrl ?? null;
      if (resolvedIconUrl) {
        cacheResolvedDomainLogo(domain, resolvedIconUrl);
      }

      await updateDoc(ref, {
        title: nextTitle,
        description: nextDesc,
        updatedAt: serverTimestamp(),
      });

      const nowIso = new Date().toISOString();
      return {
        linkId,
        duplicate: false,
        offlineQueued: false,
        link: {
          id: linkId,
          ownerId: options.uid,
          url: originalUrl,
          normalizedUrl,
          urlHash,
          domain,
          title: nextTitle,
          description: nextDesc,
          iconUrl: resolvedIconUrl,
          iconStoragePath: null,
          ogImageUrl: payload.extracted.ogImageUrl ?? null,
          fallbackColor,
          status: 'ready',
          fetchError: payload.extracted.pageFetchError ?? null,
          visibility,
          category,
          collectionIds: cleanCollections,
          tags: cleanTags,
          saveCount: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
          fetchedAt: nowIso,
        },
      };
    }

    return {
      linkId,
      duplicate: Boolean(payload.duplicate),
      offlineQueued: false,
      link: payload.link,
    };
  } catch (err: unknown) {
    return {
      linkId,
      duplicate: false,
      offlineQueued: false,
      error: err instanceof Error ? err.message : 'Unable to fetch link metadata.',
    };
  }
}

export async function refreshLinkMetadata(
  linkId: string,
  fallbackUrl?: string,
): Promise<LinkRecord | null> {
  const headers = await getAuthAndAppCheckHeaders();
  const res = await fetch(`/api/links/${encodeURIComponent(linkId)}/refresh`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(fallbackUrl ? { url: fallbackUrl } : {}),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    link?: LinkRecord;
    metadataOnly?: boolean;
    extracted?: {
      title?: string;
      description?: string;
      iconUrl?: string | null;
      domain?: string;
    };
    error?: string;
  };
  if (!res.ok) {
    throw new Error(payload.error || 'Unable to refresh metadata.');
  }
  if (payload.link?.iconUrl) {
    cacheResolvedDomainLogo(payload.link.domain, payload.link.iconUrl);
  }
  if (payload.metadataOnly && payload.extracted) {
    const { db } = getFirebaseClient();
    const ref = doc(db, 'links', linkId);
    const snap = await getDoc(ref);
    const domain = snap.exists()
      ? String(snap.data()?.domain ?? '')
      : (payload.extracted.domain ?? '');
    if (payload.extracted.iconUrl && domain) {
      cacheResolvedDomainLogo(domain, payload.extracted.iconUrl);
    }
    await updateDoc(ref, {
      title: (payload.extracted.title || domain).slice(0, 200),
      description: (payload.extracted.description || '').slice(0, 600),
      updatedAt: serverTimestamp(),
    });
    return null;
  }
  if (!payload.link) {
    throw new Error(payload.error || 'Unable to refresh metadata.');
  }
  return payload.link;
}

export async function fetchOwnerCollectionsOnce(
  uid: string,
): Promise<Array<{ id: string; title: string }>> {
  const { db } = getFirebaseClient();
  const snap = await getDocs(query(collection(db, 'collections'), where('ownerId', '==', uid)));
  return snap.docs
    .map((d) => ({
      id: d.id,
      title: String(d.data()?.title ?? 'Untitled collection'),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
}
