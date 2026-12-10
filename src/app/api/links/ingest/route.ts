import { NextResponse } from 'next/server';
import {
  AuthVerificationError,
  hasAdminCredentials,
  verifyRequestAuth,
} from '@/lib/firebase/admin';
import { ingestLinkForUser } from '@/lib/server/ingest-link';
import { resolveSiteMetadataAndLogo } from '@/lib/server/logo-resolver';
import { consumeFetchRateLimit } from '@/lib/server/rate-limit';
import { SsrfBlockedError } from '@/lib/server/ssrf-fetch';

export const dynamic = 'force-dynamic';

interface IngestBody {
  url?: unknown;
  category?: unknown;
  visibility?: unknown;
  tags?: unknown;
  collectionIds?: unknown;
  customTitle?: unknown;
  customDescription?: unknown;
  forceRefresh?: unknown;
}

export async function POST(request: Request) {
  try {
    const auth = await verifyRequestAuth(request);
    const body = (await request.json().catch(() => null)) as IngestBody | null;
    const rawUrl = typeof body?.url === 'string' ? body.url : '';
    if (!rawUrl.trim()) {
      return NextResponse.json(
        { error: 'A valid http:// or https:// URL is required.' },
        { status: 400 },
      );
    }

    if (!hasAdminCredentials()) {
      const rate = await consumeFetchRateLimit(auth.uid);
      if (!rate.allowed) {
        return NextResponse.json(
          {
            error: `Too many fetch requests. Try again in ${rate.retryAfterSeconds}s.`,
            retryAfterSeconds: rate.retryAfterSeconds,
          },
          { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } },
        );
      }
      const resolved = await resolveSiteMetadataAndLogo({
        rawUrl,
        forceRefresh: body?.forceRefresh === true,
      });

      return NextResponse.json({
        metadataOnly: true,
        extracted: {
          title: resolved.title,
          description: resolved.description,
          iconUrl: resolved.iconUrl,
          ogImageUrl: resolved.ogImageUrl,
          domain: resolved.domain,
          normalizedUrl: resolved.normalizedUrl,
          pageFetchError: resolved.pageFetchError,
        },
        duplicate: false,
      });
    }

    const outcome = await ingestLinkForUser({
      uid: auth.uid,
      rawUrl,
      category: body?.category,
      visibility: body?.visibility,
      tags: body?.tags,
      collectionIds: body?.collectionIds,
      customTitle: body?.customTitle,
      customDescription: body?.customDescription,
      forceRefresh: body?.forceRefresh === true,
    });

    if (outcome.rateLimited) {
      return NextResponse.json(
        {
          error: `Too many fetch requests. Try again in ${outcome.rateLimited.retryAfterSeconds}s.`,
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

    return NextResponse.json({
      link: outcome.link,
      duplicate: outcome.duplicate,
    });
  } catch (err: unknown) {
    if (err instanceof AuthVerificationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof SsrfBlockedError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : 'Unable to ingest link.';
    const isInputErr =
      message.includes('URL') || message.includes('http://') || message.includes('credentials');
    return NextResponse.json({ error: message }, { status: isInputErr ? 400 : 500 });
  }
}
