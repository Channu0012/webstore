import { NextResponse } from 'next/server';
import type { DocumentReference } from 'firebase-admin/firestore';
import {
  AuthVerificationError,
  getAdminAuth,
  getAdminDb,
  hasAdminCredentials,
  verifyRequestAuth,
} from '@/lib/firebase/admin';
import { consumeScopedRateLimit } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

async function deleteDocRefsInBatches(refs: DocumentReference[]) {
  const db = getAdminDb();
  for (let i = 0; i < refs.length; i += 400) {
    const batch = db.batch();
    for (const ref of refs.slice(i, i + 400)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await verifyRequestAuth(request, { checkRevoked: true });
    const rate = await consumeScopedRateLimit({
      key: auth.uid,
      bucket: 'account-delete',
      maxPerMinute: 5,
      maxPerDay: 20,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Too many account deletion attempts. Try again in ${rate.retryAfterSeconds}s.`,
          retryAfterSeconds: rate.retryAfterSeconds,
        },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } },
      );
    }
    if (!hasAdminCredentials()) {
      return NextResponse.json(
        {
          error: 'Server Admin credentials unavailable; use client deletion fallback.',
          code: 'ADMIN_CREDENTIALS_MISSING',
        },
        { status: 503 },
      );
    }

    const db = getAdminDb();

    const [linksSnap, colsSnap, slugsSnap, savesSnap, notesSnap] = await Promise.all([
      db.collection('links').where('ownerId', '==', auth.uid).get(),
      db.collection('collections').where('ownerId', '==', auth.uid).get(),
      db.collection('collectionSlugs').where('ownerId', '==', auth.uid).get(),
      db.collection('saves').where('userId', '==', auth.uid).get(),
      db.collection('users').doc(auth.uid).collection('linkNotes').get(),
    ]);

    const refsToDelete: DocumentReference[] = [
      ...notesSnap.docs.map((d) => d.ref),
      ...savesSnap.docs.map((d) => d.ref),
      ...slugsSnap.docs.map((d) => d.ref),
      ...colsSnap.docs.map((d) => d.ref),
      ...linksSnap.docs.map((d) => d.ref),
      db.collection('users').doc(auth.uid),
      db.collection('rateLimits').doc(auth.uid),
    ];

    await deleteDocRefsInBatches(refsToDelete);
    await getAdminAuth().deleteUser(auth.uid);

    return NextResponse.json({ deleted: true });
  } catch (err: unknown) {
    if (err instanceof AuthVerificationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Unable to delete account.' }, { status: 500 });
  }
}
