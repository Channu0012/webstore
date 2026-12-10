import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443']);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = ((value << 8) | n) >>> 0;
  }
  return value;
}

function inCidr4(ipInt: number, baseIp: string, prefixLen: number): boolean {
  const baseInt = ipv4ToInt(baseIp);
  if (baseInt === null) return true;
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

function isPrivateIpv4(ip: string): boolean {
  const ipInt = ipv4ToInt(ip);
  if (ipInt === null) return true;
  return (
    inCidr4(ipInt, '0.0.0.0', 8) || // Unspecified / current network
    inCidr4(ipInt, '10.0.0.0', 8) || // RFC1918
    inCidr4(ipInt, '100.64.0.0', 10) || // CGNAT
    inCidr4(ipInt, '127.0.0.0', 8) || // Loopback
    inCidr4(ipInt, '169.254.0.0', 16) || // Link-local / Cloud metadata
    inCidr4(ipInt, '172.16.0.0', 12) || // RFC1918
    inCidr4(ipInt, '192.0.0.0', 24) || // IETF protocol assignments
    inCidr4(ipInt, '192.0.2.0', 24) || // TEST-NET-1
    inCidr4(ipInt, '192.168.0.0', 16) || // RFC1918
    inCidr4(ipInt, '198.18.0.0', 15) || // Benchmarking
    inCidr4(ipInt, '198.51.100.0', 24) || // TEST-NET-2
    inCidr4(ipInt, '203.0.113.0', 24) || // TEST-NET-3
    inCidr4(ipInt, '224.0.0.0', 4) || // Multicast
    inCidr4(ipInt, '240.0.0.0', 4) // Reserved / broadcast
  );
}

function expandIpv6Groups(rawIp: string): number[] | null {
  const ip = rawIp.split('%')[0]?.toLowerCase() ?? '';
  if (!ip) return null;

  // Handle embedded IPv4 suffix (e.g. ::ffff:127.0.0.1)
  let work = ip;
  const lastColon = work.lastIndexOf(':');
  if (lastColon !== -1 && work.slice(lastColon + 1).includes('.')) {
    const v4Part = work.slice(lastColon + 1);
    const v4Int = ipv4ToInt(v4Part);
    if (v4Int === null) return null;
    const hi = ((v4Int >>> 16) & 0xffff).toString(16);
    const lo = (v4Int & 0xffff).toString(16);
    work = `${work.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const sides = work.split('::');
  if (sides.length > 2) return null;

  const parseGroups = (segment: string): number[] | null => {
    if (!segment) return [];
    const parts = segment.split(':');
    const out: number[] = [];
    for (const p of parts) {
      if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
      out.push(parseInt(p, 16));
    }
    return out;
  };

  if (sides.length === 1) {
    const groups = parseGroups(sides[0] ?? '');
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseGroups(sides[0] ?? '');
  const right = parseGroups(sides[1] ?? '');
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...Array.from({ length: missing }, () => 0), ...right];
}

function isPrivateIpv6(ip: string): boolean {
  const groups = expandIpv6Groups(ip);
  if (!groups || groups.length !== 8) return true;

  const isAllZero = groups.every((g) => g === 0);
  if (isAllZero) return true; // :: unspecified

  const isLoopback = groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1;
  if (isLoopback) return true; // ::1

  // IPv4-mapped (::ffff:0:0/96) or IPv4-compatible (::/96)
  const isV4Mapped =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    (groups[5] === 0xffff || groups[5] === 0);
  if (isV4Mapped) {
    const g6 = groups[6] ?? 0;
    const g7 = groups[7] ?? 0;
    const v4 = `${(g6 >>> 8) & 0xff}.${g6 & 0xff}.${(g7 >>> 8) & 0xff}.${g7 & 0xff}`;
    return isPrivateIpv4(v4);
  }

  const first = groups[0] ?? 0;
  // fc00::/7 Unique Local Address
  if ((first & 0xfe00) === 0xfc00) return true;
  // fe80::/10 Link-Local
  if ((first & 0xffc0) === 0xfe80) return true;
  // ff00::/8 Multicast
  if ((first & 0xff00) === 0xff00) return true;
  // 2001:db8::/32 Documentation
  if (first === 0x2001 && groups[1] === 0x0db8) return true;
  // 100::/64 Discard-Only
  if (first === 0x0100 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0) return true;

  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) return isPrivateIpv6(ip);
  return true;
}

export class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfBlockedError';
  }
}

async function resolveAndValidateHost(
  hostname: string,
): Promise<{ address: string; family: 4 | 6 }> {
  const cleanHost = hostname.replace(/^\[|\]$/g, '');
  const literalType = net.isIP(cleanHost);
  if (literalType === 4 || literalType === 6) {
    if (isPrivateOrReservedIp(cleanHost)) {
      throw new SsrfBlockedError('Access to private or reserved IP addresses is blocked.');
    }
    return { address: cleanHost, family: literalType };
  }

  const records = await dns.promises.lookup(cleanHost, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error(`Could not resolve host "${cleanHost}".`);
  }

  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new SsrfBlockedError('Target host resolved to a restricted network address.');
    }
  }

  const first = records[0]!;
  return {
    address: first.address,
    family: first.family === 6 ? 6 : 4,
  };
}

function validateUrlCandidate(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SsrfBlockedError('Only http:// and https:// URLs are permitted.');
  }
  if (parsed.username || parsed.password) {
    throw new SsrfBlockedError('URLs containing credentials are not permitted.');
  }
  if (!ALLOWED_PORTS.has(parsed.port)) {
    throw new SsrfBlockedError('Non-standard network ports are not permitted.');
  }
  const lowerHost = parsed.hostname.toLowerCase();
  if (
    lowerHost === 'localhost' ||
    lowerHost.endsWith('.localhost') ||
    lowerHost.endsWith('.local') ||
    lowerHost.endsWith('.internal')
  ) {
    throw new SsrfBlockedError('Local and internal hostnames are blocked.');
  }
  const cleanHost = lowerHost.replace(/^\[|\]$/g, '');
  if (net.isIP(cleanHost) !== 0 && isPrivateOrReservedIp(cleanHost)) {
    throw new SsrfBlockedError('Access to private or reserved IP addresses is blocked.');
  }
  return parsed;
}

export interface SsrfFetchResult {
  finalUrl: string;
  status: number;
  contentType: string;
  body: Buffer;
}

interface SingleHopResult {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

function performPinnedRequest(
  target: URL,
  resolved: { address: string; family: 4 | 6 },
  maxBytes: number,
  timeoutMs: number,
  acceptHeader: string,
): Promise<SingleHopResult> {
  return new Promise((resolve, reject) => {
    const client = target.protocol === 'https:' ? https : http;
    let settled = false;
    const finish = (err: Error | null, result?: SingleHopResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else if (result) resolve(result);
    };

    const req = client.request(
      target,
      {
        method: 'GET',
        headers: {
          'User-Agent': 'ShelfmarkMetadataBot/1.0 (+https://shelfmark.app)',
          Accept: acceptHeader,
          'Accept-Encoding': 'identity',
        },
        lookup: (_hostname, options, cb) => {
          if (typeof options === 'object' && options && 'all' in options && options.all) {
            cb(
              null,
              [{ address: resolved.address, family: resolved.family }] as unknown as string,
              resolved.family,
            );
          } else {
            cb(null, resolved.address, resolved.family);
          }
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const contentLenHeader = res.headers['content-length'];
        const declaredLength =
          typeof contentLenHeader === 'string' ? Number(contentLenHeader) : Number.NaN;
        if (!Number.isNaN(declaredLength) && declaredLength > maxBytes) {
          res.destroy();
          finish(new Error(`Response exceeded ${maxBytes} byte limit.`));
          return;
        }

        const chunks: Buffer[] = [];
        let received = 0;

        res.on('data', (chunk: Buffer) => {
          received += chunk.length;
          if (received > maxBytes) {
            res.destroy();
            finish(new Error(`Response exceeded ${maxBytes} byte limit.`));
            return;
          }
          chunks.push(chunk);
        });

        res.on('end', () => {
          finish(null, {
            status,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });

        res.on('error', (err) => finish(err));
      },
    );

    const timer = setTimeout(() => {
      req.destroy(new Error('Request timed out.'));
    }, timeoutMs);

    req.on('error', (err) => finish(err));
    req.end();
  });
}

export function validatePublicUrl(rawUrl: string): URL {
  return validateUrlCandidate(rawUrl);
}

export async function ssrfSafeFetch(
  initialUrl: string,
  options?: {
    maxBytes?: number;
    timeoutMs?: number;
    maxRedirects?: number;
    accept?: string;
    requireStatus200?: boolean;
  },
): Promise<SsrfFetchResult> {
  const maxBytes = options?.maxBytes ?? 1024 * 1024;
  const timeoutMs = options?.timeoutMs ?? 5000;
  const maxRedirects = options?.maxRedirects ?? 4;
  const accept = options?.accept ?? 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5';

  let currentUrl = initialUrl;
  const startedAt = Date.now();

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const elapsed = Date.now() - startedAt;
    const remainingMs = timeoutMs - elapsed;
    if (remainingMs <= 100) {
      throw new Error('Metadata fetch timed out.');
    }

    const parsed = validateUrlCandidate(currentUrl);
    const resolved = await resolveAndValidateHost(parsed.hostname);
    const res = await performPinnedRequest(parsed, resolved, maxBytes, remainingMs, accept);

    const isRedirect = res.status >= 300 && res.status < 400;
    if (isRedirect) {
      const location = res.headers.location;
      if (!location) {
        throw new Error(`Redirect (${res.status}) missing Location header.`);
      }
      if (hop === maxRedirects) {
        throw new Error('Too many redirects.');
      }
      currentUrl = new URL(location, parsed).toString();
      continue;
    }

    if (options?.requireStatus200 ? res.status !== 200 : res.status < 200 || res.status >= 400) {
      throw new Error(`Remote server returned HTTP ${res.status}.`);
    }

    const contentTypeHeader = res.headers['content-type'];
    const contentType =
      typeof contentTypeHeader === 'string'
        ? (contentTypeHeader.split(';')[0]?.trim().toLowerCase() ?? '')
        : '';

    return {
      finalUrl: parsed.toString(),
      status: res.status,
      contentType,
      body: res.body,
    };
  }

  throw new Error('Too many redirects.');
}
