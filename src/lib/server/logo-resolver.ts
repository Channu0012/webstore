import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Timestamp } from 'firebase-admin/firestore';
import {
  buildStorageDownloadUrl,
  getAdminDb,
  getAdminStorage,
  getResolvedStorageBucket,
  hasAdminCredentials,
} from '@/lib/firebase/admin';
import {
  buildFallbackIconUrls,
  extractHtmlMetadata,
  validateIconPayload,
} from '@/lib/server/metadata-extract';
import { ssrfSafeFetch, SsrfBlockedError, validatePublicUrl } from '@/lib/server/ssrf-fetch';
import { normalizeUrl, sha256Hex } from '@/lib/url/normalize';

export interface ResolvedSiteMetadata {
  originalUrl: string;
  normalizedUrl: string;
  urlHash: string;
  domain: string;
  title: string;
  description: string;
  ogImageUrl: string | null;
  iconUrl: string | null;
  iconStoragePath: string | null;
  reusedFromCache: boolean;
  pageFetchError: string | null;
}

interface DiskLogoCacheRecord {
  domain: string;
  iconUrl: string | null;
  iconStoragePath: string | null;
  sourceUrl: string | null;
  localFileName: string | null;
  contentType: string | null;
  hasLogo: boolean;
  updatedAt: number;
}

const CACHE_DIR = path.join(process.cwd(), '.cache', 'site-logos');
const POSITIVE_CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const NEGATIVE_CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
const MAX_MEMORY_CACHE_ENTRIES = 2000;
const memoryLogoCache = new Map<string, DiskLogoCacheRecord>();

function setBoundedMemoryLogoCache(key: string, record: DiskLogoCacheRecord): void {
  if (memoryLogoCache.has(key)) {
    memoryLogoCache.delete(key);
  } else if (memoryLogoCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
    const oldestKey = memoryLogoCache.keys().next().value;
    if (oldestKey !== undefined) {
      memoryLogoCache.delete(oldestKey);
    }
  }
  memoryLogoCache.set(key, record);
}

function cacheKeyForDomain(domain: string): string {
  return domain
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, '_');
}

function readDiskLogoCache(domain: string): DiskLogoCacheRecord | null {
  const key = cacheKeyForDomain(domain);
  const mem = memoryLogoCache.get(key);
  if (mem) {
    const ttl = mem.hasLogo ? POSITIVE_CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS;
    if (Date.now() - mem.updatedAt < ttl) {
      return mem;
    }
    memoryLogoCache.delete(key);
  }

  try {
    const filePath = path.join(CACHE_DIR, `${key}.json`);
    if (!fs.existsSync(filePath)) return null;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<DiskLogoCacheRecord>;
    if (typeof raw.updatedAt !== 'number') return null;
    const hasLogo = Boolean(raw.hasLogo && typeof raw.iconUrl === 'string' && raw.iconUrl);
    const ttl = hasLogo ? POSITIVE_CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS;
    if (Date.now() - raw.updatedAt >= ttl) return null;

    const record: DiskLogoCacheRecord = {
      domain: key,
      iconUrl: typeof raw.iconUrl === 'string' ? raw.iconUrl : null,
      iconStoragePath: typeof raw.iconStoragePath === 'string' ? raw.iconStoragePath : null,
      sourceUrl: typeof raw.sourceUrl === 'string' ? raw.sourceUrl : null,
      localFileName: typeof raw.localFileName === 'string' ? raw.localFileName : null,
      contentType: typeof raw.contentType === 'string' ? raw.contentType : null,
      hasLogo,
      updatedAt: raw.updatedAt,
    };
    setBoundedMemoryLogoCache(key, record);
    return record;
  } catch {
    return null;
  }
}

function writeDiskLogoCache(record: DiskLogoCacheRecord): void {
  const key = cacheKeyForDomain(record.domain);
  setBoundedMemoryLogoCache(key, record);
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(path.join(CACHE_DIR, `${key}.json`), JSON.stringify(record), 'utf8');
  } catch {
    // Ignore read-only serverless filesystem errors gracefully
  }
}

async function uploadValidatedIconToStorage(
  objectPath: string,
  buffer: Buffer,
  contentType: string,
): Promise<string> {
  const bucket = getAdminStorage().bucket(getResolvedStorageBucket());
  const file = bucket.file(objectPath);

  try {
    const [exists] = await file.exists();
    if (exists) {
      const [meta] = await file.getMetadata();
      const existingToken =
        meta?.metadata && typeof meta.metadata.firebaseStorageDownloadTokens === 'string'
          ? meta.metadata.firebaseStorageDownloadTokens.split(',')[0]?.trim()
          : undefined;
      if (existingToken) {
        return buildStorageDownloadUrl(objectPath, existingToken);
      }
    }
  } catch {
    // Upload fresh copy if metadata probe fails
  }

  const downloadToken = crypto.randomUUID();
  await file.save(buffer, {
    resumable: false,
    contentType,
    metadata: {
      cacheControl: 'public, max-age=31536000, immutable',
      metadata: {
        firebaseStorageDownloadTokens: downloadToken,
      },
    },
  });

  return buildStorageDownloadUrl(objectPath, downloadToken);
}

async function lookupFirestoreLogoCache(domain: string): Promise<{
  iconUrl: string | null;
  iconStoragePath: string | null;
  hit: boolean;
}> {
  if (!hasAdminCredentials()) {
    return { iconUrl: null, iconStoragePath: null, hit: false };
  }

  try {
    const db = getAdminDb();
    const logoSnap = await db.collection('siteLogos').doc(cacheKeyForDomain(domain)).get();
    if (logoSnap.exists) {
      const d = logoSnap.data() ?? {};
      const iconUrl = typeof d.iconUrl === 'string' && d.iconUrl ? d.iconUrl : null;
      const iconStoragePath = typeof d.iconStoragePath === 'string' ? d.iconStoragePath : null;
      const updatedMs = typeof d.updatedAtMs === 'number' ? d.updatedAtMs : 0;
      const ttl = iconUrl ? POSITIVE_CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS;
      if (Date.now() - updatedMs < ttl) {
        return { iconUrl, iconStoragePath, hit: true };
      }
    }

    // Reuse already-saved link icon from the same domain cleanly without re-fetching
    const existingSnap = await db
      .collection('links')
      .where('domain', '==', domain)
      .where('status', '==', 'ready')
      .limit(8)
      .get();

    for (const docSnap of existingSnap.docs) {
      const data = docSnap.data();
      if (typeof data.iconUrl === 'string' && data.iconUrl.startsWith('http')) {
        const iconStoragePath =
          typeof data.iconStoragePath === 'string' ? data.iconStoragePath : null;
        return { iconUrl: data.iconUrl, iconStoragePath, hit: true };
      }
    }
  } catch {
    // Non-fatal fallback to network discovery
  }

  return { iconUrl: null, iconStoragePath: null, hit: false };
}

async function persistFirestoreLogoCache(
  domain: string,
  iconUrl: string | null,
  iconStoragePath: string | null,
  sourceUrl: string | null,
): Promise<void> {
  if (!hasAdminCredentials()) return;
  try {
    const db = getAdminDb();
    await db
      .collection('siteLogos')
      .doc(cacheKeyForDomain(domain))
      .set(
        {
          domain: cacheKeyForDomain(domain),
          iconUrl,
          iconStoragePath,
          sourceUrl,
          hasLogo: Boolean(iconUrl),
          updatedAtMs: Date.now(),
          updatedAt: Timestamp.now(),
        },
        { merge: true },
      );
  } catch {
    // Best-effort cache write
  }
}

export async function lookupStoredLogoForDomain(domain: string): Promise<{
  iconUrl: string | null;
  iconStoragePath: string | null;
  hit: boolean;
}> {
  const disk = readDiskLogoCache(domain);
  if (disk) {
    return {
      iconUrl: disk.iconUrl,
      iconStoragePath: disk.iconStoragePath,
      hit: true,
    };
  }
  const firestoreHit = await lookupFirestoreLogoCache(domain);
  if (firestoreHit.hit) {
    writeDiskLogoCache({
      domain,
      iconUrl: firestoreHit.iconUrl,
      iconStoragePath: firestoreHit.iconStoragePath,
      sourceUrl: firestoreHit.iconUrl,
      localFileName: null,
      contentType: null,
      hasLogo: Boolean(firestoreHit.iconUrl),
      updatedAt: Date.now(),
    });
  }
  return firestoreHit;
}

export function readCachedLogoBinary(domain: string): {
  buffer: Buffer;
  contentType: string;
} | null {
  const rec = readDiskLogoCache(domain);
  if (!rec || !rec.hasLogo || !rec.localFileName || !rec.contentType) return null;
  try {
    const safeName = path.basename(rec.localFileName);
    const fullPath = path.join(CACHE_DIR, 'files', safeName);
    if (!fs.existsSync(fullPath)) return null;
    const buffer = fs.readFileSync(fullPath);
    if (buffer.length === 0) return null;
    return { buffer, contentType: rec.contentType };
  } catch {
    return null;
  }
}

function buildBaselineCandidates(normalizedUrl: string, domain: string): string[] {
  const list: string[] = [];
  const seen = new Set<string>();
  try {
    const u = new URL('/favicon.ico', normalizedUrl);
    if (u.protocol === 'http:') u.protocol = 'https:';
    const rootFav = normalizeUrl(u.toString()).normalizedUrl;
    seen.add(rootFav);
    list.push(rootFav);
  } catch {
    // Ignore malformed base
  }
  for (const fb of buildFallbackIconUrls(domain)) {
    if (!seen.has(fb)) {
      seen.add(fb);
      list.push(fb);
    }
  }
  return list;
}

async function resolveAndStoreFirstValidIcon(
  domain: string,
  candidates: string[],
): Promise<{
  iconUrl: string | null;
  iconStoragePath: string | null;
  sourceUrl: string | null;
}> {
  for (const candidateUrl of candidates) {
    try {
      const iconRes = await ssrfSafeFetch(candidateUrl, {
        maxBytes: 512 * 1024,
        timeoutMs: 5000,
        maxRedirects: 4,
        requireStatus200: true,
        accept: 'image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon,image/*;q=0.8',
      });

      const validated = validateIconPayload(iconRes.body, iconRes.contentType, candidateUrl);
      if (!validated) continue;

      let storedUrl = candidateUrl;
      let storedPath: string | null = null;

      if (hasAdminCredentials()) {
        const objectPath = `icons/${validated.sha256.slice(0, 32)}.${validated.extension}`;
        try {
          storedUrl = await uploadValidatedIconToStorage(
            objectPath,
            validated.buffer,
            validated.contentType,
          );
          storedPath = objectPath;
        } catch {
          // If Firebase Storage is unavailable/unconfigured, still keep verified HTTPS icon URL
          storedUrl = candidateUrl;
          storedPath = null;
        }
      }

      // Persist downloaded icon bytes cleanly on server disk cache as well
      const localFileName = `${validated.sha256.slice(0, 32)}.${validated.extension}`;
      try {
        const filesDir = path.join(CACHE_DIR, 'files');
        fs.mkdirSync(filesDir, { recursive: true });
        fs.writeFileSync(path.join(filesDir, localFileName), validated.buffer);
      } catch {
        // Ignore read-only FS
      }

      writeDiskLogoCache({
        domain,
        iconUrl: storedUrl,
        iconStoragePath: storedPath,
        sourceUrl: candidateUrl,
        localFileName,
        contentType: validated.contentType,
        hasLogo: true,
        updatedAt: Date.now(),
      });
      await persistFirestoreLogoCache(domain, storedUrl, storedPath, candidateUrl);

      return { iconUrl: storedUrl, iconStoragePath: storedPath, sourceUrl: candidateUrl };
    } catch (err) {
      if (err instanceof SsrfBlockedError) {
        continue;
      }
      // Try next candidate
    }
  }

  writeDiskLogoCache({
    domain,
    iconUrl: null,
    iconStoragePath: null,
    sourceUrl: null,
    localFileName: null,
    contentType: null,
    hasLogo: false,
    updatedAt: Date.now(),
  });
  await persistFirestoreLogoCache(domain, null, null, null);

  return { iconUrl: null, iconStoragePath: null, sourceUrl: null };
}

export async function resolveSiteMetadataAndLogo(options: {
  rawUrl: string;
  forceRefresh?: boolean;
}): Promise<ResolvedSiteMetadata> {
  const { originalUrl, normalizedUrl, domain } = normalizeUrl(options.rawUrl);
  // Fail fast if URL itself violates SSRF rules before reading any cache
  validatePublicUrl(normalizedUrl);
  const urlHash = await sha256Hex(normalizedUrl);

  let title = domain;
  let description = '';
  let ogImageUrl: string | null = null;
  let iconUrl: string | null = null;
  let iconStoragePath: string | null = null;
  let reusedFromCache = false;
  let pageFetchError: string | null = null;

  const cachedLogo = !options.forceRefresh
    ? await lookupStoredLogoForDomain(domain)
    : { iconUrl: null, iconStoragePath: null, hit: false };

  if (cachedLogo.hit) {
    iconUrl = cachedLogo.iconUrl;
    iconStoragePath = cachedLogo.iconStoragePath;
    reusedFromCache = true;
  }

  let iconCandidates: string[] = [];

  try {
    const pageFetch = await ssrfSafeFetch(normalizedUrl, {
      maxBytes: 2 * 1024 * 1024,
      timeoutMs: 5000,
      maxRedirects: 4,
    });

    const isHtml =
      !pageFetch.contentType ||
      pageFetch.contentType.includes('html') ||
      pageFetch.contentType.includes('xml');

    if (isHtml) {
      const extracted = extractHtmlMetadata(
        pageFetch.body.toString('utf8'),
        pageFetch.finalUrl,
        domain,
      );
      title = extracted.title;
      description = extracted.description;
      ogImageUrl = extracted.ogImageUrl;
      iconCandidates = extracted.iconCandidates;
    }
  } catch (err: unknown) {
    if (err instanceof SsrfBlockedError) {
      throw err;
    }
    pageFetchError =
      err instanceof Error ? err.message.slice(0, 300) : 'Unable to fetch site metadata.';
    iconCandidates = buildBaselineCandidates(normalizedUrl, domain);
  }

  if (!cachedLogo.hit) {
    const candidates =
      iconCandidates.length > 0 ? iconCandidates : buildBaselineCandidates(normalizedUrl, domain);
    const resolvedIcon = await resolveAndStoreFirstValidIcon(domain, candidates);
    iconUrl = resolvedIcon.iconUrl;
    iconStoragePath = resolvedIcon.iconStoragePath;
  }

  return {
    originalUrl,
    normalizedUrl,
    urlHash,
    domain,
    title,
    description,
    ogImageUrl,
    iconUrl,
    iconStoragePath,
    reusedFromCache,
    pageFetchError,
  };
}

export async function resolveLogoOnlyForDomain(options: {
  url: string;
  domain: string;
  forceRefresh?: boolean;
}): Promise<{
  iconUrl: string | null;
  iconStoragePath: string | null;
  reusedFromCache: boolean;
}> {
  if (!options.forceRefresh) {
    const cached = await lookupStoredLogoForDomain(options.domain);
    if (cached.hit) {
      return {
        iconUrl: cached.iconUrl,
        iconStoragePath: cached.iconStoragePath,
        reusedFromCache: true,
      };
    }
  }

  const resolved = await resolveSiteMetadataAndLogo({
    rawUrl: options.url,
    forceRefresh: options.forceRefresh,
  });

  return {
    iconUrl: resolved.iconUrl,
    iconStoragePath: resolved.iconStoragePath,
    reusedFromCache: resolved.reusedFromCache,
  };
}
