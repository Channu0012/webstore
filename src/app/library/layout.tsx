import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'My Library',
  description: 'Manage your saved websites, private annotations, tags, and collections.',
  robots: { index: false, follow: false },
};

export default function LibraryLayout({ children }: { children: React.ReactNode }) {
  return children;
}
