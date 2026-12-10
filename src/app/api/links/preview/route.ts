import { NextResponse } from 'next/server';
import { AuthVerificationError, verifyRequestAuth } from '@/lib/firebase/admin';
import { resolveSiteMetadataAndLogo } from '@/lib/server/logo-resolver';
import { consumeScopedRateLimit } from '@/lib/server/rate-limit';
import { SsrfBlockedError } from '@/lib/server/ssrf-fetch';
import { pickFallbackColor } from '@/types/shelfmark';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await verifyRequestAuth(request);
    const rate = await consumeScopedRateLimit({
      key: auth.uid,
      bucket: 'preview',
      maxPerMinute: 45,
      maxPerDay: 500,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many preview requests. Try again in ${rate.retryAfterSeconds}s.` },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } },
      );
    }

    const { searchParams } = new URL(request.url);
    const rawUrl = searchParams.get('url')?.trim() ?? '';
    if (!rawUrl) {
      return NextResponse.json(
        { error: 'A valid http:// or https:// URL is required.' },
        { status: 400 },
      );
    }

    const resolved = await resolveSiteMetadataAndLogo({ rawUrl });
    return NextResponse.json({
      url: resolved.normalizedUrl,
      domain: resolved.domain,
      title: resolved.title,
      description: resolved.description,
      iconUrl: resolved.iconUrl,
      ogImageUrl: resolved.ogImageUrl,
      fallbackColor: pickFallbackColor(resolved.domain),
      reusedFromCache: resolved.reusedFromCache,
      pageFetchError: resolved.pageFetchError,
    });
  } catch (err: unknown) {
    if (err instanceof AuthVerificationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof SsrfBlockedError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : 'Unable to preview URL.';
    const isInputErr =
      message.includes('URL') || message.includes('http://') || message.includes('credentials');
    return NextResponse.json({ error: message }, { status: isInputErr ? 400 : 500 });
  }
}
