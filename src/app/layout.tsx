import React from 'react';
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { AuthProvider } from '@/components/providers/auth-provider';
import { ToastProvider } from '@/components/ui/toast';
import { AppShell } from '@/components/layout/app-shell';
import './globals.css';

const inter = localFont({
  src: '../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  weight: '400 700',
  variable: '--font-inter',
  display: 'swap',
});

const appBaseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

export const metadata: Metadata = {
  applicationName: 'Shelfmark',
  title: {
    default: 'Shelfmark — Curated Link Library & Collections',
    template: '%s — Shelfmark',
  },
  description:
    'Discover 1,000+ curated AI tools, developer platforms, and design utilities — or paste any URL to save automatic site logos, titles, and descriptions into shareable collections.',
  keywords: [
    'curated web store',
    'developer tools directory',
    'AI tools catalog',
    'bookmark manager',
    'curated collections',
  ],
  metadataBase: new URL(appBaseUrl),
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    siteName: 'Shelfmark',
    title: 'Shelfmark — Curated Link Library & Collections',
    description:
      'Discover 1,000+ curated AI, developer, and design web tools or save any URL with automatic site logos and metadata.',
    url: '/',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Shelfmark — Curated Link Library & Collections',
    description:
      'Discover 1,000+ curated AI, developer, and design web tools or save any URL with automatic site logos.',
  },
};

const themeInitScript = `
(function() {
  try {
    var pref = localStorage.getItem('shelfmark-theme') || 'light';
    var resolved = pref === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : pref;
    if (resolved === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = resolved;
    var fontPref = localStorage.getItem('shelfmark-font') || 'sans';
    document.documentElement.dataset.font = (fontPref === 'serif' || fontPref === 'mono') ? fontPref : 'sans';
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-dvh antialiased">
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <AppShell>{children}</AppShell>
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
