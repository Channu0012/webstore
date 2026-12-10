import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import { normalizeUrl } from '@/lib/url/normalize';

export interface ExtractedPageMetadata {
  title: string;
  description: string;
  ogImageUrl: string | null;
  iconCandidates: string[];
}

function cleanText(raw: string | undefined | null, maxLen: number): string {
  if (!raw) return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function resolveHttpCandidate(
  raw: string | undefined | null,
  baseUrl: string,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('mailto:')
  ) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    if (resolved.protocol === 'http:') {
      resolved.protocol = 'https:';
    }
    const normalized = normalizeUrl(resolved.toString()).normalizedUrl;
    return normalized.length <= 2048 ? normalized : null;
  } catch {
    return null;
  }
}

export function buildFallbackIconUrls(domain: string): string[] {
  const clean = domain
    .trim()
    .replace(/^www\./i, '')
    .toLowerCase();
  if (!clean) return [];
  return [
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(clean)}&sz=128`,
    `https://icons.duckduckgo.com/ip3/${encodeURIComponent(clean)}.ico`,
  ];
}

function parseMaxIconDimension(sizesAttr: string | undefined): number {
  if (!sizesAttr) return 0;
  const matches = sizesAttr.toLowerCase().matchAll(/(\d+)\s*x\s*\d+/g);
  let maxDim = 0;
  for (const m of matches) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > maxDim) {
      maxDim = n;
    }
  }
  return maxDim;
}

export function extractHtmlMetadata(
  html: string,
  pageUrl: string,
  domain: string,
): ExtractedPageMetadata {
  const $ = cheerio.load(html);

  const rawTitle =
    $('meta[property="og:title"]').attr('content') ||
    $('meta[name="twitter:title"]').attr('content') ||
    $('title').first().text() ||
    domain;
  const title = cleanText(rawTitle, 200) || domain;

  const rawDescription =
    $('meta[property="og:description"]').attr('content') ||
    $('meta[name="description"]').attr('content') ||
    $('meta[name="twitter:description"]').attr('content') ||
    '';
  const description = cleanText(rawDescription, 600);

  const ogImageUrl = resolveHttpCandidate(
    $('meta[property="og:image"]').attr('content') ||
      $('meta[name="twitter:image"]').attr('content'),
    pageUrl,
  );

  const scoredIcons: Array<{ url: string; score: number }> = [];
  $('link[rel]').each((_, el) => {
    const rel = ($(el).attr('rel') || '').toLowerCase().trim();
    const href = $(el).attr('href');
    if (!href) return;
    const relTokens = rel.split(/\s+/).filter(Boolean);
    if (relTokens.includes('mask-icon') && !relTokens.includes('icon')) return;
    const isAppleTouch =
      relTokens.includes('apple-touch-icon') || relTokens.includes('apple-touch-icon-precomposed');
    const isStandardIcon = relTokens.includes('icon') || rel === 'shortcut icon';
    if (!isAppleTouch && !isStandardIcon) return;

    const resolved = resolveHttpCandidate(href, pageUrl);
    if (!resolved) return;

    const maxDim = parseMaxIconDimension($(el).attr('sizes'));
    const lowerUrl = resolved.toLowerCase().split('?')[0] ?? '';
    const typeAttr = ($(el).attr('type') || '').toLowerCase();
    const isSvg = lowerUrl.endsWith('.svg') || typeAttr.includes('svg');

    // Tier 1: apple-touch-icon; Tier 2: largest <link rel="icon">
    let score = isAppleTouch ? 2000 : 1000;
    score += maxDim > 0 ? Math.min(maxDim, 512) : isAppleTouch ? 180 : isSvg ? 256 : 16;
    if (isSvg) score += 20;
    else if (lowerUrl.endsWith('.png') || lowerUrl.endsWith('.webp')) score += 5;

    scoredIcons.push({ url: resolved, score });
  });

  scoredIcons.sort((a, b) => b.score - a.score);

  const candidates: string[] = [];
  const seen = new Set<string>();
  for (const item of scoredIcons) {
    if (!seen.has(item.url)) {
      seen.add(item.url);
      candidates.push(item.url);
    }
  }

  try {
    const rootUrl = new URL('/favicon.ico', pageUrl);
    if (rootUrl.protocol === 'http:') rootUrl.protocol = 'https:';
    const rootFavicon = normalizeUrl(rootUrl.toString()).normalizedUrl;
    if (!seen.has(rootFavicon)) {
      seen.add(rootFavicon);
      candidates.push(rootFavicon);
    }
  } catch {
    // Ignore malformed base URL
  }

  for (const fallback of buildFallbackIconUrls(domain)) {
    if (!seen.has(fallback)) {
      seen.add(fallback);
      candidates.push(fallback);
    }
  }

  return {
    title,
    description,
    ogImageUrl,
    iconCandidates: candidates.slice(0, 10),
  };
}

export interface ValidatedIcon {
  buffer: Buffer;
  contentType: string;
  extension: 'png' | 'jpg' | 'gif' | 'webp' | 'ico' | 'svg';
  sha256: string;
}

const DISALLOWED_SVG_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'embed',
  'object',
  'audio',
  'video',
  'meta',
  'link',
  'style',
  'image',
  'feimage',
]);

export function sanitizeSvgBuffer(rawBuffer: Buffer): Buffer | null {
  const raw = rawBuffer.toString('utf8');
  if (!/<svg[\s>]/i.test(raw)) {
    return null;
  }

  const $ = cheerio.load(raw, { xmlMode: true });
  const root = $('svg').first();
  if (root.length === 0) return null;

  // Strip dangerous tags anywhere inside the SVG
  root.find('*').each((_, el) => {
    const tagName =
      'tagName' in el && typeof el.tagName === 'string' ? el.tagName.toLowerCase() : '';
    if (DISALLOWED_SVG_TAGS.has(tagName)) {
      $(el).remove();
      return;
    }

    const attribs = 'attribs' in el && el.attribs ? el.attribs : {};
    for (const [attrName, attrVal] of Object.entries(attribs)) {
      const lowerAttr = attrName.toLowerCase();
      const val = (attrVal || '').trim();
      if (lowerAttr.startsWith('on')) {
        $(el).removeAttr(attrName);
        continue;
      }
      if (lowerAttr === 'style' && (/url\s*\(/i.test(val) || /@import/i.test(val))) {
        $(el).removeAttr(attrName);
        continue;
      }
      if (
        (lowerAttr === 'href' || lowerAttr === 'xlink:href' || lowerAttr === 'src') &&
        (/^\s*javascript:/i.test(val) ||
          /^\s*data:/i.test(val) ||
          /^https?:/i.test(val) ||
          val.startsWith('//'))
      ) {
        $(el).removeAttr(attrName);
      }
    }
  });

  // Also strip event handlers or dangerous style/external attributes on root <svg>
  const rootAttribs = root.attr() ?? {};
  for (const [attrName, attrVal] of Object.entries(rootAttribs)) {
    const lowerAttr = attrName.toLowerCase();
    if (
      lowerAttr.startsWith('on') ||
      (lowerAttr === 'style' && (/url\s*\(/i.test(attrVal || '') || /@import/i.test(attrVal || '')))
    ) {
      root.removeAttr(attrName);
    }
  }

  const sanitized = $.xml(root);
  if (!sanitized || sanitized.length > 256 * 1024) {
    return null;
  }
  return Buffer.from(sanitized, 'utf8');
}

export function validateIconPayload(
  buffer: Buffer,
  contentType: string,
  sourceUrl: string,
): ValidatedIcon | null {
  const lowerType = contentType.trim().toLowerCase();
  if (!lowerType.startsWith('image/')) {
    return null;
  }
  if (buffer.length === 0 || buffer.length > 512 * 1024) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return {
      buffer,
      contentType: 'image/png',
      extension: 'png',
      sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    };
  }

  // JPEG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return {
      buffer,
      contentType: 'image/jpeg',
      extension: 'jpg',
      sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    };
  }

  // GIF: GIF8
  if (buffer.length >= 6 && buffer.subarray(0, 4).toString('ascii') === 'GIF8') {
    return {
      buffer,
      contentType: 'image/gif',
      extension: 'gif',
      sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return {
      buffer,
      contentType: 'image/webp',
      extension: 'webp',
      sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    };
  }

  // ICO: 00 00 01 00
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x00 &&
    buffer[1] === 0x00 &&
    buffer[2] === 0x01 &&
    buffer[3] === 0x00
  ) {
    return {
      buffer,
      contentType: 'image/x-icon',
      extension: 'ico',
      sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    };
  }

  // SVG
  const looksSvg =
    contentType.includes('svg') ||
    sourceUrl.toLowerCase().split('?')[0]?.endsWith('.svg') ||
    buffer.subarray(0, 256).toString('utf8').toLowerCase().includes('<svg');

  if (looksSvg) {
    const cleanSvg = sanitizeSvgBuffer(buffer);
    if (!cleanSvg) return null;
    return {
      buffer: cleanSvg,
      contentType: 'image/svg+xml',
      extension: 'svg',
      sha256: crypto.createHash('sha256').update(cleanSvg).digest('hex'),
    };
  }

  return null;
}
