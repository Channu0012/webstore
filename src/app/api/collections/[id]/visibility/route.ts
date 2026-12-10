import { NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { invalidatePublicCatalogCache } from '@/lib/data/public-catalog';
import {
  AuthVerificationError,
  getAdminDb,
  hasAdminCredentials,
  verifyRequestAuth,
} from '@/lib/firebase/admin';
import { consumeScopedRateLimit } from '@/lib/server/rate-limit';
import { slugify } from '@/lib/utils';

export const dynamic = 'force-dynamic';

interface VisibilityBody {
  visibility?: unknown;
  slug?: unknown;
  syncLinks?: unknown;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await verifyRequestAuth(request);
    const rate = await consumeScopedRateLimit({
      key: auth.uid,
      bucket: 'col-visibility',
      maxPerMinute: 25,
      maxPerDay: 300,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Too many visibility changes. Try again in ${rate.retryAfterSeconds}s.`,
          retryAfterSeconds: rate.retryAfterSeconds,
        },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } },
      );
    }

    const { id } = await context.params;
    const colId = id.trim();
    if (!colId) {
      return NextResponse.json({ error: 'Missing collection ID.' }, { status: 400 });
    }

    const body = (await request.json().catch(() => null)) as VisibilityBody | null;
    const visibility = body?.visibility;
    if (visibility !== 'public' && visibility !== 'private') {
      return NextResponse.json(
        { error: 'Visibility must be "public" or "private".' },
        { status: 400 },
      );
    }

    const explicitSlug =
      typeof body?.slug === 'string' && body.slug.trim() ? body.slug.trim() : null;
    if (explicitSlug && !/^[a-z0-9-]{3,80}$/.test(explicitSlug)) {
      return NextResponse.json(
        { error: 'Slug must be 3 to 80 lowercase letters, numbers, or hyphens.' },
        { status: 400 },
      );
    }

    const syncLinks = body?.syncLinks !== false;

    if (!hasAdminCredentials()) {
      return NextResponse.json(
        {
          error: 'Server Admin credentials unavailable; use client Firestore SDK fallback.',
          code: 'ADMIN_CREDENTIALS_MISSING',
        },
        { status: 503 },
      );
    }

    const db = getAdminDb();
    const colRef = db.collection('collections').doc(colId);

    const txResult = await db.runTransaction(async (tx) => {
      const colSnap = await tx.get(colRef);
      if (!colSnap.exists) {
        return { status: 404 as const, error: 'Collection not found.' };
      }

      const colData = colSnap.data() ?? {};
      if (colData.ownerId !== auth.uid) {
        return { status: 403 as const, error: 'You do not own this collection.' };
      }

      const now = Timestamp.now();
      const oldSlug = typeof colData.slug === 'string' ? colData.slug : '';

      if (visibility === 'private') {
        if (oldSlug) {
          const oldSlugRef = db.collection('collectionSlugs').doc(oldSlug);
          const oldSlugSnap = await tx.get(oldSlugRef);
          if (oldSlugSnap.exists && oldSlugSnap.data()?.collectionId === colId) {
            tx.delete(oldSlugRef);
          }
        }
        tx.update(colRef, {
          visibility: 'private',
          updatedAt: now,
        });
        return { status: 200 as const, slug: oldSlug, visibility: 'private' as const };
      }

      let candidateSlug = explicitSlug || slugify(oldSlug || String(colData.title || 'collection'));
      const candidateRef = db.collection('collectionSlugs').doc(candidateSlug);
      const candidateSnap = await tx.get(candidateRef);

      if (candidateSnap.exists && candidateSnap.data()?.collectionId !== colId) {
        if (explicitSlug) {
          return {
            status: 409 as const,
            error: `Slug "${explicitSlug}" is already in use. Choose another slug.`,
          };
        }
        candidateSlug = `${candidateSlug.slice(0, 62)}-${colId.slice(0, 6).toLowerCase()}`;
        const fallbackRef = db.collection('collectionSlugs').doc(candidateSlug);
        const fallbackSnap = await tx.get(fallbackRef);
        if (fallbackSnap.exists && fallbackSnap.data()?.collectionId !== colId) {
          candidateSlug = `${candidateSlug.slice(0, 54)}-${Date.now().toString(36)}`;
        }
      }

      if (oldSlug && oldSlug !== candidateSlug) {
        const oldSlugRef = db.collection('collectionSlugs').doc(oldSlug);
        const oldSlugSnap = await tx.get(oldSlugRef);
        if (oldSlugSnap.exists && oldSlugSnap.data()?.collectionId === colId) {
          tx.delete(oldSlugRef);
        }
      }

      tx.set(db.collection('collectionSlugs').doc(candidateSlug), {
        collectionId: colId,
        ownerId: auth.uid,
        updatedAt: now,
      });

      tx.update(colRef, {
        visibility: 'public',
        slug: candidateSlug,
        updatedAt: now,
      });

      return { status: 200 as const, slug: candidateSlug, visibility: 'public' as const };
    });

    if (txResult.status !== 200) {
      return NextResponse.json({ error: txResult.error }, { status: txResult.status });
    }

    // Sync member links visibility + refresh collection linkCount/previewIcons cleanly
    const memberLinksSnap = await db
      .collection('links')
      .where('collectionIds', 'array-contains', colId)
      .where('ownerId', '==', auth.uid)
      .limit(500)
      .get();

    const now = Timestamp.now();
    const previewIcons: string[] = [];
    for (const docSnap of memberLinksSnap.docs) {
      const linkData = docSnap.data() ?? {};
      const iconUrl =
        typeof linkData.iconUrl === 'string' && linkData.iconUrl ? linkData.iconUrl : null;
      const domain = typeof linkData.domain === 'string' && linkData.domain ? linkData.domain : '';
      const resolvedIcon =
        iconUrl || (domain ? `/api/logos?domain=${encodeURIComponent(domain)}` : null);
      if (resolvedIcon && !previewIcons.includes(resolvedIcon) && previewIcons.length < 4) {
        previewIcons.push(resolvedIcon);
      }
    }

    let otherPublicCollectionIds = new Set<string>();
    if (visibility === 'private' && syncLinks) {
      const ownerColsSnap = await db
        .collection('collections')
        .where('ownerId', '==', auth.uid)
        .limit(100)
        .get();
      otherPublicCollectionIds = new Set(
        ownerColsSnap.docs
          .filter((d) => d.id !== colId && d.data()?.visibility === 'public')
          .map((d) => d.id),
      );
    }

    const docsToUpdate = syncLinks
      ? memberLinksSnap.docs.filter((docSnap) => {
          const d = docSnap.data();
          if (visibility === 'public') {
            return d.visibility !== 'public';
          }
          const cols = Array.isArray(d.collectionIds) ? (d.collectionIds as string[]) : [];
          const stillInAnotherPublicCol = cols.some((c) => otherPublicCollectionIds.has(c));
          return !stillInAnotherPublicCol && d.visibility !== 'private';
        })
      : [];

    for (let i = 0; i < docsToUpdate.length; i += 400) {
      const batch = db.batch();
      for (const docSnap of docsToUpdate.slice(i, i + 400)) {
        batch.update(docSnap.ref, {
          visibility,
          updatedAt: now,
        });
      }
      await batch.commit();
    }

    await colRef.update({
      linkCount: memberLinksSnap.size,
      previewIcons,
      updatedAt: now,
    });

    invalidatePublicCatalogCache();

    return NextResponse.json({
      visibility: txResult.visibility,
      slug: txResult.slug,
      syncedLinkCount: docsToUpdate.length,
      linkCount: memberLinksSnap.size,
    });
  } catch (err: unknown) {
    if (err instanceof AuthVerificationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Unable to update collection visibility.' }, { status: 500 });
  }
}
