'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '@/components/providers/auth-provider';
import { useToast } from '@/components/ui/toast';
import { getAuthAndAppCheckHeaders, getFirebaseClient } from '@/lib/firebase/client';
import { safeOwnerDocExists } from '@/lib/firebase/link-capture';
import {
  cacheResolvedDomainLogo,
  mergeResolvedDomainLogos,
} from '@/lib/firebase/logo-cache-client';
import { makeLinkDocId, normalizeUrl, sha256Hex } from '@/lib/url/normalize';
import { CATEGORIES, pickFallbackColor, type CategoryId } from '@/types/shelfmark';
import { slugify } from '@/lib/utils';

const VALID_CATEGORIES = new Set<string>(CATEGORIES.map((c) => c.id));

function sanitizeCategoryForRules(raw: unknown): CategoryId {
  return typeof raw === 'string' && VALID_CATEGORIES.has(raw) ? (raw as CategoryId) : 'other';
}

function sanitizeTagsForRules(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item ?? '')
      .trim()
      .toLowerCase()
      .slice(0, 32);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= 10) break;
    }
  }
  return out;
}

function sanitizeHexForRules(raw: unknown, seed: string): string {
  const str = typeof raw === 'string' ? raw.trim() : '';
  return /^#[0-9a-fA-F]{6}$/.test(str) ? str : pickFallbackColor(seed);
}

async function resolveSafeUrlIdentity(src: Record<string, unknown>, fallbackId: string) {
  const rawUrl = String(src.url || src.normalizedUrl || '').trim();
  const normalizedFallback = rawUrl
    ? normalizeUrl(rawUrl)
    : {
        originalUrl: 'https://example.com',
        normalizedUrl: 'https://example.com',
        domain: 'example.com',
      };
  const url = rawUrl.slice(0, 2048) || normalizedFallback.originalUrl;
  const normalizedUrl =
    (typeof src.normalizedUrl === 'string' && src.normalizedUrl.trim().slice(0, 2048)) ||
    normalizedFallback.normalizedUrl;
  const domain =
    (typeof src.domain === 'string' && src.domain.trim().slice(0, 253)) ||
    normalizedFallback.domain;
  const rawHash = typeof src.urlHash === 'string' ? src.urlHash.trim().toLowerCase() : '';
  const urlHash = /^[a-f0-9]{64}$/.test(rawHash)
    ? rawHash
    : await sha256Hex(normalizedUrl || fallbackId);

  return { url, normalizedUrl, domain, urlHash };
}

export function useSaves() {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname() || '/';
  const { pushToast } = useToast();

  const [savedLinkIds, setSavedLinkIds] = useState<Set<string>>(new Set());
  const [savedCollectionIds, setSavedCollectionIds] = useState<Set<string>>(new Set());
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!user) {
      setSavedLinkIds(new Set());
      setSavedCollectionIds(new Set());
      return;
    }

    const { db } = getFirebaseClient();
    const q = query(collection(db, 'saves'), where('userId', '==', user.uid));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const links = new Set<string>();
        const cols = new Set<string>();
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.targetType === 'link' && typeof data.targetId === 'string') {
            links.add(data.targetId);
          } else if (data.targetType === 'collection' && typeof data.targetId === 'string') {
            cols.add(data.targetId);
          }
        });
        setSavedLinkIds(links);
        setSavedCollectionIds(cols);
      },
      () => {
        // Offline or transient read failure; preserve previous state
      },
    );

    return () => unsubscribe();
  }, [user]);

  const toggleSave = useCallback(
    async (targetType: 'link' | 'collection', targetId: string, label?: string) => {
      const { auth, db } = getFirebaseClient();
      let activeUser = user ?? auth.currentUser;
      if (!activeUser) {
        await auth.authStateReady();
        activeUser = auth.currentUser;
      }
      if (!activeUser) {
        router.push(`/login?next=${encodeURIComponent(pathname)}`);
        return false;
      }

      const key = `${targetType}:${targetId}`;
      const currentlySaved =
        targetType === 'link' ? savedLinkIds.has(targetId) : savedCollectionIds.has(targetId);

      setPendingKeys((prev) => new Set(prev).add(key));
      const applyLocal = (saved: boolean) => {
        const setter = targetType === 'link' ? setSavedLinkIds : setSavedCollectionIds;
        setter((prev) => {
          const next = new Set(prev);
          if (saved) next.add(targetId);
          else next.delete(targetId);
          return next;
        });
      };

      applyLocal(!currentlySaved);

      try {
        const headers = await getAuthAndAppCheckHeaders();
        const res = currentlySaved
          ? await fetch(
              `/api/saves?targetType=${targetType}&targetId=${encodeURIComponent(targetId)}`,
              { method: 'DELETE', headers },
            )
          : await fetch('/api/saves', {
              method: 'POST',
              headers: { ...headers, 'Content-Type': 'application/json' },
              body: JSON.stringify({ targetType, targetId }),
            });

        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as {
            error?: string;
            code?: string;
          };
          if (res.status === 503 && payload.code === 'ADMIN_CREDENTIALS_MISSING') {
            const saveRef = doc(db, 'saves', `${activeUser.uid}_${targetType}_${targetId}`);
            if (currentlySaved) {
              await deleteDoc(saveRef);
            } else if (targetType === 'link') {
              let src: Record<string, unknown> | null = null;
              if (!targetId.startsWith('cat_')) {
                try {
                  const targetSnap = await getDoc(doc(db, 'links', targetId));
                  if (targetSnap.exists()) src = targetSnap.data() ?? {};
                } catch {
                  // Fallback to catalog directory lookup
                }
              }
              if (!src) {
                const catRes = await fetch(`/api/directory?id=${encodeURIComponent(targetId)}`);
                if (catRes.ok) {
                  const catPayload = (await catRes.json()) as {
                    link?: Record<string, unknown>;
                  };
                  src = catPayload.link ?? null;
                }
              }
              if (!src) throw new Error('Link not found.');

              const identity = await resolveSafeUrlIdentity(src, targetId);
              const isOwn = src.ownerId === activeUser.uid;
              const copiedDocId = isOwn
                ? targetId
                : makeLinkDocId(activeUser.uid, identity.urlHash);

              if (!isOwn) {
                const copyRef = doc(db, 'links', copiedDocId);
                const exists = await safeOwnerDocExists('links', copyRef, activeUser.uid);
                if (!exists) {
                  await setDoc(copyRef, {
                    ownerId: activeUser.uid,
                    url: identity.url,
                    normalizedUrl: identity.normalizedUrl,
                    urlHash: identity.urlHash,
                    domain: identity.domain,
                    title: String(src.title || identity.domain)
                      .trim()
                      .slice(0, 200),
                    description: String(src.description ?? '')
                      .trim()
                      .slice(0, 600),
                    iconUrl: null,
                    iconStoragePath: null,
                    ogImageUrl: null,
                    fallbackColor: sanitizeHexForRules(src.fallbackColor, identity.domain),
                    status: 'pending',
                    fetchError: null,
                    visibility: 'private',
                    category: sanitizeCategoryForRules(src.category),
                    collectionIds: [],
                    tags: sanitizeTagsForRules(src.tags),
                    saveCount: 0,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                    fetchedAt: null,
                  });
                }
              }

              const targetOwnerId =
                String(src.ownerId ?? '')
                  .trim()
                  .slice(0, 128) || 'shelfmark_editorial';
              await setDoc(saveRef, {
                userId: activeUser.uid,
                targetType: 'link',
                targetId,
                targetOwnerId,
                copiedDocId: copiedDocId.slice(0, 128),
                createdAt: serverTimestamp(),
              });

              if (typeof src.iconUrl === 'string' && src.iconUrl) {
                cacheResolvedDomainLogo(identity.domain, src.iconUrl);
              } else {
                void fetch(`/api/links/preview?url=${encodeURIComponent(identity.normalizedUrl)}`, {
                  method: 'GET',
                  headers,
                })
                  .then((r) => (r.ok ? r.json() : null))
                  .then((p: { iconUrl?: string | null; domain?: string } | null) => {
                    if (p?.iconUrl) {
                      cacheResolvedDomainLogo(String(p.domain || identity.domain), p.iconUrl);
                    }
                  })
                  .catch(() => {});
              }
            } else {
              let srcCol: Record<string, unknown> | null = null;
              let colMemberLinks: Array<Record<string, unknown>> = [];
              if (!targetId.startsWith('col_ws_')) {
                try {
                  const colSnap = await getDoc(doc(db, 'collections', targetId));
                  if (colSnap.exists()) {
                    srcCol = colSnap.data() ?? {};
                    const linksSnap = await getDocs(
                      query(
                        collection(db, 'links'),
                        where('collectionIds', 'array-contains', targetId),
                        where('visibility', '==', 'public'),
                      ),
                    );
                    colMemberLinks = linksSnap.docs.map((d) => d.data());
                  }
                } catch {
                  // Fallback to catalog directory lookup
                }
              }
              if (!srcCol) {
                const catRes = await fetch(
                  `/api/directory?collectionId=${encodeURIComponent(targetId)}`,
                );
                if (catRes.ok) {
                  const catPayload = (await catRes.json()) as {
                    collection?: Record<string, unknown>;
                    links?: Array<Record<string, unknown>>;
                  };
                  srcCol = catPayload.collection ?? null;
                  colMemberLinks = catPayload.links ?? [];
                }
              }
              if (!srcCol) throw new Error('Collection not found.');
              const copiedColId = `${activeUser.uid}_col_${targetId}`.slice(0, 128);
              await Promise.all(
                colMemberLinks.slice(0, 40).map(async (item, idx) => {
                  const identity = await resolveSafeUrlIdentity(item, `${targetId}_${idx}`);
                  const targetLinkId = makeLinkDocId(activeUser.uid, identity.urlHash);
                  const copyRef = doc(db, 'links', targetLinkId);
                  const exists = await safeOwnerDocExists('links', copyRef, activeUser.uid);
                  if (!exists) {
                    await setDoc(copyRef, {
                      ownerId: activeUser.uid,
                      url: identity.url,
                      normalizedUrl: identity.normalizedUrl,
                      urlHash: identity.urlHash,
                      domain: identity.domain,
                      title: String(item.title || identity.domain)
                        .trim()
                        .slice(0, 200),
                      description: String(item.description ?? '')
                        .trim()
                        .slice(0, 600),
                      iconUrl: null,
                      iconStoragePath: null,
                      ogImageUrl: null,
                      fallbackColor: sanitizeHexForRules(item.fallbackColor, identity.domain),
                      status: 'pending',
                      fetchError: null,
                      visibility: 'private',
                      category: sanitizeCategoryForRules(item.category),
                      collectionIds: [copiedColId],
                      tags: sanitizeTagsForRules(item.tags),
                      saveCount: 0,
                      createdAt: serverTimestamp(),
                      updatedAt: serverTimestamp(),
                      fetchedAt: null,
                    });
                  }
                }),
              );

              const uidSlugSuffix =
                activeUser.uid
                  .toLowerCase()
                  .replace(/[^a-z0-9]/g, '')
                  .slice(0, 6) || 'user';
              const rawColSlug =
                slugify(String(srcCol.slug || srcCol.title || 'shelf')).slice(0, 50) || 'shelf';
              const safeSlug = `${rawColSlug}-${uidSlugSuffix}`.slice(0, 80);

              await setDoc(doc(db, 'collections', copiedColId), {
                ownerId: activeUser.uid,
                ownerDisplayName:
                  String(activeUser.displayName || 'Shelfmark Member')
                    .trim()
                    .slice(0, 80) || 'Shelfmark Member',
                title:
                  String(srcCol.title ?? 'Saved Collection')
                    .trim()
                    .slice(0, 100) || 'Saved Collection',
                description: String(srcCol.description ?? '')
                  .trim()
                  .slice(0, 500),
                slug: safeSlug,
                visibility: 'private',
                featured: false,
                category: sanitizeCategoryForRules(srcCol.category),
                coverColor: sanitizeHexForRules(srcCol.coverColor, safeSlug),
                tags: sanitizeTagsForRules(srcCol.tags),
                linkCount: Math.min(500, colMemberLinks.length),
                saveCount: 0,
                previewIcons: [],
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              const targetOwnerId =
                String(srcCol.ownerId ?? '')
                  .trim()
                  .slice(0, 128) || 'shelfmark_editorial';
              await setDoc(saveRef, {
                userId: activeUser.uid,
                targetType: 'collection',
                targetId,
                targetOwnerId,
                copiedDocId: copiedColId,
                createdAt: serverTimestamp(),
              });

              const knownPairs = colMemberLinks
                .filter(
                  (item) =>
                    typeof item.domain === 'string' &&
                    typeof item.iconUrl === 'string' &&
                    item.iconUrl.length > 0,
                )
                .map((item) => ({
                  domain: String(item.domain),
                  iconUrl: String(item.iconUrl),
                }));
              mergeResolvedDomainLogos(knownPairs);

              const missingItems = colMemberLinks
                .filter(
                  (item) =>
                    !item.iconUrl &&
                    typeof item.url === 'string' &&
                    typeof item.domain === 'string',
                )
                .slice(0, 25);
              if (missingItems.length > 0) {
                void fetch('/api/links/backfill-logos', {
                  method: 'POST',
                  headers: { ...headers, 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    links: missingItems.map((item, idx) => ({
                      id: String(item.urlHash ?? `item_${idx}`),
                      url: String(item.normalizedUrl || item.url),
                      domain: String(item.domain),
                    })),
                  }),
                })
                  .then((r) => (r.ok ? r.json() : null))
                  .then((backfillPayload: { logos?: Record<string, string> } | null) => {
                    const logos = backfillPayload?.logos ?? {};
                    const pairs: Array<{ domain: string; iconUrl: string }> = [];
                    missingItems.forEach((item, idx) => {
                      const keyId = String(item.urlHash ?? `item_${idx}`);
                      const iconUrl = logos[keyId];
                      if (iconUrl && typeof item.domain === 'string') {
                        pairs.push({ domain: item.domain, iconUrl });
                      }
                    });
                    mergeResolvedDomainLogos(pairs);
                  })
                  .catch(() => {});
              }
            }
          } else {
            throw new Error(payload.error || 'Could not update save.');
          }
        }

        pushToast({
          title: currentlySaved ? 'Removed from saved' : 'Saved to your library',
          description: label,
          variant: 'success',
        });
        return !currentlySaved;
      } catch (err) {
        applyLocal(currentlySaved);
        pushToast({
          title: 'Save failed',
          description: err instanceof Error ? err.message : 'Please try again.',
          variant: 'error',
        });
        return currentlySaved;
      } finally {
        setPendingKeys((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [user, router, pathname, savedLinkIds, savedCollectionIds, pushToast],
  );

  return {
    savedLinkIds,
    savedCollectionIds,
    pendingKeys,
    toggleSave,
  };
}
