import React from 'react';
import { getHomeCatalogData } from '@/lib/data/public-catalog';
import { HomeStorefront } from '@/components/home/home-storefront';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const {
    featuredCollections,
    publicCollections,
    trendingLinks,
    newestLinks,
    aiSpotlight,
    devtoolsSpotlight,
    designSpotlight,
    productivitySpotlight,
    totalCatalogCount,
    error,
    permissionDenied,
    projectId,
  } = await getHomeCatalogData();

  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Shelfmark',
    url: `${baseUrl}/`,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${baseUrl}/explore?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <HomeStorefront
        featuredCollections={featuredCollections}
        publicCollections={publicCollections}
        trendingLinks={trendingLinks}
        newestLinks={newestLinks}
        aiSpotlight={aiSpotlight}
        devtoolsSpotlight={devtoolsSpotlight}
        designSpotlight={designSpotlight}
        productivitySpotlight={productivitySpotlight}
        totalCatalogCount={totalCatalogCount}
        error={error}
        permissionDenied={permissionDenied}
        projectId={projectId}
      />
    </>
  );
}
