'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, RefreshCw, ShieldAlert, Sparkles } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '@/components/providers/auth-provider';
import { FeaturedCarousel } from '@/components/home/featured-carousel';
import { LinkShelf } from '@/components/home/link-shelf';
import { LinkDetailDrawer } from '@/components/links/link-detail-drawer';
import { Button } from '@/components/ui/button';
import { useSaves } from '@/hooks/use-saves';
import { getFirebaseClient } from '@/lib/firebase/client';
import { serializeLink } from '@/lib/firebase/serializers';
import type { CollectionRecord, LinkRecord } from '@/types/shelfmark';

interface HomeStorefrontProps {
  featuredCollections: CollectionRecord[];
  publicCollections: CollectionRecord[];
  trendingLinks: LinkRecord[];
  newestLinks: LinkRecord[];
  aiSpotlight: LinkRecord[];
  devtoolsSpotlight: LinkRecord[];
  designSpotlight: LinkRecord[];
  productivitySpotlight: LinkRecord[];
  totalCatalogCount: number;
  error: string | null;
  permissionDenied?: boolean;
  projectId?: string;
}

export function HomeStorefront({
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
  permissionDenied = false,
  projectId = 'webstorehere',
}: HomeStorefrontProps) {
  const router = useRouter();
  const { user } = useAuth();
  const { savedLinkIds, pendingKeys, toggleSave } = useSaves();

  const [selectedLink, setSelectedLink] = useState<LinkRecord | null>(null);
  const [recentLinks, setRecentLinks] = useState<LinkRecord[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);

  useEffect(() => {
    if (!user) {
      setRecentLinks([]);
      setRecentLoading(false);
      return;
    }

    setRecentLoading(true);
    const { db } = getFirebaseClient();
    const q = query(collection(db, 'links'), where('ownerId', '==', user.uid));

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const items: LinkRecord[] = snap.docs
          .map((docSnap) => serializeLink(docSnap.id, docSnap.data() ?? {}))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 8);
        setRecentLinks(items);
        setRecentLoading(false);
      },
      () => {
        setRecentLoading(false);
      },
    );

    return () => unsubscribe();
  }, [user]);

  const allLinks = useMemo(() => {
    const map = new Map<string, LinkRecord>();
    for (const l of [
      ...trendingLinks,
      ...newestLinks,
      ...aiSpotlight,
      ...devtoolsSpotlight,
      ...designSpotlight,
      ...productivitySpotlight,
      ...recentLinks,
    ]) {
      map.set(l.id, l);
    }
    return Array.from(map.values());
  }, [
    trendingLinks,
    newestLinks,
    aiSpotlight,
    devtoolsSpotlight,
    designSpotlight,
    productivitySpotlight,
    recentLinks,
  ]);

  const carouselSlides =
    featuredCollections.length > 0 ? featuredCollections : publicCollections.slice(0, 4);

  return (
    <div className="space-y-8 pb-14 sm:space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
        <h1
          id="home-heading"
          className="text-[24px] leading-8 font-bold tracking-[-0.025em] text-primary-text sm:text-[28px] sm:leading-9"
        >
          Discover
        </h1>
        <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-hairline bg-surface px-3 py-1 text-[12px] font-medium text-secondary-text">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
          <span className="truncate">
            {totalCatalogCount.toLocaleString()} indexed web apps &middot;{' '}
            {publicCollections.length} curated stacks
          </span>
        </div>
      </div>

      {error ? (
        <section
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-lg border border-status-warning-fg/40 bg-status-warning-bg p-6 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert
              className="mt-0.5 h-5 w-5 shrink-0 text-status-warning-fg"
              aria-hidden="true"
            />
            <div>
              <h2 className="text-[16px] font-semibold text-status-warning-fg">
                {permissionDenied
                  ? `Publish Firestore rules to "${projectId}"`
                  : 'Unable to reach Firebase right now'}
              </h2>
              <p className="mt-1 text-[14px] text-primary-text">
                {permissionDenied ? (
                  <>
                    Cloud Firestore on project{' '}
                    <code className="font-mono text-[13px]">{projectId}</code> is currently in
                    locked mode. Deploy{' '}
                    <code className="font-mono text-[13px]">firestore.rules</code> and{' '}
                    <code className="font-mono text-[13px]">firestore.indexes.json</code> in
                    Firebase Console to enable public catalog and user sync.
                  </>
                ) : (
                  'Check your internet connection and Firebase project configuration, then retry.'
                )}
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            size="md"
            onClick={() => router.refresh()}
            className="shrink-0"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </Button>
        </section>
      ) : null}

      <FeaturedCarousel collections={carouselSlides} />

      {!error &&
      carouselSlides.length === 0 &&
      trendingLinks.length === 0 &&
      newestLinks.length === 0 &&
      !user ? (
        <section className="rounded-lg border border-hairline bg-surface p-8 text-center">
          <h2 className="text-[18px] font-semibold text-primary-text">
            Your Firebase catalog is connected and ready
          </h2>
          <p className="mx-auto mt-1 max-w-130 text-[14px] text-secondary-text">
            Sign in to save your first URL, organize private collections, and publish shelves to
            Discover.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              href="/login"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-[14px] font-medium text-on-accent hover:bg-accent-hover"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Sign in &amp; add first link
            </Link>
          </div>
        </section>
      ) : null}

      {user ? (
        <LinkShelf
          title="Your recent"
          subtitle="Saved straight to your personal launchpad."
          headingId="recent-heading"
          viewAllHref="/library"
          viewAllLabel="Open Library"
          cardVariant="showcase"
          links={recentLinks}
          loading={recentLoading}
          emptyMessage="You have not saved any links yet. Paste a URL anywhere or press N to add one."
          emptyAction={{ label: 'Open My Library', href: '/library' }}
          savedLinkIds={savedLinkIds}
          pendingKeys={pendingKeys}
          onOpenDetail={setSelectedLink}
          onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
        />
      ) : null}

      <LinkShelf
        title="Trending"
        subtitle="Most bookmarked web apps across the store right now."
        headingId="trending-heading"
        layout="app-dock"
        cardVariant="showcase"
        links={trendingLinks}
        emptyMessage="No trending public links yet."
        savedLinkIds={savedLinkIds}
        pendingKeys={pendingKeys}
        onOpenDetail={setSelectedLink}
        onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
      />

      {aiSpotlight.length > 0 ? (
        <LinkShelf
          title="AI & Agents"
          subtitle="Assistants, workflows, and autonomous developer tools."
          headingId="ai-spotlight-heading"
          cardVariant="showcase"
          links={aiSpotlight}
          savedLinkIds={savedLinkIds}
          pendingKeys={pendingKeys}
          onOpenDetail={setSelectedLink}
          onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
        />
      ) : null}

      {devtoolsSpotlight.length > 0 ? (
        <LinkShelf
          title="Developer Essentials"
          subtitle="Hosting, runtimes, observability, and API tooling."
          headingId="devtools-spotlight-heading"
          cardVariant="showcase"
          links={devtoolsSpotlight}
          savedLinkIds={savedLinkIds}
          pendingKeys={pendingKeys}
          onOpenDetail={setSelectedLink}
          onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
        />
      ) : null}

      {designSpotlight.length > 0 ? (
        <LinkShelf
          title="Design & UI Craft"
          subtitle="Design systems, typography, motion, and creative studios."
          headingId="design-spotlight-heading"
          cardVariant="showcase"
          links={designSpotlight}
          savedLinkIds={savedLinkIds}
          pendingKeys={pendingKeys}
          onOpenDetail={setSelectedLink}
          onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
        />
      ) : null}

      {productivitySpotlight.length > 0 ? (
        <LinkShelf
          title="Productivity & Focus"
          subtitle="Fast capture, project flow, and deep work spaces."
          headingId="productivity-spotlight-heading"
          cardVariant="showcase"
          links={productivitySpotlight}
          savedLinkIds={savedLinkIds}
          pendingKeys={pendingKeys}
          onOpenDetail={setSelectedLink}
          onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
        />
      ) : null}

      <LinkShelf
        title="New additions"
        subtitle="Freshly indexed tools joining the store."
        headingId="new-heading"
        cardVariant="showcase"
        links={newestLinks}
        emptyMessage="No new public additions yet."
        savedLinkIds={savedLinkIds}
        pendingKeys={pendingKeys}
        onOpenDetail={setSelectedLink}
        onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
      />

      {selectedLink ? (
        <LinkDetailDrawer
          link={selectedLink}
          onClose={() => setSelectedLink(null)}
          allCollections={publicCollections}
          allLinks={allLinks}
          isSaved={savedLinkIds.has(selectedLink.id)}
          saving={pendingKeys.has(`link:${selectedLink.id}`)}
          onToggleSave={(l) => toggleSave('link', l.id, l.title || l.domain)}
          onSelectLink={setSelectedLink}
        />
      ) : null}
    </div>
  );
}
