import React from 'react';
import type { Metadata } from 'next';
import { StarterShelvesClient } from '@/components/shelves/starter-shelves-client';
import { getPublicShelvesData } from '@/lib/data/public-catalog';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Curated Starter Shelves',
  description:
    'Browse hand-picked multi-tool web stacks assembled across AI agents, frontend systems, design tools, and developer workflows.',
  alternates: { canonical: '/shelves' },
};

export default async function StarterShelvesPage() {
  const { collections, error, permissionDenied, projectId } = await getPublicShelvesData();

  return (
    <StarterShelvesClient
      collections={collections}
      error={error}
      permissionDenied={permissionDenied}
      projectId={projectId}
    />
  );
}
