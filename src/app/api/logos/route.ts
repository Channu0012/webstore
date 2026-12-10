import { NextResponse } from 'next/server';
import { isCuratedCatalogDomain } from '@/lib/catalog';
import { AuthVerificationError, verifyRequestAuth } from '@/lib/firebase/admin';
import { readCachedLogoBinary, resolveLogoOnlyForDomain } from '@/lib/server/logo-resolver';
import { validateIconPayload } from '@/lib/server/metadata-extract';
import { consumeScopedRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { ssrfSafeFetch, SsrfBlockedError, validatePublicUrl } from '@/lib/server/ssrf-fetch';
import { normalizeUrl } from '@/lib/url/normalize';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawDomain = (searchParams.get('domain') || '').trim().toLowerCase();
  const rawUrl = (searchParams.get('url') || '').trim();

  if (!rawDomain && !rawUrl) {
    return NextResponse.json({ error: 'Missing domain or url.' }, { status: 400 });
  }

  try {
    const ip = getClientIp(request);
    const ipLimit = await consumeScopedRateLimit({
      key: ip,
      bucket: 'logos_ip',
      maxPerMinute: 120,
      maxPerDay: 2400,
      memoryOnly: true,
    });
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many logo requests.' },
        { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSeconds) } },
      );
    }

    const normalized = rawUrl
      ? normalizeUrl(rawUrl)
      : normalizeUrl(`https://${rawDomain.replace(/^https?:\/\//i, '')}`);
    validatePublicUrl(normalized.normalizedUrl);

    // Reuse saved cached logo binary immediately without external fetches
    const cachedBin = readCachedLogoBinary(normalized.domain);
    if (cachedBin) {
      return new NextResponse(new Uint8Array(cachedBin.buffer), {
        status: 200,
        headers: {
          'Content-Type': cachedBin.contentType,
          'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    // Unauthenticated callers can only trigger live resolution for curated Web Store catalog domains.
    // Arbitrary ?url= / unknown domains require an authenticated user session to prevent SSRF/proxy abuse.
    const isCurated = !rawUrl && isCuratedCatalogDomain(normalized.domain);
    if (!isCurated) {
      const auth = await verifyRequestAuth(request);
      const userLimit = await consumeScopedRateLimit({
        key: auth.uid,
        bucket: 'logos_user',
        maxPerMinute: 30,
        maxPerDay: 300,
      });
      if (!userLimit.allowed) {
        return NextResponse.json(
          { error: 'Too many logo resolution requests.' },
          { status: 429, headers: { 'Retry-After': String(userLimit.retryAfterSeconds) } },
        );
      }
    }

    const resolved = await resolveLogoOnlyForDomain({
      url: normalized.normalizedUrl,
      domain: normalized.domain,
    });

    if (!resolved.iconUrl) {
      return new NextResponse(null, { status: 404 });
    }

    const afterResolveBin = readCachedLogoBinary(normalized.domain);
    if (afterResolveBin) {
      return new NextResponse(new Uint8Array(afterResolveBin.buffer), {
        status: 200,
        headers: {
          'Content-Type': afterResolveBin.contentType,
          'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    const fetched = await ssrfSafeFetch(resolved.iconUrl, {
      maxBytes: 512 * 1024,
      timeoutMs: 5000,
      maxRedirects: 4,
      requireStatus200: true,
      accept: 'image/*;q=0.9',
    });

    const validated = validateIconPayload(fetched.body, fetched.contentType, resolved.iconUrl);
    if (!validated) {
      return new NextResponse(null, { status: 404 });
    }

    return new NextResponse(new Uint8Array(validated.buffer), {
      status: 200,
      headers: {
        'Content-Type': validated.contentType,
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err: unknown) {
    if (err instanceof AuthVerificationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof SsrfBlockedError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return new NextResponse(null, { status: 404 });
  }
}
