import { NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import {
  AuthVerificationError,
  getAdminDb,
  hasAdminCredentials,
  verifyRequestAuth,
} from '@/lib/firebase/admin';
import { ingestLinkForUser } from '@/lib/server/ingest-link';
import { resolveSiteMetadataAndLogo } from '@/lib/server/logo-resolver';
import { consumeFetchRateLimit } from '@/lib/server/rate-limit';
import { SsrfBlockedError } from '@/lib/server/ssrf-fetch';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await verifyRequestAuth(request);
    const rate = await consumeFetchRateLimit(auth.uid);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Too many refresh requests. Try again in ${rate.retryAfterSeconds}s.`,
          retryAfterSeconds: rate.retryAfterSeconds,
        },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } },
      );
    }

    const { id } = await context.params;
    const linkId = id.trim();
    if (!linkId) {
      return NextResponse.json({ error: 'Missing link ID.' }, { status: 400 });
    }

    if (!hasAdminCredentials()) {
      const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
      const rawFallbackUrl = typeof body?.url === 'string' ? body.url : '';
      if (!rawFallbackUrl) {
        return NextResponse.json(
          { error: 'Server Admin credentials unavailable.', code: 'ADMIN_CREDENTIALS_MISSING' },
          { status: 503 },
        );
      }
      const resolved = await resolveSiteMetadataAndLogo({
        rawUrl: rawFallbackUrl,
        forceRefresh: true,
      });
      return NextResponse.json({
        metadataOnly: true,
        extracted: {
          title: resolved.title,
          description: resolved.description,
          iconUrl: resolved.iconUrl,
          ogImageUrl: resolved.ogImageUrl,
          domain: resolved.domain,
          pageFetchError: resolved.pageFetchError,
        },
      });
    }

    const db = getAdminDb();
    const ref = db.collection('links').doc(linkId);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Link not found.' }, { status: 404 });
    }

    const data = snap.data() ?? {};
    if (data.ownerId !== auth.uid) {
      return NextResponse.json({ error: 'You do not own this link.' }, { status: 403 });
    }

    const rawUrl = String(data.normalizedUrl || data.url || '');
    if (!rawUrl) {
      return NextResponse.json({ error: 'Link record has no valid URL.' }, { status: 400 });
    }

    await ref.update({
      status: 'pending',
      fetchError: null,
      updatedAt: Timestamp.now(),
    });

    const outcome = await ingestLinkForUser({
      uid: auth.uid,
      rawUrl,
      category: data.category,
      tags: data.tags,
      collectionIds: data.collectionIds,
      forceRefresh: true,
    });

    if (outcome.rateLimited) {
      return NextResponse.json(
        {
          error: `Too many refresh requests. Try again in ${outcome.rateLimited.retryAfterSeconds}s.`,
          retryAfterSeconds: outcome.rateLimited.retryAfterSeconds,
          link: outcome.link,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(outcome.rateLimited.retryAfterSeconds) },
        },
      );
    }

    if (outcome.ssrfBlocked) {
      return NextResponse.json({ error: outcome.ssrfBlocked, link: outcome.link }, { status: 400 });
    }

    return NextResponse.json({ link: outcome.link });
  } catch (err: unknown) {
    if (err instanceof AuthVerificationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof SsrfBlockedError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json({ error: 'Unable to refresh link metadata.' }, { status: 500 });
  }
}
