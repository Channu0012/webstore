import type { MetadataRoute } from 'next';
import { CURATED_COLLECTIONS, CURATED_LINKS } from '@/lib/catalog';
import { CATEGORIES } from '@/types/shelfmark';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: `${baseUrl}/explore`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/shelves`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
  ];

  const categoryRoutes: MetadataRoute.Sitemap = CATEGORIES.map((cat) => ({
    url: `${baseUrl}/explore?category=${encodeURIComponent(cat.id)}`,
    lastModified: now,
    changeFrequency: 'weekly',
    priority: 0.8,
  }));

  const collectionRoutes: MetadataRoute.Sitemap = CURATED_COLLECTIONS.map((col) => ({
    url: `${baseUrl}/c/${encodeURIComponent(col.slug)}`,
    lastModified: new Date(col.updatedAt),
    changeFrequency: 'weekly',
    priority: 0.8,
  }));

  const topToolRoutes: MetadataRoute.Sitemap = [...CURATED_LINKS]
    .sort((a, b) => b.saveCount - a.saveCount)
    .slice(0, 200)
    .map((link) => ({
      url: `${baseUrl}/l/${encodeURIComponent(link.id)}`,
      lastModified: new Date(link.updatedAt),
      changeFrequency: 'monthly',
      priority: 0.6,
    }));

  return [...staticRoutes, ...categoryRoutes, ...collectionRoutes, ...topToolRoutes];
}
