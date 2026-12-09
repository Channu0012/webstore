import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { makeLinkDocId, normalizeUrl, sha256Hex } from '../../src/lib/url/normalize';

describe('URL Normalization & Hashing', () => {
  it('canonicalizes host, strips tracking params, sorts query params, and trims trailing root slash', () => {
    const res = normalizeUrl(
      'https://WWW.Linear.App:443/?utm_source=twitter&b=2&utm_medium=social&a=1&fbclid=xyz#',
    );
    assert.equal(res.domain, 'linear.app');
    assert.equal(res.normalizedUrl, 'https://www.linear.app/?a=1&b=2');
  });

  it('normalizes bare root slash and adds https when domain-like input omits scheme', () => {
    assert.equal(normalizeUrl('https://nextjs.org/').normalizedUrl, 'https://nextjs.org');
    assert.equal(
      normalizeUrl('tailwindcss.com/docs').normalizedUrl,
      'https://tailwindcss.com/docs',
    );
  });

  it('rejects non-http schemes, embedded credentials, and malformed inputs', () => {
    assert.throws(() => normalizeUrl('javascript:alert(1)'));
    assert.throws(() => normalizeUrl('file:///etc/passwd'));
    assert.throws(() => normalizeUrl('https://user:pass@example.com'));
    assert.throws(() => normalizeUrl('not a valid url'));
  });

  it('produces deterministic SHA-256 hex and owner-scoped document IDs', async () => {
    const h1 = await sha256Hex('https://nextjs.org');
    const h2 = await sha256Hex('https://nextjs.org');
    assert.equal(h1.length, 64);
    assert.equal(h1, h2);
    assert.equal(makeLinkDocId('user123', h1), `user123_${h1.slice(0, 16)}`);
  });
});
