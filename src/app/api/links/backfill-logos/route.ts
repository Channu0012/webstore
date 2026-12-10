import { NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import {
  AuthVerificationError,
  getAdminDb,
  hasAdminCredentials,
  verifyRequestAuth,
} from '@/lib/firebase/admin';
import { resolveLogoOnlyForDomain } from '@/lib/server/logo-resolver';
import { consumeScopedRateLimit } from '@/lib/server/rate-limit';
import { normalizeUrl } from '@/lib/url/normalize';

export const dynamic = 'force-dynamic';

interface BackfillItem {
  id: string;
  url: string;
  domain?: string;
}

async function runWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const idx = cursor;
      cursor += 1;
      const item = items[idx];
      if (!item) return;
      await worker(item);
    }
  });
  await Promise.all(workers);
}

export async function POST(request: Request) {
  try {
    const auth = await verifyRequestAuth(request);
    const rate = await consumeScopedRateLimit({
      key: auth.uid,
      bucket: 'backfill',
      maxPerMinute: 12,
      maxPerDay: 120,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many backfill requests. Try again in ${rate.retryAfterSeconds}s.` },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } },
      );
    }

    const body = (await request.json().catch(() => null)) as {
      links?: unknown;
    } | null;

    const rawItems = Array.isArray(body?.links) ? body.links : [];
    const clientItems: BackfillItem[] = [];
    for (const entry of rawItems.slice(0, 25)) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const id = typeof obj.id === 'string' ? obj.id.trim() : '';
      const url = typeof obj.url === 'string' ? obj.url.trim() : '';
      const domain = typeof obj.domain === 'string' ? obj.domain.trim() : undefined;
      if (id && url) {
        clientItems.push({ id, url, domain });
      }
    }

    if (hasAdminCredentials()) {
      const db = getAdminDb();
      const targetDocs: Array<{ id: string; url: string; domain: string }> = [];

      if (clientItems.length > 0) {
        for (const item of clientItems) {
          try {
            const norm = normalizeUrl(item.url);
            targetDocs.push({
              id: item.id,
              url: norm.normalizedUrl,
              domain: item.domain || norm.domain,
            });
          } catch {
            // Skip invalid URLs
          }
        }
      } else {
        const snap = await db.collection('links').where('ownerId', '==', auth.uid).limit(60).get();

        for (const docSnap of snap.docs) {
          const d = docSnap.data() ?? {};
          if (d.iconUrl) continue;
          const url = String(d.normalizedUrl || d.url || '');
          const domain = String(d.domain || '');
          if (url && domain) {
            targetDocs.push({ id: docSnap.id, url, domain });
            if (targetDocs.length >= 25) break;
          }
        }
      }

      const logos: Record<string, string> = {};
      await runWithConcurrency(targetDocs, 4, async (item) => {
        try {
          const resolved = await resolveLogoOnlyForDomain({
            url: item.url,
            domain: item.domain,
          });
          if (resolved.iconUrl) {
            logos[item.id] = resolved.iconUrl;
            const docRef = db.collection('links').doc(item.id);
            const snap = await docRef.get();
            if (snap.exists && snap.data()?.ownerId === auth.uid && !snap.data()?.iconUrl) {
              await docRef.update({
                iconUrl: resolved.iconUrl,
                iconStoragePath: resolved.iconStoragePath,
                updatedAt: Timestamp.now(),
              });
            }
          }
        } catch {
          // Continue cleanly on individual host failures
        }
      });

      return NextResponse.json({
        updatedCount: Object.keys(logos).length,
        logos,
      });
    }

    // Web-key mode: resolve on server & return map so client UI displays & caches immediately
    const logos: Record<string, string> = {};
    await runWithConcurrency(clientItems, 4, async (item) => {
      try {
        const norm = normalizeUrl(item.url);
        const resolved = await resolveLogoOnlyForDomain({
          url: norm.normalizedUrl,
          domain: item.domain || norm.domain,
        });
        if (resolved.iconUrl) {
          logos[item.id] = resolved.iconUrl;
        }
      } catch {
        // Ignore individual site resolution failure
      }
    });

    return NextResponse.json({
      updatedCount: Object.keys(logos).length,
      logos,
    });
  } catch (err: unknown) {
    if (err instanceof AuthVerificationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Unable to backfill site logos.' }, { status: 500 });
  }
}
