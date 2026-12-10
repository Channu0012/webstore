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

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request) {
  try {
    const auth = await verifyRequestAuth(request);
    const rate = await consumeScopedRateLimit({
      key: auth.uid,
      bucket: 'profile',
      maxPerMinute: 20,
      maxPerDay: 200,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Too many profile updates. Try again in ${rate.retryAfterSeconds}s.`,
          retryAfterSeconds: rate.retryAfterSeconds,
        },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } },
      );
    }
    const body = (await request.json().catch(() => null)) as { displayName?: unknown } | null;
    const displayName = typeof body?.displayName === 'string' ? body.displayName.trim() : '';

    if (displayName.length < 1 || displayName.length > 80) {
      return NextResponse.json(
        { error: 'Display name must be between 1 and 80 characters.' },
        { status: 400 },
      );
    }

    if (!hasAdminCredentials()) {
      return NextResponse.json({
        ok: true,
        updatedCollections: 0,
        clientSyncRecommended: true,
      });
    }

    const db = getAdminDb();
    const colsSnap = await db
      .collection('collections')
      .where('ownerId', '==', auth.uid)
      .limit(200)
      .get();

    const now = Timestamp.now();
    for (let i = 0; i < colsSnap.docs.length; i += 400) {
      const batch = db.batch();
      for (const colDoc of colsSnap.docs.slice(i, i + 400)) {
        batch.update(colDoc.ref, {
          ownerDisplayName: displayName,
          updatedAt: now,
        });
      }
      await batch.commit();
    }

    invalidatePublicCatalogCache();

    return NextResponse.json({ ok: true, updatedCollections: colsSnap.size });
  } catch (err: unknown) {
    if (err instanceof AuthVerificationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Unable to sync profile display name.' }, { status: 500 });
  }
}
