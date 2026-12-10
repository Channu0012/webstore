import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CURATED_COLLECTIONS,
  CURATED_DUPLICATES,
  CURATED_INVALID_URLS,
  CURATED_LINKS,
  countByCategory,
  filterAndSortLinks,
  findCatalogCollectionBySlug,
  findCatalogLinkById,
} from '../../src/lib/catalog';
import { isValidHttpUrl } from '../../src/lib/url/normalize';
import { CATEGORIES } from '../../src/types/shelfmark';

describe('Web Store curated directory catalog', () => {
  it('ships at least 1,000 strictly valid, unique real web tools', () => {
    assert.deepEqual(CURATED_INVALID_URLS, []);
    assert.deepEqual(CURATED_DUPLICATES, []);
    assert.ok(CURATED_LINKS.length >= 1000, `Expected >= 1000 links, got ${CURATED_LINKS.length}`);
  });

  it('assigns unique IDs, normalized URLs, valid categories, and zero broken external icon URLs', () => {
    const ids = new Set<string>();
    const urls = new Set<string>();
    const validCategories = new Set(CATEGORIES.map((category) => category.id));

    for (const link of CURATED_LINKS) {
      assert.equal(ids.has(link.id), false, `Duplicate id ${link.id}`);
      assert.equal(urls.has(link.normalizedUrl), false, `Duplicate url ${link.normalizedUrl}`);
      ids.add(link.id);
      urls.add(link.normalizedUrl);

      assert.equal(isValidHttpUrl(link.url), true);
      assert.equal(validCategories.has(link.category), true);
      assert.ok(link.title.trim().length > 0);
      assert.ok(link.description.trim().length > 10);
      assert.ok(
        link.iconUrl === null ||
          (/^https:\/\//i.test(link.iconUrl) && isValidHttpUrl(link.iconUrl)),
        `Expected verified HTTPS iconUrl or null, got ${link.iconUrl}`,
      );
      assert.equal(link.visibility, 'public');
      assert.equal(link.status, 'ready');
    }
  });

  it('populates every storefront category richly', () => {
    const counts = countByCategory(CURATED_LINKS);
    for (const category of CATEGORIES) {
      assert.ok(
        counts[category.id] >= 80,
        `Category ${category.id} only has ${counts[category.id]} items`,
      );
    }
  });

  it('ships valid curated collections with resolved member counts', () => {
    const slugs = new Set<string>();
    for (const collection of CURATED_COLLECTIONS) {
      assert.equal(slugs.has(collection.slug), false);
      slugs.add(collection.slug);
      assert.ok(collection.linkCount > 0, `Collection ${collection.id} has 0 links`);
      assert.equal(findCatalogCollectionBySlug(collection.slug)?.id, collection.id);
    }
  });

  it('supports lookup by id and directory search/filtering/sorting', () => {
    const first = CURATED_LINKS[0];
    assert.ok(first);
    assert.equal(findCatalogLinkById(first.id)?.normalizedUrl, first.normalizedUrl);

    const figmaMatches = filterAndSortLinks(CURATED_LINKS, {
      category: 'design',
      q: 'figma',
      sort: 'popular',
    });
    assert.ok(figmaMatches.length > 0);
    assert.ok(figmaMatches[0]?.domain.includes('figma.com'));
  });
});
