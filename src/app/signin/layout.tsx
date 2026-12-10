import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to Shelfmark to save links, build collections, and sync across devices.',
  robots: { index: false, follow: false },
};

export default function SignInLayout({ children }: { children: React.ReactNode }) {
  return children;
}
