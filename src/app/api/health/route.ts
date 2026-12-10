import { NextResponse } from 'next/server';
import { getAdminDb, getAdminHealthStatus, hasAdminCredentials } from '@/lib/firebase/admin';
import { restRunPublicQuery } from '@/lib/firebase/public-rest';
import { consumeScopedRateLimit, getClientIp } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const rate = await consumeScopedRateLimit({
    key: getClientIp(request),
    bucket: 'health',
    maxPerMinute: 60,
    maxPerDay: 2000,
    memoryOnly: true,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many health checks. Try again shortly.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } },
    );
  }

  const url = new URL(request.url);
  const deepCheck = url.searchParams.get('deep') === '1';
  const status = getAdminHealthStatus();

  if (!deepCheck) {
    return NextResponse.json({
      ok: true,
      service: 'shelfmark',
      ...status,
      timestamp: new Date().toISOString(),
    });
  }

  try {
    if (hasAdminCredentials()) {
      await getAdminDb()
        .collection('collections')
        .where('visibility', '==', 'public')
        .limit(1)
        .get();
    } else {
      await restRunPublicQuery({
        collectionId: 'collections',
        where: [{ field: 'visibility', op: 'EQUAL', value: 'public' }],
        limit: 1,
      });
    }
    return NextResponse.json({
      ok: true,
      service: 'shelfmark',
      firestoreReachable: true,
      firestoreStatus: 'ok',
      ...status,
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const isPermDenied =
      err instanceof Error &&
      (err.name === 'PermissionDeniedError' ||
        err.message.toLowerCase().includes('permission_denied') ||
        err.message.toLowerCase().includes('insufficient permissions'));
    return NextResponse.json(
      {
        ok: false,
        service: 'shelfmark',
        firestoreReachable: false,
        firestoreStatus: isPermDenied ? 'permission-denied' : 'error',
        error: err instanceof Error ? err.message : 'Firestore connectivity check failed.',
        ...status,
        timestamp: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
