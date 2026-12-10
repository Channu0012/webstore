import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Login',
  description: 'Log in to Shelfmark to browse web tools, sync your library, and manage stacks.',
  robots: { index: false, follow: false },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
