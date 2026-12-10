import type { CategoryId } from '@/types/shelfmark';

/**
 * Compact tuple for curated Web Store entries:
 * [url, title, description, tags, saveCount, collectionIds?]
 */
export type RawCatalogEntry = readonly [
  url: string,
  title: string,
  description: string,
  tags: readonly string[],
  saveCount: number,
  collectionIds?: readonly string[],
];

export interface CuratedCollectionSeed {
  id: string;
  ownerDisplayName: string;
  title: string;
  description: string;
  slug: string;
  featured: boolean;
  category: CategoryId;
  coverColor: string;
  tags: string[];
  saveCount: number;
}
