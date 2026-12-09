export type CategoryId = 'devtools' | 'design' | 'ai' | 'docs' | 'productivity' | 'media' | 'other';

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  description: string;
}

export const CATEGORIES: readonly CategoryMeta[] = [
  {
    id: 'devtools',
    label: 'Developer Tools',
    description: 'CLIs, SDKs, frameworks, and cloud infrastructure',
  },
  {
    id: 'design',
    label: 'Design & UI',
    description: 'Design systems, typography, accessibility, and color tools',
  },
  {
    id: 'ai',
    label: 'AI & Research',
    description: 'Foundation models, eval suites, and research papers',
  },
  {
    id: 'docs',
    label: 'Docs & Reference',
    description: 'Specifications, standards, handbooks, and RFCs',
  },
  {
    id: 'productivity',
    label: 'Productivity',
    description: 'Workflows, note systems, and focus utilities',
  },
  {
    id: 'media',
    label: 'Media & Audio',
    description: 'Video engineering, creative tools, and assets',
  },
  { id: 'other', label: 'General', description: 'Curated web tools and miscellaneous bookmarks' },
] as const;

export const CATEGORY_MAP: Record<CategoryId, CategoryMeta> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<CategoryId, CategoryMeta>;

export type LinkVisibility = 'private' | 'public';
export type LinkStatus = 'pending' | 'ready' | 'error';
export type ThemePreference = 'system' | 'light' | 'dark';

export interface UserProfile {
  uid: string;
  displayName: string;
  handle: string | null;
  email: string | null;
  photoURL: string | null;
  themePreference: ThemePreference;
  createdAt: string;
  updatedAt: string;
}

export interface LinkRecord {
  id: string;
  ownerId: string;
  url: string;
  normalizedUrl: string;
  urlHash: string;
  domain: string;
  title: string;
  description: string;
  iconUrl: string | null;
  iconStoragePath: string | null;
  ogImageUrl: string | null;
  fallbackColor: string;
  status: LinkStatus;
  fetchError: string | null;
  visibility: LinkVisibility;
  category: CategoryId;
  collectionIds: string[];
  tags: string[];
  saveCount: number;
  createdAt: string;
  updatedAt: string;
  fetchedAt: string | null;
}

export interface CollectionRecord {
  id: string;
  ownerId: string;
  ownerDisplayName: string;
  title: string;
  description: string;
  slug: string;
  visibility: LinkVisibility;
  featured: boolean;
  category: CategoryId;
  coverColor: string;
  tags: string[];
  linkCount: number;
  saveCount: number;
  previewIcons: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SaveRecord {
  id: string;
  userId: string;
  targetType: 'link' | 'collection';
  targetId: string;
  targetOwnerId: string;
  copiedDocId: string | null;
  createdAt: string;
}

/**
 * High-contrast dark tile backgrounds for monogram letter fallbacks (all >= 5.5:1 with #FFFFFF text).
 */
export const FALLBACK_TILE_COLORS = [
  '#0E6B63',
  '#1E40AF',
  '#4338CA',
  '#0F766E',
  '#9A3412',
  '#86198F',
  '#334155',
  '#047857',
] as const;

export function pickFallbackColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_TILE_COLORS[hash % FALLBACK_TILE_COLORS.length] ?? '#0E6B63';
}
