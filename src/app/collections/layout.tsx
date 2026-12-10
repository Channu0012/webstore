import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Collections',
  description: 'Organize, edit, and publish curated link shelves.',
  robots: { index: false, follow: false },
};

export default function CollectionsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
