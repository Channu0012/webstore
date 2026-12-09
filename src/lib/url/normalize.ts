const TRACKING_QUERY_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'ref_src',
  'ref_url',
  'igshid',
  'si',
  '_hsenc',
  '_hsmi',
  'vero_conv',
  'vero_id',
]);

export interface NormalizedUrlResult {
  originalUrl: string;
  normalizedUrl: string;
  domain: string;
}

/**
 * Validates and canonicalizes an HTTP(S) URL for duplicate detection and safe display.
 * Rejects embedded credentials, non-http(s) schemes, and URLs exceeding 2048 chars.
 */
export function normalizeUrl(rawInput: string): NormalizedUrlResult {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('URL must be between 1 and 2048 characters.');
  }

  // Require explicit protocol or safely reject ambiguous strings unless clearly domain-like
  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}([/:?#].*)?$/.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      throw new Error('Enter a valid http:// or https:// URL.');
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Enter a valid http:// or https:// URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }

  // Canonicalize hostname
  const rawHost = parsed.hostname.toLowerCase();
  const domain = rawHost.startsWith('www.') ? rawHost.slice(4) : rawHost;
  if (!domain) {
    throw new Error('URL must contain a valid hostname.');
  }
  parsed.hostname = rawHost;

  // Strip default ports
  if (
    (parsed.protocol === 'http:' && parsed.port === '80') ||
    (parsed.protocol === 'https:' && parsed.port === '443')
  ) {
    parsed.port = '';
  }

  // Strip tracking query parameters and sort remaining deterministically
  const keptParams: Array<[string, string]> = [];
  parsed.searchParams.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower.startsWith('utm_') || TRACKING_QUERY_PARAMS.has(lower)) {
      return;
    }
    keptParams.push([key, value]);
  });
  keptParams.sort(([aKey, aVal], [bKey, bVal]) =>
    aKey === bKey ? aVal.localeCompare(bVal) : aKey.localeCompare(bKey),
  );

  const canonicalSearch = new URLSearchParams();
  for (const [k, v] of keptParams) {
    canonicalSearch.append(k, v);
  }
  const searchString = canonicalSearch.toString();
  parsed.search = searchString ? `?${searchString}` : '';

  // Remove empty hash
  if (parsed.hash === '#') {
    parsed.hash = '';
  }

  let normalizedUrl = parsed.toString();
  if (normalizedUrl.endsWith('#') && !parsed.hash) {
    normalizedUrl = normalizedUrl.slice(0, -1);
  }
  // Remove trailing slash for root paths without query/hash
  if (parsed.pathname === '/' && !parsed.search && !parsed.hash && normalizedUrl.endsWith('/')) {
    normalizedUrl = normalizedUrl.slice(0, -1);
  }

  if (normalizedUrl.length > 2048) {
    throw new Error('Normalized URL exceeds 2048 characters.');
  }

  return {
    originalUrl: candidate,
    normalizedUrl,
    domain,
  };
}

export function isValidHttpUrl(input: string): boolean {
  try {
    normalizeUrl(input);
    return true;
  } catch {
    return false;
  }
}

export async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function makeLinkDocId(ownerId: string, urlHashHex: string): string {
  return `${ownerId}_${urlHashHex.slice(0, 16)}`;
}
