import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isPrivateOrReservedIp,
  SsrfBlockedError,
  validatePublicUrl,
} from '../../src/lib/server/ssrf-fetch';
import {
  buildFallbackIconUrls,
  extractHtmlMetadata,
  resolveHttpCandidate,
  sanitizeSvgBuffer,
  validateIconPayload,
} from '../../src/lib/server/metadata-extract';

describe('SSRF IP Validation', () => {
  it('blocks loopback, RFC1918, CGNAT, cloud metadata, and IPv6-mapped private addresses', () => {
    const blocked = [
      '127.0.0.1',
      '127.255.255.254',
      '10.0.0.1',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      '::',
      'fc00::1',
      'fd12:3456:789a::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      '::ffff:10.20.30.40',
      'not-an-ip',
    ];
    for (const ip of blocked) {
      assert.equal(isPrivateOrReservedIp(ip), true, `Expected ${ip} to be blocked`);
    }
  });

  it('allows valid public IPv4 and IPv6 addresses', () => {
    const allowed = ['93.184.216.34', '8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111'];
    for (const ip of allowed) {
      assert.equal(isPrivateOrReservedIp(ip), false, `Expected ${ip} to be allowed`);
    }
  });

  it('blocks localhost, private IPs, and non-http(s) URLs in validatePublicUrl', () => {
    const blockedUrls = [
      'http://localhost:3000',
      'http://localhost',
      'http://127.0.0.1/admin',
      'http://[::1]/secret',
      'http://169.254.169.254/latest/meta-data',
      'http://10.0.0.5',
      'http://192.168.1.10',
      'file:///etc/passwd',
      'ftp://example.com/resource',
    ];
    for (const badUrl of blockedUrls) {
      assert.throws(
        () => validatePublicUrl(badUrl),
        SsrfBlockedError,
        `Expected ${badUrl} blocked`,
      );
    }
    const okUrl = validatePublicUrl('https://github.com/vercel/next.js');
    assert.equal(okUrl.hostname, 'github.com');
  });
});

describe('HTML Metadata & SVG Sanitization', () => {
  it('extracts title, description, og:image, and prioritized icons', () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Fallback Title</title>
          <meta property="og:title" content="Shelfmark Docs" />
          <meta name="description" content="Clean curated bookmark guides." />
          <meta property="og:image" content="/social.png" />
          <link rel="icon" href="/favicon-32.png" sizes="32x32" />
          <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
        </head>
      </html>
    `;
    const meta = extractHtmlMetadata(html, 'https://shelfmark.app/docs', 'shelfmark.app');
    assert.equal(meta.title, 'Shelfmark Docs');
    assert.equal(meta.description, 'Clean curated bookmark guides.');
    assert.equal(meta.ogImageUrl, 'https://shelfmark.app/social.png');
    assert.equal(meta.iconCandidates[0], 'https://shelfmark.app/apple-touch-icon.png');
  });

  it('resolves relative/protocol-relative URLs, upgrades http to https, excludes mask-icon, and appends ordered fallbacks', () => {
    assert.equal(
      resolveHttpCandidate('//cdn.example.com/logo.png', 'https://example.com/docs/intro'),
      'https://cdn.example.com/logo.png',
    );
    assert.equal(
      resolveHttpCandidate('http://assets.example.com/icon.png', 'https://example.com'),
      'https://assets.example.com/icon.png',
    );
    assert.equal(
      resolveHttpCandidate('./assets/icon.svg', 'https://example.com/guide/page.html'),
      'https://example.com/guide/assets/icon.svg',
    );

    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Video Site</title>
          <link rel="mask-icon" href="/safari-mask.svg" color="#000000" />
          <link rel="icon" href="//cdn.videos.example/icon-96.png" sizes="96x96" />
          <link rel="icon" href="http://videos.example/icon-144.png" sizes="144x144" />
          <link rel="shortcut icon" href="/small-32.png" sizes="32x32" />
        </head>
      </html>
    `;
    const meta = extractHtmlMetadata(html, 'https://videos.example/watch', 'videos.example');
    assert.equal(
      meta.iconCandidates.some((u) => u.includes('safari-mask.svg')),
      false,
    );
    assert.equal(meta.iconCandidates[0], 'https://videos.example/icon-144.png');
    assert.equal(meta.iconCandidates[1], 'https://cdn.videos.example/icon-96.png');
    assert.equal(meta.iconCandidates[2], 'https://videos.example/small-32.png');
    assert.equal(meta.iconCandidates[3], 'https://videos.example/favicon.ico');

    const fallbacks = buildFallbackIconUrls('videos.example');
    assert.equal(fallbacks[0], 'https://www.google.com/s2/favicons?domain=videos.example&sz=128');
    assert.equal(fallbacks[1], 'https://icons.duckduckgo.com/ip3/videos.example.ico');
    assert.equal(meta.iconCandidates[4], fallbacks[0]);
    assert.equal(meta.iconCandidates[5], fallbacks[1]);
  });

  it('strips dangerous scripts, external style/images, and event handlers from SVG icons', () => {
    const malicious = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)" style="background:url(https://evil.test/leak)"><style>@import url(https://evil.test/css);</style><script>alert(2)</script><image href="https://evil.test/px.png"/><foreignObject><body/></foreignObject><rect width="16" height="16" onclick="steal()"/><a href="javascript:alert(3)"><circle cx="8" cy="8" r="4"/></a></svg>',
      'utf8',
    );
    const cleaned = sanitizeSvgBuffer(malicious);
    assert.ok(cleaned);
    const text = cleaned.toString('utf8');
    assert.equal(text.includes('<script'), false);
    assert.equal(text.includes('<style'), false);
    assert.equal(text.includes('<image'), false);
    assert.equal(text.includes('https://evil.test'), false);
    assert.equal(text.includes('foreignObject'), false);
    assert.equal(text.includes('onload'), false);
    assert.equal(text.includes('onclick'), false);
    assert.equal(text.includes('javascript:'), false);
    assert.equal(text.includes('<rect'), true);
  });

  it('validates PNG magic bytes and rejects non-image payloads', () => {
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const res = validateIconPayload(validPng, 'image/png', 'https://example.com/icon.png');
    assert.ok(res);
    assert.equal(res.extension, 'png');

    const badBytes = Buffer.from('<html>not an image</html>', 'utf8');
    assert.equal(validateIconPayload(badBytes, 'text/html', 'https://example.com/icon.png'), null);
    assert.equal(validateIconPayload(validPng, 'text/plain', 'https://example.com/icon.png'), null);
    assert.equal(
      validateIconPayload(Buffer.alloc(0), 'image/png', 'https://example.com/empty.png'),
      null,
    );
    assert.equal(
      validateIconPayload(
        Buffer.alloc(513 * 1024, 0xff),
        'image/png',
        'https://example.com/huge.png',
      ),
      null,
    );
  });
});
