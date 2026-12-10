import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { Timestamp } from 'firebase-admin/firestore';
import { CURATED_LINKS } from '../src/lib/catalog';
import { getAdminDb, hasAdminCredentials } from '../src/lib/firebase/admin';
import {
  lookupStoredLogoForDomain,
  resolveLogoOnlyForDomain,
} from '../src/lib/server/logo-resolver';

function loadEnvLocalIfUnset(): void {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function parseNumericFlag(args: string[], prefix: string): number | null {
  const match = args.find((arg) => arg.startsWith(prefix));
  if (!match) return null;
  const parsed = Number(match.slice(prefix.length));
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null;
}

function writeManifestSorted(manifestPath: string, manifest: Record<string, string>): void {
  const sortedEntries = Object.entries(manifest)
    .filter(([, url]) => typeof url === 'string' && /^https:\/\//i.test(url))
    .sort(([a], [b]) => a.localeCompare(b));
  const output = `${JSON.stringify(Object.fromEntries(sortedEntries), null, 2)}\n`;
  fs.writeFileSync(manifestPath, output, 'utf8');
}

async function backfillCuratedManifest(options: {
  limit: number | null;
  concurrency: number;
  force: boolean;
}): Promise<void> {
  const manifestPath = path.resolve(process.cwd(), 'src/lib/catalog/logo-manifest.json');
  const existingManifest: Record<string, string> = fs.existsSync(manifestPath)
    ? (JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, string>)
    : {};

  // Deduplicate curated domains, highest popularity first so top storefront cards are prioritized
  const byDomain = new Map<
    string,
    { domain: string; url: string; title: string; saveCount: number }
  >();
  for (const link of CURATED_LINKS) {
    const prev = byDomain.get(link.domain);
    if (!prev || link.saveCount > prev.saveCount) {
      byDomain.set(link.domain, {
        domain: link.domain,
        url: link.normalizedUrl || link.url,
        title: link.title,
        saveCount: link.saveCount,
      });
    }
  }

  let targets = Array.from(byDomain.values())
    .sort((a, b) => b.saveCount - a.saveCount)
    .filter((item) => options.force || !existingManifest[item.domain]);

  if (options.limit !== null) {
    targets = targets.slice(0, options.limit);
  }

  console.log(
    `Curated manifest backfill: ${targets.length} domain(s) queued (already cached: ${Object.keys(existingManifest).length}).`,
  );

  if (targets.length === 0) return;

  try {
    await dns.promises.lookup('github.com');
  } catch {
    throw new Error('Network/DNS unavailable for outbound logo resolution.');
  }

  let cursor = 0;
  let resolvedCount = 0;
  let missingCount = 0;

  async function worker() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      const target = targets[idx];
      if (!target) return;

      try {
        const res = await resolveLogoOnlyForDomain({
          url: target.url,
          domain: target.domain,
          forceRefresh: options.force,
        });
        if (res.iconUrl && /^https:\/\//i.test(res.iconUrl)) {
          existingManifest[target.domain] = res.iconUrl;
          resolvedCount += 1;
        } else {
          missingCount += 1;
        }
      } catch {
        missingCount += 1;
      }

      if ((resolvedCount + missingCount) % 25 === 0) {
        writeManifestSorted(manifestPath, existingManifest);
        console.log(
          `Progress: ${resolvedCount + missingCount}/${targets.length} processed (${resolvedCount} resolved, ${missingCount} avatar-only).`,
        );
      }
    }
  }

  const workers = Array.from({ length: Math.min(options.concurrency, targets.length) }, () =>
    worker(),
  );
  await Promise.all(workers);

  writeManifestSorted(manifestPath, existingManifest);
  console.log(
    `Curated manifest backfill complete: ${resolvedCount} resolved, ${missingCount} using letter avatar.`,
  );
}

async function backfillFirestoreLinksAndCollections(options: {
  limit: number | null;
}): Promise<void> {
  if (!hasAdminCredentials()) {
    console.log(
      'Skipping Firestore collection backfill: FIREBASE_SERVICE_ACCOUNT_KEY / emulator env vars are not configured.',
    );
    return;
  }

  const db = getAdminDb();
  const snap = await db.collection('links').where('iconUrl', '==', null).get();
  const docs = options.limit !== null ? snap.docs.slice(0, options.limit) : snap.docs;
  console.log(`Firestore link backfill: ${docs.length} document(s) without iconUrl.`);

  let updatedLinks = 0;
  for (const docSnap of docs) {
    const data = docSnap.data() ?? {};
    const url =
      typeof data.normalizedUrl === 'string' ? data.normalizedUrl : String(data.url ?? '');
    const domain = typeof data.domain === 'string' ? data.domain : '';
    if (!url || !domain) continue;

    try {
      const resolved = await resolveLogoOnlyForDomain({ url, domain });
      if (resolved.iconUrl) {
        await docSnap.ref.update({
          iconUrl: resolved.iconUrl,
          iconStoragePath: resolved.iconStoragePath,
          updatedAt: Timestamp.now(),
        });
        updatedLinks += 1;
      }
    } catch {
      // Leave link safely with letter avatar fallback if upstream fails
    }
  }

  const colSnap = await db.collection('collections').get();
  let updatedCols = 0;
  for (const colDoc of colSnap.docs) {
    const colData = colDoc.data() ?? {};
    const existingIcons = Array.isArray(colData.previewIcons) ? colData.previewIcons : [];
    if (existingIcons.length >= 4) continue;

    const memberSnap = await db
      .collection('links')
      .where('collectionIds', 'array-contains', colDoc.id)
      .limit(12)
      .get();

    const previewIcons: string[] = [];
    for (const member of memberSnap.docs) {
      const mData = member.data() ?? {};
      let icon = typeof mData.iconUrl === 'string' && mData.iconUrl ? mData.iconUrl : null;
      if (!icon && typeof mData.domain === 'string' && mData.domain) {
        const cached = await lookupStoredLogoForDomain(mData.domain);
        icon = cached.iconUrl;
      }
      if (icon && !previewIcons.includes(icon)) {
        previewIcons.push(icon);
      }
      if (previewIcons.length >= 4) break;
    }

    if (previewIcons.length > existingIcons.length) {
      await colDoc.ref.update({
        previewIcons,
        updatedAt: Timestamp.now(),
      });
      updatedCols += 1;
    }
  }

  console.log(
    `Firestore backfill complete: ${updatedLinks} links updated, ${updatedCols} collection mosaics updated.`,
  );
}

async function main(): Promise<void> {
  loadEnvLocalIfUnset();
  const args = process.argv.slice(2);
  const curatedOnly = args.includes('--curated-only');
  const firestoreOnly = args.includes('--firestore-only');
  const force = args.includes('--force');
  const limit = parseNumericFlag(args, '--limit=');
  const rawConcurrency = parseNumericFlag(args, '--concurrency=') ?? 8;
  const concurrency = Math.max(1, Math.min(16, rawConcurrency));

  if (!firestoreOnly) {
    await backfillCuratedManifest({ limit, concurrency, force });
  }
  if (!curatedOnly) {
    await backfillFirestoreLinksAndCollections({ limit });
  }
}

main().catch((err: unknown) => {
  console.error('Logo backfill failed:', err);
  process.exit(1);
});
