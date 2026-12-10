import { NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import {
  findCatalogCollectionById,
  findCatalogLinkById,
  getCatalogCollectionMembers,
} from '@/lib/catalog';
import { invalidatePublicCatalogCache } from '@/lib/data/public-catalog';
import {
  AuthVerificationError,
  getAdminDb,
  hasAdminCredentials,
  verifyRequestAuth,
} from '@/lib/firebase/admin';
import { lookupStoredLogoForDomain, resolveLogoOnlyForDomain } from '@/lib/server/logo-resolver';
import { consumeScopedRateLimit } from '@/lib/server/rate-limit';
import { makeLinkDocId } from '@/lib/url/normalize';
import { slugify } from '@/lib/utils';

export const dynamic = 'force-dynamic';

interface SaveBody {
  targetType?: unknown;
  targetId?: unknown;
}

export async function POST(request: Request) {
  try {
    if (!hasAdminCredentials()) {
      const authHeader = request.headers.get('authorization') || '';
      if (!authHeader.startsWith('Bearer ') || !authHeader.slice('Bearer '.length).trim()) {
        return NextResponse.json(
          { error: 'Missing or invalid Authorization header.' },
          { status: 401 },
        );
      }
      return NextResponse.json(
        {
          error: 'Server Admin credentials unavailable; use client Firestore SDK fallback.',
          code: 'ADMIN_CREDENTIALS_MISSING',
        },
        { status: 503 },
      );
    }

    const auth = await verifyRequestAuth(request);
    const rate = await consumeScopedRateLimit({
      key: auth.uid,
      bucket: 'saves',
      maxPerMinute: 90,
      maxPerDay: 2000,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Too many save actions. Try again in ${rate.retryAfterSeconds}s.`,
          retryAfterSeconds: rate.retryAfterSeconds,
        },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } },
      );
    }

    const body = (await request.json().catch(() => null)) as SaveBody | null;
    const targetType = body?.targetType;
    const targetId = typeof body?.targetId === 'string' ? body.targetId.trim() : '';

    if (
      (targetType !== 'link' && targetType !== 'collection') ||
      !targetId ||
      targetId.length > 128
    ) {
      return NextResponse.json({ error: 'Invalid save target.' }, { status: 400 });
    }

    const db = getAdminDb();
    const saveId = `${auth.uid}_${targetType}_${targetId}`;
    const saveRef = db.collection('saves').doc(saveId);

    if (targetType === 'link') {
      const targetRef = db.collection('links').doc(targetId);
      const curatedLink = findCatalogLinkById(targetId);
      const result = await db.runTransaction(async (tx) => {
        const [saveSnap, targetSnap] = await Promise.all([
          tx.get(saveRef),
          curatedLink ? Promise.resolve(null) : tx.get(targetRef),
        ]);

        const source =
          targetSnap && targetSnap.exists
            ? (targetSnap.data() ?? {})
            : curatedLink
              ? {
                  ownerId: curatedLink.ownerId,
                  url: curatedLink.url,
                  normalizedUrl: curatedLink.normalizedUrl,
                  urlHash: curatedLink.urlHash,
                  domain: curatedLink.domain,
                  title: curatedLink.title,
                  description: curatedLink.description,
                  iconUrl: curatedLink.iconUrl,
                  iconStoragePath: curatedLink.iconStoragePath,
                  ogImageUrl: curatedLink.ogImageUrl,
                  fallbackColor: curatedLink.fallbackColor,
                  status: curatedLink.status,
                  visibility: 'public',
                  category: curatedLink.category,
                  tags: curatedLink.tags,
                  fetchedAt: null,
                }
              : null;

        if (!source) {
          return { notFound: true as const };
        }
        if (source.visibility !== 'public' && source.ownerId !== auth.uid) {
          return { forbidden: true as const };
        }
        if (saveSnap.exists) {
          return {
            saved: true as const,
            copiedDocId: (saveSnap.data()?.copiedDocId as string | null) ?? null,
          };
        }

        const urlHash = String(source.urlHash ?? '');
        const copiedDocId =
          source.ownerId === auth.uid
            ? targetId
            : urlHash
              ? makeLinkDocId(auth.uid, urlHash)
              : `${auth.uid}_${targetId.slice(0, 16)}`;

        const copyRef = db.collection('links').doc(copiedDocId);
        const copySnap = source.ownerId === auth.uid ? null : await tx.get(copyRef);
        const now = Timestamp.now();

        if (source.ownerId !== auth.uid && copySnap && !copySnap.exists) {
          tx.set(copyRef, {
            ownerId: auth.uid,
            url: source.url,
            normalizedUrl: source.normalizedUrl,
            urlHash: source.urlHash,
            domain: source.domain,
            title: source.title,
            description: source.description ?? '',
            iconUrl: source.iconUrl ?? null,
            iconStoragePath: source.iconStoragePath ?? null,
            ogImageUrl: source.ogImageUrl ?? null,
            fallbackColor: source.fallbackColor ?? '#0E6B63',
            status: source.status ?? 'ready',
            fetchError: null,
            visibility: 'private',
            category: source.category ?? 'other',
            collectionIds: [],
            tags: Array.isArray(source.tags) ? source.tags.slice(0, 10) : [],
            saveCount: 0,
            createdAt: now,
            updatedAt: now,
            fetchedAt: source.fetchedAt ?? now,
          });
        }

        tx.set(saveRef, {
          userId: auth.uid,
          targetType: 'link',
          targetId,
          targetOwnerId: String(source.ownerId ?? ''),
          copiedDocId,
          createdAt: now,
        });

        if (targetSnap?.exists) {
          tx.update(targetRef, {
            saveCount: FieldValue.increment(1),
          });
        }

        const needsLogoResolve =
          source.ownerId !== auth.uid &&
          !source.iconUrl &&
          typeof source.url === 'string' &&
          typeof source.domain === 'string'
            ? {
                url: String(source.normalizedUrl || source.url),
                domain: String(source.domain),
              }
            : null;

        return { saved: true as const, copiedDocId, needsLogoResolve };
      });

      if ('notFound' in result) {
        return NextResponse.json({ error: 'Link not found.' }, { status: 404 });
      }
      if ('forbidden' in result) {
        return NextResponse.json({ error: 'You cannot save a private link.' }, { status: 403 });
      }

      if (result.needsLogoResolve) {
        try {
          const resolved = await resolveLogoOnlyForDomain(result.needsLogoResolve);
          if (resolved.iconUrl) {
            await db.collection('links').doc(result.copiedDocId).update({
              iconUrl: resolved.iconUrl,
              iconStoragePath: resolved.iconStoragePath,
              updatedAt: Timestamp.now(),
            });
          }
        } catch {
          // Non-fatal logo enrichment fallback
        }
      }

      invalidatePublicCatalogCache();
      return NextResponse.json({ saved: result.saved, copiedDocId: result.copiedDocId });
    }

    // Save public collection -> clone collection + non-duplicate links into user library
    const colRef = db.collection('collections').doc(targetId);
    const curatedCol = findCatalogCollectionById(targetId);
    const colSnap = curatedCol ? null : await colRef.get();
    if (!curatedCol && (!colSnap || !colSnap.exists)) {
      return NextResponse.json({ error: 'Collection not found.' }, { status: 404 });
    }
    const sourceCol =
      colSnap && colSnap.exists
        ? (colSnap.data() ?? {})
        : {
            ownerId: curatedCol?.ownerId ?? 'shelfmark_editorial',
            title: curatedCol?.title ?? 'Saved Collection',
            description: curatedCol?.description ?? '',
            slug: curatedCol?.slug ?? targetId,
            visibility: 'public',
            category: curatedCol?.category ?? 'other',
            coverColor: curatedCol?.coverColor ?? '#0E6B63',
            tags: curatedCol?.tags ?? [],
            previewIcons: curatedCol?.previewIcons ?? [],
          };
    if (sourceCol.visibility !== 'public' && sourceCol.ownerId !== auth.uid) {
      return NextResponse.json({ error: 'Collection is private.' }, { status: 403 });
    }

    const sourceLinkItems: Array<{ id: string; data: Record<string, unknown> }> =
      colSnap && colSnap.exists
        ? (
            await db
              .collection('links')
              .where('collectionIds', 'array-contains', targetId)
              .where('visibility', '==', 'public')
              .limit(100)
              .get()
          ).docs.map((d) => ({ id: d.id, data: d.data() }))
        : getCatalogCollectionMembers(targetId)
            .slice(0, 50)
            .map((link) => ({
              id: link.id,
              data: {
                url: link.url,
                normalizedUrl: link.normalizedUrl,
                urlHash: link.urlHash,
                domain: link.domain,
                title: link.title,
                description: link.description,
                iconUrl: link.iconUrl,
                iconStoragePath: link.iconStoragePath,
                ogImageUrl: link.ogImageUrl,
                fallbackColor: link.fallbackColor,
                status: link.status,
                category: link.category,
                tags: link.tags,
                fetchedAt: null,
              },
            }));

    const cachedLogosByDomain = new Map<
      string,
      { iconUrl: string | null; iconStoragePath: string | null }
    >();
    await Promise.all(
      sourceLinkItems.map(async ({ data }) => {
        const domain = typeof data.domain === 'string' ? data.domain : '';
        if (!domain || data.iconUrl || cachedLogosByDomain.has(domain)) return;
        const cached = await lookupStoredLogoForDomain(domain).catch(() => null);
        if (cached?.hit && cached.iconUrl) {
          cachedLogosByDomain.set(domain, {
            iconUrl: cached.iconUrl,
            iconStoragePath: cached.iconStoragePath,
          });
        }
      }),
    );

    const copiedColId = `${auth.uid}_col_${targetId}`.slice(0, 128);
    const copiedSlug = `${slugify(String(sourceCol.slug || sourceCol.title || 'shelf')).slice(0, 50)}-${auth.uid.slice(0, 6).toLowerCase()}-${Date.now().toString(36).slice(-4)}`;

    const userDocSnap = await db.collection('users').doc(auth.uid).get();
    const resolvedDisplayName = (
      userDocSnap.exists && typeof userDocSnap.data()?.displayName === 'string'
        ? userDocSnap.data()?.displayName
        : auth.displayName
    ).slice(0, 80);

    const result = await db.runTransaction(async (tx) => {
      const copiedColRef = db.collection('collections').doc(copiedColId);
      const [existingSave, existingCopiedCol] = await Promise.all([
        tx.get(saveRef),
        tx.get(copiedColRef),
      ]);
      if (existingSave.exists) {
        return {
          saved: true as const,
          copiedDocId: (existingSave.data()?.copiedDocId as string | null) ?? copiedColId,
        };
      }

      const now = Timestamp.now();

      const linkDocs = await Promise.all(
        sourceLinkItems.map(async (srcDoc) => {
          const srcData = srcDoc.data;
          const targetLinkId = makeLinkDocId(auth.uid, String(srcData.urlHash ?? srcDoc.id));
          const targetLinkRef = db.collection('links').doc(targetLinkId);
          const targetLinkSnap = await tx.get(targetLinkRef);
          return { srcData, targetLinkRef, targetLinkSnap };
        }),
      );

      for (const { srcData, targetLinkRef, targetLinkSnap } of linkDocs) {
        if (!targetLinkSnap.exists) {
          const domainKey = typeof srcData.domain === 'string' ? srcData.domain : '';
          const cachedLogo = domainKey ? cachedLogosByDomain.get(domainKey) : undefined;
          tx.set(targetLinkRef, {
            ownerId: auth.uid,
            url: srcData.url,
            normalizedUrl: srcData.normalizedUrl,
            urlHash: srcData.urlHash,
            domain: srcData.domain,
            title: srcData.title,
            description: srcData.description ?? '',
            iconUrl: srcData.iconUrl ?? cachedLogo?.iconUrl ?? null,
            iconStoragePath: srcData.iconStoragePath ?? cachedLogo?.iconStoragePath ?? null,
            ogImageUrl: srcData.ogImageUrl ?? null,
            fallbackColor: srcData.fallbackColor ?? '#0E6B63',
            status: srcData.status ?? 'ready',
            fetchError: null,
            visibility: 'private',
            category: srcData.category ?? 'other',
            collectionIds: [copiedColId],
            tags: Array.isArray(srcData.tags) ? srcData.tags.slice(0, 10) : [],
            saveCount: 0,
            createdAt: now,
            updatedAt: now,
            fetchedAt: srcData.fetchedAt ?? now,
          });
        } else {
          const existingCols = Array.isArray(targetLinkSnap.data()?.collectionIds)
            ? (targetLinkSnap.data()?.collectionIds as string[])
            : [];
          if (!existingCols.includes(copiedColId) && existingCols.length < 20) {
            tx.update(targetLinkRef, {
              collectionIds: [...existingCols, copiedColId],
              updatedAt: now,
            });
          }
        }
      }

      if (!existingCopiedCol.exists) {
        const derivedPreviewIcons =
          Array.isArray(sourceCol.previewIcons) && sourceCol.previewIcons.length > 0
            ? sourceCol.previewIcons.slice(0, 4)
            : linkDocs
                .map(({ srcData }) => {
                  const domainKey = typeof srcData.domain === 'string' ? srcData.domain : '';
                  const cachedLogo = domainKey ? cachedLogosByDomain.get(domainKey) : undefined;
                  return (
                    (typeof srcData.iconUrl === 'string' ? srcData.iconUrl : null) ??
                    cachedLogo?.iconUrl ??
                    null
                  );
                })
                .filter((icon): icon is string => Boolean(icon))
                .slice(0, 4);

        tx.set(copiedColRef, {
          ownerId: auth.uid,
          ownerDisplayName: resolvedDisplayName,
          title: String(sourceCol.title ?? 'Saved Collection').slice(0, 100),
          description: String(sourceCol.description ?? '').slice(0, 500),
          slug: copiedSlug,
          visibility: 'private',
          featured: false,
          category: sourceCol.category ?? 'other',
          coverColor: sourceCol.coverColor ?? '#0E6B63',
          tags: Array.isArray(sourceCol.tags) ? sourceCol.tags.slice(0, 10) : [],
          linkCount: linkDocs.length,
          saveCount: 0,
          previewIcons: derivedPreviewIcons,
          createdAt: now,
          updatedAt: now,
        });
      }

      tx.set(saveRef, {
        userId: auth.uid,
        targetType: 'collection',
        targetId,
        targetOwnerId: String(sourceCol.ownerId ?? ''),
        copiedDocId: copiedColId,
        createdAt: now,
      });

      if (colSnap?.exists) {
        tx.update(colRef, {
          saveCount: FieldValue.increment(1),
        });
      }

      return { saved: true as const, copiedDocId: copiedColId };
    });

    invalidatePublicCatalogCache();
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AuthVerificationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Unable to save item.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    if (!hasAdminCredentials()) {
      const authHeader = request.headers.get('authorization') || '';
      if (!authHeader.startsWith('Bearer ') || !authHeader.slice('Bearer '.length).trim()) {
        return NextResponse.json(
          { error: 'Missing or invalid Authorization header.' },
          { status: 401 },
        );
      }
      return NextResponse.json(
        {
          error: 'Server Admin credentials unavailable; use client Firestore SDK fallback.',
          code: 'ADMIN_CREDENTIALS_MISSING',
        },
        { status: 503 },
      );
    }

    const auth = await verifyRequestAuth(request);
    const url = new URL(request.url);
    const targetType = url.searchParams.get('targetType');
    const targetId = (url.searchParams.get('targetId') || '').trim();

    if ((targetType !== 'link' && targetType !== 'collection') || !targetId) {
      return NextResponse.json({ error: 'Invalid target.' }, { status: 400 });
    }

    const db = getAdminDb();
    const saveRef = db.collection('saves').doc(`${auth.uid}_${targetType}_${targetId}`);
    const targetCollection = targetType === 'link' ? 'links' : 'collections';
    const targetRef = db.collection(targetCollection).doc(targetId);

    await db.runTransaction(async (tx) => {
      const [saveSnap, targetSnap] = await Promise.all([tx.get(saveRef), tx.get(targetRef)]);
      if (!saveSnap.exists) return;
      tx.delete(saveRef);
      if (targetSnap.exists) {
        const currentCount = Number(targetSnap.data()?.saveCount ?? 0);
        tx.update(targetRef, {
          saveCount: Math.max(0, currentCount - 1),
        });
      }
    });

    invalidatePublicCatalogCache();
    return NextResponse.json({ saved: false });
  } catch (err) {
    if (err instanceof AuthVerificationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Unable to unsave item.' }, { status: 500 });
  }
}
