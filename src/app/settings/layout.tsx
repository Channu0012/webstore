import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Settings',
  description: 'Manage your Shelfmark profile, appearance preferences, and account settings.',
  robots: { index: false, follow: false },
};

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
